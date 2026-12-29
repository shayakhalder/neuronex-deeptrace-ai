from dataclasses import dataclass, field
from datetime import datetime, timezone
import time
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image

from .bus import AgentStepRecord, MessageEnvelope
from .vision_agent import VisionOutput
from ..services.explainability import ExplainabilityResult
from ..services.model_manager import ModelPrediction, model_manager


@dataclass
class DetectionOutput:
    available: bool
    model_id: str
    model_architecture: str
    model_mode: str
    device: str
    predicted_label: Optional[str]
    manipulation_score: Optional[float]
    model_confidence: Optional[float]
    entropy_normalized: Optional[float]
    raw_scores: Dict[str, float]
    full_frame_score: Optional[float] = None
    face_scores: List[Dict[str, Any]] = field(default_factory=list)
    used_face_crop: bool = False
    primary_explainability: Optional[ExplainabilityResult] = None
    primary_crop_bbox: Optional[Tuple[int, int, int, int]] = None
    limitations: List[str] = field(default_factory=list)
    error: Optional[str] = None


class DeepfakeDetectionAgent:
    """
    AGENT 3: DEEPFAKE DETECTION AGENT
    Executes the modular Hugging Face Vision Transformer model on face crops
    and full-frame context, generates Grad-CAM visual explainability,
    and explicitly records model uncertainty and known limitations.
    """

    NAME = "DEEPFAKE DETECTION AGENT"
    ROLE = "Deep Learning Classification & Grad-CAM"

    LIMITATIONS = [
        "Model output is a softmax score over training classes, not a calibrated real-world probability.",
        "Trained primarily on facial imagery; non-face regions or heavy occlusions lower reliability.",
        "Concept drift: newer generative models (2025–2026) may evade detectors trained on older benchmarks.",
        "Sensitive to aggressive JPEG/MP4 re-compression, filters, and extreme resizing.",
        "Audio streams are NOT analysed by this visual classifier.",
    ]

    def run_image(self, image_pil: Image.Image, vision: VisionOutput) -> Tuple[DetectionOutput, AgentStepRecord]:
        started = datetime.now(timezone.utc)
        t0 = time.perf_counter()

        # Run full-frame inference first (with explainability if no face is found)
        has_faces = len(vision.faces) > 0
        full_pred: ModelPrediction = model_manager.predict_pil(
            image_pil, with_explainability=not has_faces
        )

        if not full_pred.available:
            duration = (time.perf_counter() - t0) * 1000.0
            completed = datetime.now(timezone.utc)
            out = DetectionOutput(
                available=False,
                model_id=full_pred.model_id,
                model_architecture="unavailable",
                model_mode="demonstration_unavailable",
                device=full_pred.device,
                predicted_label=None,
                manipulation_score=None,
                model_confidence=None,
                entropy_normalized=None,
                raw_scores={},
                limitations=self.LIMITATIONS,
                error=full_pred.error,
            )
            payload = {"available": False, "model_id": full_pred.model_id, "error": full_pred.error}
            env = MessageEnvelope(
                sender=self.NAME,
                recipient="VERIFICATION AGENT",
                message_type="DETECTION_UNAVAILABLE",
                payload=payload,
                flags=["model_weights_unavailable"],
            )
            rec = AgentStepRecord(
                agent_name=self.NAME,
                agent_role=self.ROLE,
                step_order=3,
                status="failed",
                duration_ms=round(duration, 2),
                summary_text=f"Model inference unavailable: {full_pred.error}",
                input_summary={"faces_to_score": len(vision.faces), "model_id": full_pred.model_id},
                output_summary=payload,
                envelope=env,
                started_at=started,
                completed_at=completed,
            )
            return out, rec

        face_scores: List[Dict[str, Any]] = []
        primary_expl = full_pred.explainability
        primary_crop_bbox = None
        selected_pred = full_pred
        used_face = False

        if has_faces:
            img_area = max(vision.width * vision.height, 1)
            is_closeup_portrait = (
                max(vision.width, vision.height) <= 384
                or any(((f.width * f.height) / img_area) >= 0.12 for f in vision.faces)
            )
            best_score = -1.0
            for idx, face in enumerate(vision.faces[:4]):
                need_crop_expl = (not is_closeup_portrait) and (idx == 0)
                fp = model_manager.predict_pil(face.crop_pil, with_explainability=need_crop_expl)
                if not fp.available:
                    continue
                entry = {
                    "face_index": idx + 1,
                    "bbox": list(face.bbox),
                    "area_ratio": round((face.width * face.height) / img_area, 3),
                    "predicted_label": fp.predicted_label,
                    "manipulation_score": fp.manipulation_score,
                    "model_confidence": fp.model_confidence,
                    "raw_scores": fp.raw_scores,
                    "inference_ms": fp.inference_ms,
                }
                face_scores.append(entry)
                if not is_closeup_portrait:
                    score_val = fp.manipulation_score if fp.manipulation_score is not None else 0.0
                    if score_val > best_score:
                        best_score = score_val
                        selected_pred = fp
                        used_face = True
                        if fp.explainability is not None:
                            primary_expl = fp.explainability
                            primary_crop_bbox = face.padded_bbox

            if is_closeup_portrait:
                # Preserve native portrait framing to prevent upscaling/re-crop domain shift
                expl_full = model_manager.predict_pil(image_pil, with_explainability=True)
                selected_pred = expl_full
                primary_expl = expl_full.explainability
                primary_crop_bbox = None
                used_face = False
            elif primary_expl is None and vision.faces:
                primary_pred_expl = model_manager.predict_pil(vision.faces[0].crop_pil, with_explainability=True)
                primary_expl = primary_pred_expl.explainability
                primary_crop_bbox = vision.faces[0].padded_bbox

        duration = (time.perf_counter() - t0) * 1000.0
        completed = datetime.now(timezone.utc)

        out = DetectionOutput(
            available=True,
            model_id=selected_pred.model_id,
            model_architecture=selected_pred.model_architecture,
            model_mode=selected_pred.model_mode,
            device=selected_pred.device,
            predicted_label=selected_pred.predicted_label,
            manipulation_score=selected_pred.manipulation_score,
            model_confidence=selected_pred.model_confidence,
            entropy_normalized=selected_pred.entropy_normalized,
            raw_scores=selected_pred.raw_scores,
            full_frame_score=full_pred.manipulation_score,
            face_scores=face_scores,
            used_face_crop=used_face,
            primary_explainability=primary_expl,
            primary_crop_bbox=primary_crop_bbox,
            limitations=self.LIMITATIONS,
        )

        payload = {
            "available": True,
            "model_id": out.model_id,
            "architecture": out.model_architecture,
            "device": out.device,
            "predicted_label": out.predicted_label,
            "manipulation_score": out.manipulation_score,
            "model_confidence": out.model_confidence,
            "entropy_normalized": out.entropy_normalized,
            "raw_scores": out.raw_scores,
            "full_frame_score": out.full_frame_score,
            "face_scores_count": len(face_scores),
            "used_face_crop": used_face,
            "explainability_method": primary_expl.method if primary_expl else None,
        }
        summary = (
            f"Ran {out.model_architecture} ({out.model_id}) on {out.device}. "
            f"Predicted label: '{out.predicted_label}' | Manipulation class score: "
            f"{(out.manipulation_score or 0)*100:.1f}% | Softmax confidence: "
            f"{(out.model_confidence or 0)*100:.1f}%."
        )
        if primary_expl:
            summary += f" Generated explainability map via {primary_expl.method}."

        env = MessageEnvelope(
            sender=self.NAME,
            recipient="VERIFICATION AGENT",
            message_type="MODEL_INFERENCE_COMPLETE",
            payload=payload,
            confidence=out.model_confidence,
            flags=["face_crop_scored" if used_face else "full_frame_scored"],
        )
        rec = AgentStepRecord(
            agent_name=self.NAME,
            agent_role=self.ROLE,
            step_order=3,
            status="completed",
            duration_ms=round(duration, 2),
            summary_text=summary,
            input_summary={"faces_detected": len(vision.faces), "model_id": out.model_id},
            output_summary=payload,
            envelope=env,
            started_at=started,
            completed_at=completed,
        )
        return out, rec
