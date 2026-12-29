from dataclasses import dataclass, field
from datetime import datetime, timezone
import time
from typing import Any, Dict, List, Optional, Tuple

from .bus import AgentStepRecord, MessageEnvelope
from .detection_agent import DetectionOutput
from .forensic_agent import ForensicOutput
from ..config import (
    CATEGORY_INCONCLUSIVE,
    CATEGORY_NO_MANIPULATION,
    CATEGORY_POTENTIALLY_MANIPULATED,
    CATEGORY_UNAVAILABLE,
    settings,
)


@dataclass
class VerificationOutput:
    assessment_category: str
    evidence_sufficiency: str  # sufficient | limited | insufficient
    evidence_sufficiency_score: float  # 0.0 - 1.0
    checks_passed: List[str] = field(default_factory=list)
    contradictions: List[str] = field(default_factory=list)
    uncertainty_reasons: List[str] = field(default_factory=list)
    overrode_model_label: bool = False


class VerificationAgent:
    """
    AGENT 4: VERIFICATION AGENT
    Audits upstream outputs from Vision, Forensic, and Detection agents.
    Flags contradictory signals, checks evidence sufficiency, and prevents
    unsupported or overconfident conclusions by routing borderline/poor-evidence
    cases to 'Inconclusive'.
    """

    NAME = "VERIFICATION AGENT"
    ROLE = "Consistency Check & Evidence Audit"

    def run(
        self,
        detection: DetectionOutput,
        forensic: ForensicOutput,
        faces_detected: int,
        quality_flags: List[str],
        frames_analysed: int = 1,
        suspicious_frames: int = 0,
        frame_score_std: Optional[float] = None,
    ) -> Tuple[VerificationOutput, AgentStepRecord]:
        started = datetime.now(timezone.utc)
        t0 = time.perf_counter()

        checks_passed: List[str] = []
        contradictions: List[str] = []
        uncertainty_reasons: List[str] = []

        if not detection.available or detection.manipulation_score is None:
            out = VerificationOutput(
                assessment_category=CATEGORY_UNAVAILABLE,
                evidence_sufficiency="insufficient",
                evidence_sufficiency_score=0.0,
                uncertainty_reasons=[
                    detection.error or "Deepfake classification model weights are not loaded."
                ],
            )
            duration = (time.perf_counter() - t0) * 1000.0
            completed = datetime.now(timezone.utc)
            payload = out.__dict__
            env = MessageEnvelope(
                sender=self.NAME,
                recipient="REPORT AGENT",
                message_type="VERIFICATION_UNAVAILABLE",
                payload=payload,
                flags=["analysis_unavailable"],
            )
            return out, AgentStepRecord(
                agent_name=self.NAME,
                agent_role=self.ROLE,
                step_order=4,
                status="warning",
                duration_ms=round(duration, 2),
                summary_text="Cannot verify authenticity claim because the deepfake model is unavailable.",
                input_summary={"model_available": False},
                output_summary=payload,
                envelope=env,
                started_at=started,
                completed_at=completed,
            )

        score = detection.manipulation_score
        low_t = settings.INCONCLUSIVE_LOW_THRESHOLD
        high_t = settings.MANIPULATION_THRESHOLD

        # Start sufficiency at 1.0 and deduct for real evidence gaps
        suff = 1.0
        if faces_detected > 0:
            checks_passed.append(f"Face region localized ({faces_detected} detected).")
        else:
            suff -= 0.25
            uncertainty_reasons.append(
                "No face detected by Haar Cascade; classification ran on the full frame, which is less reliable for face-trained models."
            )

        if "low_sharpness_blur_detected" in quality_flags:
            suff -= 0.20
            uncertainty_reasons.append("Significant blur / low sharpness detected in input media.")
        else:
            checks_passed.append("Image/frame sharpness meets minimum inspection baseline.")

        if "low_source_resolution" in quality_flags:
            suff -= 0.20
            uncertainty_reasons.append("Low spatial resolution (<160px) degrades artifact visibility.")

        if "underexposed_low_luminance" in quality_flags or "overexposed_high_luminance" in quality_flags:
            suff -= 0.10
            uncertainty_reasons.append("Extreme exposure reduces feature fidelity for visual forensics.")

        if detection.entropy_normalized is not None and detection.entropy_normalized > 0.85:
            suff -= 0.15
            uncertainty_reasons.append(
                f"High predictive entropy ({detection.entropy_normalized:.2f}) indicates model uncertainty between classes."
            )

        # Check face vs full-frame discrepancy (for images)
        if detection.full_frame_score is not None and detection.used_face_crop:
            gap = abs(score - detection.full_frame_score)
            if gap >= 0.45:
                contradictions.append(
                    f"Substantial divergence between face-crop score ({score*100:.1f}%) and full-frame score ({detection.full_frame_score*100:.1f}%)."
                )
            else:
                checks_passed.append(
                    f"Face-crop and full-frame scores are broadly aligned (delta={gap*100:.1f}pp)."
                )

        # Check model vs metadata/forensic consistency
        has_sw_flag = bool(forensic.metadata_findings.get("software_or_ai_flags"))
        has_cam_exif = bool(forensic.metadata_findings.get("camera_make_model_present"))
        if score >= high_t and has_cam_exif and forensic.anomaly_level == "low":
            contradictions.append(
                "Model flagged potential manipulation, yet original camera Make/Model EXIF is present and compression/noise indicators remain low."
            )
        elif score <= low_t and has_sw_flag:
            contradictions.append(
                "Model reported no manipulation, yet file metadata contains editing/generative software references."
            )
        elif score >= high_t and (has_sw_flag or forensic.anomaly_level in ("moderate", "elevated")):
            checks_passed.append(
                "Corroborating forensic/metadata indicators align with elevated model manipulation score."
            )
        elif score <= low_t and forensic.anomaly_level == "low":
            checks_passed.append(
                "Low forensic anomaly level is consistent with the model's unmanipulated assessment."
            )

        # Video temporal dispersion check
        if frames_analysed > 1:
            if frame_score_std is not None and frame_score_std > 0.25:
                contradictions.append(
                    f"High frame-to-frame score variance (std={frame_score_std:.2f}); clip may contain a mix of genuine and manipulated segments."
                )
            else:
                checks_passed.append(
                    f"Frame-level scores show consistent temporal behavior across {frames_analysed} sampled frames."
                )

        suff = max(0.0, min(1.0, round(suff, 2)))
        if suff >= 0.75:
            suff_label = "sufficient"
        elif suff >= 0.50:
            suff_label = "limited"
        else:
            suff_label = "insufficient"

        # Determine final category conservatively
        overrode = False
        if low_t < score < high_t:
            category = CATEGORY_INCONCLUSIVE
            uncertainty_reasons.append(
                f"Manipulation score ({score*100:.1f}%) falls inside the uncertainty band ({low_t*100:.0f}%–{high_t*100:.0f}%)."
            )
        elif score >= high_t:
            # Guard against extreme low-evidence overconfidence
            if suff < 0.45:
                category = CATEGORY_INCONCLUSIVE
                overrode = True
                uncertainty_reasons.append(
                    "Downgraded from 'Potentially manipulated' to 'Inconclusive' due to insufficient visual evidence quality."
                )
            else:
                category = CATEGORY_POTENTIALLY_MANIPULATED
        else:
            # Score <= low_t: if explicit generative AI metadata exists, flag as Inconclusive for human review
            if has_sw_flag:
                category = CATEGORY_INCONCLUSIVE
                overrode = True
                uncertainty_reasons.append(
                    "Elevated from 'No manipulation detected' to 'Inconclusive' because file metadata references editing or generative software."
                )
            elif suff < 0.45:
                category = CATEGORY_INCONCLUSIVE
                overrode = True
                uncertainty_reasons.append(
                    "Downgraded to 'Inconclusive' due to insufficient image/face evidence."
                )
            else:
                category = CATEGORY_NO_MANIPULATION

        duration = (time.perf_counter() - t0) * 1000.0
        completed = datetime.now(timezone.utc)

        out = VerificationOutput(
            assessment_category=category,
            evidence_sufficiency=suff_label,
            evidence_sufficiency_score=suff,
            checks_passed=checks_passed,
            contradictions=contradictions,
            uncertainty_reasons=uncertainty_reasons,
            overrode_model_label=overrode,
        )
        summary = (
            f"Final verified category: '{category}'. Evidence sufficiency: {suff_label} ({suff:.2f}). "
            f"{len(checks_passed)} check(s) passed, {len(contradictions)} contradiction(s), "
            f"{len(uncertainty_reasons)} uncertainty note(s)."
        )
        payload = {
            "assessment_category": category,
            "evidence_sufficiency": suff_label,
            "evidence_sufficiency_score": suff,
            "checks_passed": checks_passed,
            "contradictions": contradictions,
            "uncertainty_reasons": uncertainty_reasons,
            "overrode_model_label": overrode,
        }
        status = "warning" if (contradictions or overrode or category == CATEGORY_INCONCLUSIVE) else "completed"
        env = MessageEnvelope(
            sender=self.NAME,
            recipient="REPORT AGENT",
            message_type="VERIFICATION_COMPLETE",
            payload=payload,
            confidence=suff,
            flags=(["contradiction_detected"] if contradictions else []) + (["label_overridden"] if overrode else []),
        )
        return out, AgentStepRecord(
            agent_name=self.NAME,
            agent_role=self.ROLE,
            step_order=4,
            status=status,
            duration_ms=round(duration, 2),
            summary_text=summary,
            input_summary={
                "model_score": score,
                "forensic_anomaly_level": forensic.anomaly_level,
                "faces_detected": faces_detected,
                "frames_analysed": frames_analysed,
            },
            output_summary=payload,
            envelope=env,
            started_at=started,
            completed_at=completed,
        )
