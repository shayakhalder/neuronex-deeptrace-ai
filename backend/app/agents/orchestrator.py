from datetime import datetime, timezone
import json
from pathlib import Path
import time
from typing import Any, Dict, List, Optional
import uuid

import cv2
import numpy as np
from PIL import Image
from sqlalchemy.orm import Session

from .bus import AgentStepRecord, MessageEnvelope
from .detection_agent import DeepfakeDetectionAgent, DetectionOutput
from .forensic_agent import ForensicAnalysisAgent
from .report_agent import ReportAgent
from .verification_agent import VerificationAgent
from .vision_agent import VisionAgent
from ..config import ARTIFACTS_DIR, PROBABILISTIC_DISCLAIMER, settings
from ..database import AgentExecutionLog, DetectionResult, FrameAnalysis, MediaAnalysis
from ..services.explainability import map_crop_cam_to_full_image
from ..services.model_manager import model_manager
from ..services.video_processor import extract_video_frames


def _save_rgb(rgb: np.ndarray, path: Path, max_side: int = 1200) -> str:
    h, w = rgb.shape[:2]
    if max(h, w) > max_side:
        scale = max_side / max(h, w)
        rgb = cv2.resize(rgb, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    Image.fromarray(rgb).save(path, format="PNG", optimize=True)
    return path.name


def _persist_agent_logs(db: Session, analysis_id: str, records: List[AgentStepRecord]) -> None:
    for r in records:
        db.add(
            AgentExecutionLog(
                analysis_id=analysis_id,
                agent_name=r.agent_name,
                agent_role=r.agent_role,
                step_order=r.step_order,
                status=r.status,
                duration_ms=r.duration_ms,
                summary_text=r.summary_text,
                input_summary_json=json.dumps(r.input_summary, default=str),
                output_summary_json=json.dumps(r.output_summary, default=str),
                message_envelope_json=json.dumps(r.envelope.to_dict(), default=str),
                started_at=r.started_at,
                completed_at=r.completed_at,
            )
        )


class AnalysisOrchestrator:
    """
    Coordinates the 5 specialized NeuroNex agents programmatically:
      1. VISION AGENT
      2. FORENSIC ANALYSIS AGENT
      3. DEEPFAKE DETECTION AGENT
      4. VERIFICATION AGENT
      5. REPORT AGENT
    Every step emits structured MessageEnvelopes saved directly into SQLite.
    """

    def __init__(self) -> None:
        self.vision_agent = VisionAgent()
        self.forensic_agent = ForensicAnalysisAgent()
        self.detection_agent = DeepfakeDetectionAgent()
        self.verification_agent = VerificationAgent()
        self.report_agent = ReportAgent()

    def analyse_image(
        self,
        db: Session,
        image_path: Path,
        original_filename: str,
        mime_type: str,
        file_size_bytes: int,
        file_hash_sha256: str,
        is_demo: bool = False,
        demo_id: Optional[str] = None,
        save_raw: bool = False,
    ) -> MediaAnalysis:
        analysis_id = f"nx_{uuid.uuid4().hex[:16]}"
        artifact_dir = ARTIFACTS_DIR / analysis_id
        artifact_dir.mkdir(parents=True, exist_ok=True)
        t_total = time.perf_counter()

        with Image.open(image_path) as img_raw:
            img_info = dict(img_raw.info or {})
            img_format = img_raw.format
            raw_exif = None
            try:
                raw_exif = img_raw.getexif()
            except Exception:
                pass
            image_pil = img_raw.convert("RGB")
            image_pil.info = img_info
            image_pil.format = img_format
            # Preserve exif access for ForensicAnalysisAgent
            if raw_exif:
                orig_getexif = image_pil.getexif
                image_pil.getexif = lambda _ex=raw_exif: _ex

        w, h = image_pil.size
        analysis = MediaAnalysis(
            id=analysis_id,
            original_filename=original_filename,
            media_type="image",
            mime_type=mime_type,
            file_hash_sha256=file_hash_sha256,
            file_size_bytes=file_size_bytes,
            width=w,
            height=h,
            has_audio_track=False,
            is_demo=is_demo,
            demo_id=demo_id,
            raw_media_retained=bool(save_raw and settings.PERSIST_RAW_UPLOADS),
            status="processing",
        )
        db.add(analysis)
        db.commit()

        try:
            # AGENT 1: Vision Agent
            vision_out, rec1 = self.vision_agent.run_for_image(image_pil)

            # AGENT 2: Forensic Analysis Agent
            primary_bbox = vision_out.faces[0].bbox if vision_out.faces else None
            forensic_out, rec2 = self.forensic_agent.run(
                image_pil=image_pil,
                rgb=vision_out.rgb,
                primary_face_bbox=primary_bbox,
            )

            # AGENT 3: Deepfake Detection Agent
            detection_out, rec3 = self.detection_agent.run_image(image_pil, vision_out)

            # AGENT 4: Verification Agent
            verification_out, rec4 = self.verification_agent.run(
                detection=detection_out,
                forensic=forensic_out,
                faces_detected=len(vision_out.faces),
                quality_flags=vision_out.quality_flags,
                frames_analysed=1,
                suspicious_frames=1 if (detection_out.manipulation_score or 0) >= settings.MANIPULATION_THRESHOLD else 0,
            )

            # AGENT 5: Report Agent
            report_summary, rec5 = self.report_agent.run(
                media_type="image",
                filename=original_filename,
                detection=detection_out,
                forensic=forensic_out,
                verification=verification_out,
                faces_detected=len(vision_out.faces),
                frames_analysed=1,
                suspicious_frames=1 if (detection_out.manipulation_score or 0) >= settings.MANIPULATION_THRESHOLD else 0,
            )

            # Save processed visual artifacts (scaled previews/maps — NOT raw file)
            orig_preview = _save_rgb(vision_out.rgb, artifact_dir / "original_preview.png")
            annotated_preview = _save_rgb(
                vision_out.annotated_rgb if vision_out.annotated_rgb is not None else vision_out.rgb,
                artifact_dir / "annotated_faces.png",
            )
            ela_name = _save_rgb(forensic_out.ela_rgb, artifact_dir / "ela_map.png")
            fft_name = _save_rgb(forensic_out.fft_rgb, artifact_dir / "fft_spectrum.png")

            heatmap_name = None
            overlay_name = None
            expl_method = None
            expl_stats: Dict[str, Any] = {}
            if detection_out.primary_explainability is not None:
                expl = detection_out.primary_explainability
                expl_method = expl.method
                expl_stats = expl.stats
                if detection_out.primary_crop_bbox is not None:
                    full_heat, full_over = map_crop_cam_to_full_image(
                        vision_out.rgb,
                        detection_out.primary_crop_bbox,
                        expl.raw_map,
                    )
                    heatmap_name = _save_rgb(full_heat, artifact_dir / "gradcam_heatmap.png")
                    overlay_name = _save_rgb(full_over, artifact_dir / "gradcam_overlay.png")
                else:
                    heatmap_name = _save_rgb(expl.heatmap_rgb, artifact_dir / "gradcam_heatmap.png")
                    overlay_name = _save_rgb(expl.overlay_rgb, artifact_dir / "gradcam_overlay.png")

            forensic_metrics_full = {
                **forensic_out.forensic_metrics,
                "anomaly_level": forensic_out.anomaly_level,
                "indicators": forensic_out.indicators,
                "image_blur_score": vision_out.image_blur_score,
                "image_brightness": vision_out.image_brightness,
                "quality_flags": vision_out.quality_flags,
                "face_boxes": [
                    {
                        "bbox": list(f.bbox),
                        "resolution": f"{f.width}x{f.height}",
                        "blur_score": f.blur_score,
                        "detector": f.detector,
                    }
                    for f in vision_out.faces
                ],
                "face_scores": detection_out.face_scores,
                "full_frame_score": detection_out.full_frame_score,
                "explainability_stats": expl_stats,
                "entropy_normalized": detection_out.entropy_normalized,
            }

            result = DetectionResult(
                analysis_id=analysis_id,
                assessment_category=verification_out.assessment_category,
                model_id=detection_out.model_id,
                model_architecture=detection_out.model_architecture,
                model_mode=detection_out.model_mode,
                inference_device=detection_out.device,
                predicted_label=detection_out.predicted_label,
                manipulation_score=detection_out.manipulation_score,
                model_confidence=detection_out.model_confidence,
                raw_scores_json=json.dumps(detection_out.raw_scores),
                faces_detected=len(vision_out.faces),
                frames_analysed=1,
                suspicious_frames_count=1 if (detection_out.manipulation_score or 0) >= settings.MANIPULATION_THRESHOLD else 0,
                explanation_method=expl_method,
                original_preview_path=orig_preview,
                annotated_preview_path=annotated_preview,
                heatmap_artifact_path=heatmap_name,
                overlay_artifact_path=overlay_name,
                ela_artifact_path=ela_name,
                fft_artifact_path=fft_name,
                metadata_findings_json=json.dumps(forensic_out.metadata_findings, default=str),
                forensic_metrics_json=json.dumps(forensic_metrics_full, default=str),
                verification_json=json.dumps(verification_out.__dict__, default=str),
                report_summary_json=json.dumps(report_summary, default=str),
                explanation_text=report_summary["explainability_note"],
                disclaimer_text=PROBABILISTIC_DISCLAIMER,
            )
            db.add(result)
            _persist_agent_logs(db, analysis_id, [rec1, rec2, rec3, rec4, rec5])

            analysis.status = "completed"
            analysis.analysis_duration_ms = round((time.perf_counter() - t_total) * 1000.0, 2)
            db.commit()
            db.refresh(analysis)
            return analysis
        except Exception as exc:
            analysis.status = "failed"
            analysis.error_message = str(exc)
            analysis.analysis_duration_ms = round((time.perf_counter() - t_total) * 1000.0, 2)
            db.commit()
            raise

    def analyse_video(
        self,
        db: Session,
        video_path: Path,
        original_filename: str,
        mime_type: str,
        file_size_bytes: int,
        file_hash_sha256: str,
        frame_interval: Optional[int] = None,
        max_frames: Optional[int] = None,
        is_demo: bool = False,
        demo_id: Optional[str] = None,
    ) -> MediaAnalysis:
        analysis_id = f"nxv_{uuid.uuid4().hex[:15]}"
        artifact_dir = ARTIFACTS_DIR / analysis_id
        artifact_dir.mkdir(parents=True, exist_ok=True)
        t_total = time.perf_counter()

        analysis = MediaAnalysis(
            id=analysis_id,
            original_filename=original_filename,
            media_type="video",
            mime_type=mime_type,
            file_hash_sha256=file_hash_sha256,
            file_size_bytes=file_size_bytes,
            is_demo=is_demo,
            demo_id=demo_id,
            raw_media_retained=False,
            status="processing",
        )
        db.add(analysis)
        db.commit()

        try:
            # AGENT 1: Vision Agent — Extract frames & detect faces across sampled frames
            v_start = datetime.now(timezone.utc)
            tv0 = time.perf_counter()
            vmeta = extract_video_frames(video_path, frame_interval=frame_interval, max_frames=max_frames)
            analysis.width = vmeta.width
            analysis.height = vmeta.height
            analysis.duration_sec = vmeta.duration_sec
            analysis.fps = vmeta.fps
            analysis.total_video_frames = vmeta.total_frames
            analysis.frame_interval_used = vmeta.frame_interval_used
            analysis.has_audio_track = vmeta.has_audio_track

            frame_vision_outputs = []
            total_faces_seen = 0
            blur_scores = []
            for f in vmeta.frames:
                vout = self.vision_agent.detect_faces(f.rgb, draw_annotations=True)
                frame_vision_outputs.append((f, vout))
                total_faces_seen += len(vout.faces)
                blur_scores.append(vout.image_blur_score)

            v_flags = []
            if total_faces_seen == 0:
                v_flags.append("no_face_detected_fallback_full_frame")
            if blur_scores and float(np.mean(blur_scores)) < 35.0:
                v_flags.append("low_sharpness_blur_detected")
            if vmeta.has_audio_track:
                v_flags.append("audio_track_present_not_analysed")

            v_dur = (time.perf_counter() - tv0) * 1000.0
            v_payload = {
                "dimensions": f"{vmeta.width}x{vmeta.height}",
                "fps": vmeta.fps,
                "duration_sec": vmeta.duration_sec,
                "total_frames": vmeta.total_frames,
                "sampled_frames": len(vmeta.frames),
                "frame_interval_used": vmeta.frame_interval_used,
                "total_face_detections": total_faces_seen,
                "has_audio_track": vmeta.has_audio_track,
                "quality_flags": v_flags,
            }
            rec1 = AgentStepRecord(
                agent_name=self.vision_agent.NAME,
                agent_role=self.vision_agent.ROLE,
                step_order=1,
                status="completed" if total_faces_seen > 0 else "warning",
                duration_ms=round(v_dur, 2),
                summary_text=(
                    f"Extracted {len(vmeta.frames)} sampled frames (interval={vmeta.frame_interval_used}, "
                    f"duration={vmeta.duration_sec}s, fps={vmeta.fps}) and localized {total_faces_seen} face instance(s)."
                    + (" Note: Audio track detected but NOT analysed." if vmeta.has_audio_track else "")
                ),
                input_summary={"media_type": "video", "file_size_bytes": file_size_bytes},
                output_summary=v_payload,
                envelope=MessageEnvelope(
                    sender=self.vision_agent.NAME,
                    recipient="FORENSIC & DETECTION AGENTS",
                    message_type="VIDEO_FRAMES_EXTRACTED",
                    payload=v_payload,
                    flags=v_flags,
                ),
                started_at=v_start,
                completed_at=datetime.now(timezone.utc),
            )

            # AGENT 3: Run deepfake classification across sampled frames
            d_start = datetime.now(timezone.utc)
            td0 = time.perf_counter()
            frame_scores: List[float] = []
            frame_confs: List[float] = []
            frame_records: List[FrameAnalysis] = []
            peak_idx = 0
            peak_score = -1.0
            model_available = True
            model_err = None
            last_raw_scores: Dict[str, float] = {}
            suspicious_count = 0

            for idx, (vf, vout) in enumerate(frame_vision_outputs):
                frame_area = max(vout.width * vout.height, 1)
                use_crop = bool(
                    vout.faces and ((vout.faces[0].width * vout.faces[0].height) / frame_area) < 0.12
                )
                target_pil = vout.faces[0].crop_pil if use_crop else Image.fromarray(vf.rgb)
                pred = model_manager.predict_pil(target_pil, with_explainability=False)
                if not pred.available:
                    model_available = False
                    model_err = pred.error
                    frame_img_name = _save_rgb(vout.annotated_rgb if vout.annotated_rgb is not None else vf.rgb, artifact_dir / f"frame_{vf.frame_index:04d}.png", max_side=640)
                    frame_records.append(
                        FrameAnalysis(
                            analysis_id=analysis_id,
                            frame_index=vf.frame_index,
                            timestamp_sec=vf.timestamp_sec,
                            faces_detected=len(vout.faces),
                            face_boxes_json=json.dumps([list(fc.bbox) for fc in vout.faces]),
                            predicted_label=None,
                            manipulation_score=None,
                            model_confidence=None,
                            is_suspicious=False,
                            blur_score=vout.image_blur_score,
                            frame_artifact_path=frame_img_name,
                            details_json=json.dumps({"error": pred.error}),
                        )
                    )
                    continue

                fscore = pred.manipulation_score if pred.manipulation_score is not None else 0.0
                is_susp = fscore >= settings.MANIPULATION_THRESHOLD
                if is_susp:
                    suspicious_count += 1
                frame_scores.append(fscore)
                frame_confs.append(pred.model_confidence or 0.0)
                last_raw_scores = pred.raw_scores

                if fscore > peak_score:
                    peak_score = fscore
                    peak_idx = idx

                frame_img_name = _save_rgb(
                    vout.annotated_rgb if vout.annotated_rgb is not None else vf.rgb,
                    artifact_dir / f"frame_{vf.frame_index:04d}.png",
                    max_side=640,
                )
                frame_records.append(
                    FrameAnalysis(
                        analysis_id=analysis_id,
                        frame_index=vf.frame_index,
                        timestamp_sec=vf.timestamp_sec,
                        faces_detected=len(vout.faces),
                        face_boxes_json=json.dumps([list(fc.bbox) for fc in vout.faces]),
                        predicted_label=pred.predicted_label,
                        manipulation_score=round(fscore, 4),
                        model_confidence=round(pred.model_confidence or 0.0, 4),
                        is_suspicious=is_susp,
                        blur_score=vout.image_blur_score,
                        frame_artifact_path=frame_img_name,
                        details_json=json.dumps(
                            {
                                "raw_scores": pred.raw_scores,
                                "scored_region": "face_crop" if vout.faces else "full_frame",
                                "inference_ms": pred.inference_ms,
                            }
                        ),
                    )
                )

            # Pick peak frame for Forensic Analysis + Grad-CAM visual explanation
            peak_vf, peak_vout = frame_vision_outputs[peak_idx]
            peak_bbox = peak_vout.faces[0].bbox if peak_vout.faces else None
            peak_pil_full = Image.fromarray(peak_vf.rgb)

            # AGENT 2: Forensic analysis on peak frame
            forensic_out, rec2 = self.forensic_agent.run(
                image_pil=peak_pil_full,
                rgb=peak_vf.rgb,
                primary_face_bbox=peak_bbox,
                extra_media_info={
                    "fps": vmeta.fps,
                    "duration_sec": vmeta.duration_sec,
                    "total_frames": vmeta.total_frames,
                    "has_audio_track": vmeta.has_audio_track,
                    "audio_analysed": False,
                    "inspected_peak_frame_index": peak_vf.frame_index,
                },
            )

            # Generate Grad-CAM on peak frame
            primary_expl = None
            expl_method = None
            expl_stats: Dict[str, Any] = {}
            heatmap_name = None
            overlay_name = None

            if model_available and frame_scores:
                p_area = max(peak_vout.width * peak_vout.height, 1)
                use_peak_crop = bool(
                    peak_vout.faces and ((peak_vout.faces[0].width * peak_vout.faces[0].height) / p_area) < 0.12
                )
                peak_target = peak_vout.faces[0].crop_pil if use_peak_crop else peak_pil_full
                peak_expl_pred = model_manager.predict_pil(peak_target, with_explainability=True)
                primary_expl = peak_expl_pred.explainability
                if primary_expl is not None:
                    expl_method = primary_expl.method
                    expl_stats = primary_expl.stats
                    if use_peak_crop:
                        fh, fo = map_crop_cam_to_full_image(
                            peak_vf.rgb,
                            peak_vout.faces[0].padded_bbox,
                            primary_expl.raw_map,
                        )
                        heatmap_name = _save_rgb(fh, artifact_dir / "gradcam_heatmap.png")
                        overlay_name = _save_rgb(fo, artifact_dir / "gradcam_overlay.png")
                    else:
                        heatmap_name = _save_rgb(primary_expl.heatmap_rgb, artifact_dir / "gradcam_heatmap.png")
                        overlay_name = _save_rgb(primary_expl.overlay_rgb, artifact_dir / "gradcam_overlay.png")
                    frame_records[peak_idx].heatmap_artifact_path = overlay_name

            # Aggregate video-level score: blend mean + 90th percentile so localized manipulated segments surface honestly
            st = model_manager.status()
            if model_available and frame_scores:
                arr = np.array(frame_scores)
                mean_score = float(arr.mean())
                p90_score = float(np.percentile(arr, 90))
                score_std = float(arr.std())
                # If >= 25% frames are suspicious or p90 is strongly elevated, reflect that clearly
                agg_score = round(0.55 * mean_score + 0.45 * p90_score, 4)
                agg_conf = round(float(np.mean(frame_confs)), 4)
                pred_label = "Deepfake" if agg_score >= settings.MANIPULATION_THRESHOLD else (
                    "Realism" if agg_score <= settings.INCONCLUSIVE_LOW_THRESHOLD else "Borderline"
                )
            else:
                agg_score = None
                agg_conf = None
                score_std = None
                mean_score = None
                p90_score = None
                pred_label = None

            d_dur = (time.perf_counter() - td0) * 1000.0
            detection_out = DetectionOutput(
                available=model_available and bool(frame_scores),
                model_id=st["model_id"],
                model_architecture=st["architecture"] or "unavailable",
                model_mode="pretrained_live" if (model_available and frame_scores) else "demonstration_unavailable",
                device=st["device"],
                predicted_label=pred_label,
                manipulation_score=agg_score,
                model_confidence=agg_conf,
                entropy_normalized=None,
                raw_scores=last_raw_scores,
                full_frame_score=mean_score,
                used_face_crop=total_faces_seen > 0,
                primary_explainability=primary_expl,
                limitations=self.detection_agent.LIMITATIONS,
                error=model_err,
            )
            d_payload = {
                "available": detection_out.available,
                "model_id": detection_out.model_id,
                "frames_analysed": len(frame_records),
                "suspicious_frames": suspicious_count,
                "mean_frame_score": round(mean_score, 4) if mean_score is not None else None,
                "p90_frame_score": round(p90_score, 4) if p90_score is not None else None,
                "frame_score_std": round(score_std, 4) if score_std is not None else None,
                "aggregated_manipulation_score": agg_score,
                "peak_frame_index": peak_vf.frame_index,
                "peak_timestamp_sec": peak_vf.timestamp_sec,
            }
            rec3 = AgentStepRecord(
                agent_name=self.detection_agent.NAME,
                agent_role=self.detection_agent.ROLE,
                step_order=3,
                status="completed" if detection_out.available else "failed",
                duration_ms=round(d_dur, 2),
                summary_text=(
                    f"Evaluated {len(frame_records)} video frames with {detection_out.model_id}. "
                    f"Flagged {suspicious_count} suspicious frame(s). Aggregated score: "
                    f"{(agg_score*100):.1f}% (mean={(mean_score*100):.1f}%, p90={(p90_score*100):.1f}%)."
                    if detection_out.available and agg_score is not None
                    else f"Video inference unavailable: {model_err}"
                ),
                input_summary={"frames": len(frame_records), "model_id": detection_out.model_id},
                output_summary=d_payload,
                envelope=MessageEnvelope(
                    sender=self.detection_agent.NAME,
                    recipient="VERIFICATION AGENT",
                    message_type="VIDEO_DETECTION_COMPLETE",
                    payload=d_payload,
                    confidence=agg_conf,
                    flags=[f"suspicious_frames:{suspicious_count}"],
                ),
                started_at=d_start,
                completed_at=datetime.now(timezone.utc),
            )

            # AGENT 4: Verification Agent
            verification_out, rec4 = self.verification_agent.run(
                detection=detection_out,
                forensic=forensic_out,
                faces_detected=total_faces_seen,
                quality_flags=v_flags,
                frames_analysed=len(frame_records),
                suspicious_frames=suspicious_count,
                frame_score_std=score_std,
            )

            # AGENT 5: Report Agent
            report_summary, rec5 = self.report_agent.run(
                media_type="video",
                filename=original_filename,
                detection=detection_out,
                forensic=forensic_out,
                verification=verification_out,
                faces_detected=total_faces_seen,
                frames_analysed=len(frame_records),
                suspicious_frames=suspicious_count,
                has_audio_track=vmeta.has_audio_track,
            )

            orig_preview = _save_rgb(peak_vf.rgb, artifact_dir / "original_preview.png")
            annotated_preview = _save_rgb(
                peak_vout.annotated_rgb if peak_vout.annotated_rgb is not None else peak_vf.rgb,
                artifact_dir / "annotated_faces.png",
            )
            ela_name = _save_rgb(forensic_out.ela_rgb, artifact_dir / "ela_map.png")
            fft_name = _save_rgb(forensic_out.fft_rgb, artifact_dir / "fft_spectrum.png")

            forensic_metrics_full = {
                **forensic_out.forensic_metrics,
                "anomaly_level": forensic_out.anomaly_level,
                "indicators": forensic_out.indicators,
                "quality_flags": v_flags,
                "peak_frame_index": peak_vf.frame_index,
                "peak_timestamp_sec": peak_vf.timestamp_sec,
                "mean_frame_score": round(mean_score, 4) if mean_score is not None else None,
                "p90_frame_score": round(p90_score, 4) if p90_score is not None else None,
                "frame_score_std": round(score_std, 4) if score_std is not None else None,
                "explainability_stats": expl_stats,
                "audio_analysed": False,
            }

            result = DetectionResult(
                analysis_id=analysis_id,
                assessment_category=verification_out.assessment_category,
                model_id=detection_out.model_id,
                model_architecture=detection_out.model_architecture,
                model_mode=detection_out.model_mode,
                inference_device=detection_out.device,
                predicted_label=detection_out.predicted_label,
                manipulation_score=agg_score,
                model_confidence=agg_conf,
                raw_scores_json=json.dumps(last_raw_scores),
                faces_detected=total_faces_seen,
                frames_analysed=len(frame_records),
                suspicious_frames_count=suspicious_count,
                explanation_method=expl_method,
                original_preview_path=orig_preview,
                annotated_preview_path=annotated_preview,
                heatmap_artifact_path=heatmap_name,
                overlay_artifact_path=overlay_name,
                ela_artifact_path=ela_name,
                fft_artifact_path=fft_name,
                metadata_findings_json=json.dumps(forensic_out.metadata_findings, default=str),
                forensic_metrics_json=json.dumps(forensic_metrics_full, default=str),
                verification_json=json.dumps(verification_out.__dict__, default=str),
                report_summary_json=json.dumps(report_summary, default=str),
                explanation_text=report_summary["explainability_note"],
                disclaimer_text=PROBABILISTIC_DISCLAIMER,
            )
            db.add(result)
            db.add_all(frame_records)
            _persist_agent_logs(db, analysis_id, [rec1, rec2, rec3, rec4, rec5])

            analysis.status = "completed"
            analysis.analysis_duration_ms = round((time.perf_counter() - t_total) * 1000.0, 2)
            db.commit()
            db.refresh(analysis)
            return analysis
        except Exception as exc:
            analysis.status = "failed"
            analysis.error_message = str(exc)
            analysis.analysis_duration_ms = round((time.perf_counter() - t_total) * 1000.0, 2)
            db.commit()
            raise


orchestrator = AnalysisOrchestrator()
