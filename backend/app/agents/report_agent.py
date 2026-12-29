from datetime import datetime, timezone
import time
from typing import Any, Dict, List, Tuple

from .bus import AgentStepRecord, MessageEnvelope
from .detection_agent import DetectionOutput
from .forensic_agent import ForensicOutput
from .verification_agent import VerificationOutput
from ..config import (
    CATEGORY_INCONCLUSIVE,
    CATEGORY_NO_MANIPULATION,
    CATEGORY_POTENTIALLY_MANIPULATED,
    PROBABILISTIC_DISCLAIMER,
)


class ReportAgent:
    """
    AGENT 5: REPORT AGENT
    Synthesizes verified findings from all upstream agents into a structured,
    readable authenticity assessment report with limitations and recommendations.
    """

    NAME = "REPORT AGENT"
    ROLE = "Report Synthesis & Risk Communication"

    def run(
        self,
        media_type: str,
        filename: str,
        detection: DetectionOutput,
        forensic: ForensicOutput,
        verification: VerificationOutput,
        faces_detected: int,
        frames_analysed: int = 1,
        suspicious_frames: int = 0,
        has_audio_track: bool = False,
    ) -> Tuple[Dict[str, Any], AgentStepRecord]:
        started = datetime.now(timezone.utc)
        t0 = time.perf_counter()

        cat = verification.assessment_category
        score_pct = f"{(detection.manipulation_score * 100):.1f}%" if detection.manipulation_score is not None else "N/A"
        conf_pct = f"{(detection.model_confidence * 100):.1f}%" if detection.model_confidence is not None else "N/A"

        if cat == CATEGORY_POTENTIALLY_MANIPULATED:
            executive_summary = (
                f"Automated visual analysis of '{filename}' ({media_type}) yielded an elevated manipulation "
                f"class score ({score_pct}) from {detection.model_id} across "
                f"{frames_analysed} analysed frame(s) ({suspicious_frames} flagged above threshold). "
                f"This output warrants independent human verification and provenance checks; "
                f"it is a probabilistic indicator and not definitive proof of manipulation."
            )
            recommendations = [
                "Inspect original source provenance (publisher, upload history, C2PA Content Credentials if available).",
                "Cross-check suspicious frames and Grad-CAM heatmaps alongside raw uncompressed source media if obtainable.",
                "Corroborate with an independent detection architecture trained on newer 2025–2026 synthesis datasets.",
                "Do not take high-stakes actions based solely on an automated classifier score.",
            ]
        elif cat == CATEGORY_NO_MANIPULATION:
            executive_summary = (
                f"No manipulation was detected by {detection.model_id} on '{filename}' ({media_type}) "
                f"(manipulation class score: {score_pct}; model softmax confidence: {conf_pct}). "
                f"Because AI detectors exhibit concept drift and blind spots on modern generators, "
                f"this result does NOT certify that the media is genuinely authentic."
            )
            recommendations = [
                "Treat this result as absence of detected cues by this specific model, not proof of authenticity.",
                "Verify context, metadata chain of custody, and independent reporting before relying on the media.",
                "If high-stakes verification is needed, evaluate with multiple diverse detectors and human forensic review.",
            ]
        elif cat == CATEGORY_INCONCLUSIVE:
            executive_summary = (
                f"Analysis of '{filename}' ({media_type}) is classified as Inconclusive "
                f"(manipulation class score: {score_pct}). Evidence sufficiency was rated "
                f"'{verification.evidence_sufficiency}' due to borderline confidence, contradictory signals, "
                f"or visual quality constraints."
            )
            recommendations = [
                "Supply a higher-resolution, uncompressed copy with clearly visible frontal faces if available.",
                "Review the specific uncertainty reasons and contradiction notes listed by the Verification Agent.",
                "Avoid binary real/fake conclusions when model scores lie in the uncertainty band.",
            ]
        else:
            executive_summary = (
                f"Automated model inference could not be completed for '{filename}'. "
                f"Reason: {detection.error or 'Model weights are currently unavailable.'} "
                f"Forensic metadata and signal inspections are provided without deepfake classification."
            )
            recommendations = [
                "Ensure pretrained model weights are downloaded (run backend/scripts/download_model.py).",
                "Confirm DEEPFAKE_MODEL_ID or MODEL_LOCAL_DIR is configured correctly in .env.",
                "Re-run the analysis once model status reports 'pretrained_live'.",
            ]

        limitations = list(detection.limitations)
        if has_audio_track:
            limitations.insert(
                0,
                "An audio stream was detected in this video file, but audio deepfake analysis is NOT implemented and was NOT performed.",
            )

        explanation_text = (
            "Grad-CAM / ViT attention overlays highlight spatial patches that contributed most strongly "
            "to the classifier's logit for the inspected class. Highlighted regions indicate model "
            "sensitivity (such as skin texture transitions, eyes, mouth boundaries, or lighting cues), "
            "NOT definitive proof of splicing or synthesis."
        )

        report_summary: Dict[str, Any] = {
            "headline": f"Authenticity Assessment: {cat}",
            "executive_summary": executive_summary,
            "key_findings": {
                "assessment_category": cat,
                "model_id": detection.model_id,
                "model_mode": detection.model_mode,
                "manipulation_score": detection.manipulation_score,
                "model_confidence": detection.model_confidence,
                "faces_detected": faces_detected,
                "frames_analysed": frames_analysed,
                "suspicious_frames": suspicious_frames,
                "forensic_anomaly_level": forensic.anomaly_level,
                "evidence_sufficiency": verification.evidence_sufficiency,
                "has_audio_track_unanalysed": has_audio_track,
            },
            "forensic_indicators": forensic.indicators,
            "verification_checks_passed": verification.checks_passed,
            "contradictions": verification.contradictions,
            "uncertainty_reasons": verification.uncertainty_reasons,
            "limitations": limitations,
            "recommendations": recommendations,
            "explainability_note": explanation_text,
            "disclaimer": PROBABILISTIC_DISCLAIMER,
        }

        duration = (time.perf_counter() - t0) * 1000.0
        completed = datetime.now(timezone.utc)
        summary = (
            f"Compiled structured authenticity report for '{filename}' with {len(recommendations)} "
            f"recommendation(s), {len(limitations)} documented limitation(s), and probabilistic disclaimer."
        )
        env = MessageEnvelope(
            sender=self.NAME,
            recipient="DATABASE & PDF GENERATOR",
            message_type="REPORT_SYNTHESIS_COMPLETE",
            payload={
                "headline": report_summary["headline"],
                "recommendations_count": len(recommendations),
                "limitations_count": len(limitations),
            },
        )
        return report_summary, AgentStepRecord(
            agent_name=self.NAME,
            agent_role=self.ROLE,
            step_order=5,
            status="completed",
            duration_ms=round(duration, 2),
            summary_text=summary,
            input_summary={"category": cat, "evidence_sufficiency": verification.evidence_sufficiency},
            output_summary={"headline": report_summary["headline"], "recommendations": recommendations},
            envelope=env,
            started_at=started,
            completed_at=completed,
        )
