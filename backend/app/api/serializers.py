import json
from typing import Any, Dict, List

from ..database import AgentExecutionLog, FrameAnalysis, MediaAnalysis


def _loads(val: str | None, default: Any):
    if not val:
        return default
    try:
        return json.loads(val)
    except Exception:
        return default


def _artifact_url(analysis_id: str, filename: str | None) -> str | None:
    if not filename:
        return None
    return f"/api/artifacts/{analysis_id}/{filename}"


def serialize_agent_log(log: AgentExecutionLog) -> Dict[str, Any]:
    return {
        "id": log.id,
        "analysis_id": log.analysis_id,
        "agent_name": log.agent_name,
        "agent_role": log.agent_role,
        "step_order": log.step_order,
        "status": log.status,
        "duration_ms": log.duration_ms,
        "summary_text": log.summary_text,
        "input_summary": _loads(log.input_summary_json, {}),
        "output_summary": _loads(log.output_summary_json, {}),
        "message_envelope": _loads(log.message_envelope_json, {}),
        "started_at": log.started_at.isoformat() if log.started_at else "",
        "completed_at": log.completed_at.isoformat() if log.completed_at else "",
    }


def serialize_frame(analysis_id: str, frame: FrameAnalysis) -> Dict[str, Any]:
    return {
        "frame_index": frame.frame_index,
        "timestamp_sec": frame.timestamp_sec,
        "faces_detected": frame.faces_detected,
        "face_boxes": _loads(frame.face_boxes_json, []),
        "predicted_label": frame.predicted_label,
        "manipulation_score": frame.manipulation_score,
        "model_confidence": frame.model_confidence,
        "is_suspicious": frame.is_suspicious,
        "blur_score": frame.blur_score,
        "frame_artifact_url": _artifact_url(analysis_id, frame.frame_artifact_path),
        "heatmap_artifact_url": _artifact_url(analysis_id, frame.heatmap_artifact_path),
        "details": _loads(frame.details_json, {}),
    }


def serialize_analysis_summary(a: MediaAnalysis) -> Dict[str, Any]:
    res = a.result
    return {
        "id": a.id,
        "original_filename": a.original_filename,
        "media_type": a.media_type,
        "is_demo": a.is_demo,
        "demo_id": a.demo_id,
        "status": a.status,
        "assessment_category": res.assessment_category if res else "Analysis unavailable",
        "predicted_label": res.predicted_label if res else None,
        "manipulation_score": res.manipulation_score if res else None,
        "model_confidence": res.model_confidence if res else None,
        "model_mode": res.model_mode if res else "demonstration_unavailable",
        "faces_detected": res.faces_detected if res else 0,
        "frames_analysed": res.frames_analysed if res else 0,
        "suspicious_frames_count": res.suspicious_frames_count if res else 0,
        "analysis_duration_ms": a.analysis_duration_ms,
        "original_preview_url": _artifact_url(a.id, res.original_preview_path if res else None),
        "created_at": a.created_at.isoformat() if a.created_at else "",
    }


def serialize_analysis_detail(a: MediaAnalysis) -> Dict[str, Any]:
    res = a.result
    res_dict = None
    if res:
        res_dict = {
            "assessment_category": res.assessment_category,
            "model_id": res.model_id,
            "model_architecture": res.model_architecture,
            "model_mode": res.model_mode,
            "inference_device": res.inference_device,
            "predicted_label": res.predicted_label,
            "manipulation_score": res.manipulation_score,
            "model_confidence": res.model_confidence,
            "raw_scores": _loads(res.raw_scores_json, {}),
            "faces_detected": res.faces_detected,
            "frames_analysed": res.frames_analysed,
            "suspicious_frames_count": res.suspicious_frames_count,
            "explanation_method": res.explanation_method,
            "original_preview_url": _artifact_url(a.id, res.original_preview_path),
            "annotated_preview_url": _artifact_url(a.id, res.annotated_preview_path),
            "heatmap_artifact_url": _artifact_url(a.id, res.heatmap_artifact_path),
            "overlay_artifact_url": _artifact_url(a.id, res.overlay_artifact_path),
            "ela_artifact_url": _artifact_url(a.id, res.ela_artifact_path),
            "fft_artifact_url": _artifact_url(a.id, res.fft_artifact_path),
            "metadata_findings": _loads(res.metadata_findings_json, {}),
            "forensic_metrics": _loads(res.forensic_metrics_json, {}),
            "verification": _loads(res.verification_json, {}),
            "report_summary": _loads(res.report_summary_json, {}),
            "explanation_text": res.explanation_text,
            "disclaimer_text": res.disclaimer_text,
        }

    return {
        "id": a.id,
        "original_filename": a.original_filename,
        "media_type": a.media_type,
        "mime_type": a.mime_type,
        "file_hash_sha256": a.file_hash_sha256,
        "file_size_bytes": a.file_size_bytes,
        "width": a.width,
        "height": a.height,
        "duration_sec": a.duration_sec,
        "fps": a.fps,
        "total_video_frames": a.total_video_frames,
        "frame_interval_used": a.frame_interval_used,
        "has_audio_track": a.has_audio_track,
        "is_demo": a.is_demo,
        "demo_id": a.demo_id,
        "raw_media_retained": a.raw_media_retained,
        "status": a.status,
        "error_message": a.error_message,
        "analysis_duration_ms": a.analysis_duration_ms,
        "created_at": a.created_at.isoformat() if a.created_at else "",
        "result": res_dict,
        "frames": [serialize_frame(a.id, f) for f in a.frames],
        "agent_logs": [serialize_agent_log(lg) for lg in a.agent_logs],
        "reports": [
            {
                "id": r.id,
                "report_filename": r.report_filename,
                "report_size_bytes": r.report_size_bytes,
                "sha256_hash": r.sha256_hash,
                "generated_at": r.generated_at.isoformat() if r.generated_at else "",
                "download_url": f"/api/reports/{r.id}/download",
            }
            for r in a.reports
        ],
    }
