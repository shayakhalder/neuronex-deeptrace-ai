from collections import defaultdict
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from .serializers import serialize_agent_log
from ..database import AgentExecutionLog, get_db

router = APIRouter(prefix="/api/agents", tags=["Agents"])

AGENT_DEFINITIONS = [
    {
        "step_order": 1,
        "agent_name": "VISION AGENT",
        "agent_role": "Computer Vision & Face Extraction",
        "description": "Validates pixel inputs, extracts sampled MP4 video frames via OpenCV, runs YuNet DNN face localization with 5-point landmarks, computes blur/luminance quality metrics, and prepares padded crops.",
        "outputs": ["Face bounding boxes & landmarks", "Padded ViT face crops", "Sampled video frames", "Sharpness & luminance flags"],
    },
    {
        "step_order": 2,
        "agent_name": "FORENSIC ANALYSIS AGENT",
        "agent_role": "Metadata, Compression & Spectral Forensics",
        "description": "Inspects EXIF/PNG metadata tags, executes JPEG Error Level Analysis (ELA), computes 2D FFT radial frequency spectra, and checks 8x8 Laplacian noise residual consistency.",
        "outputs": ["EXIF & software tag inspection", "ELA compression variance heatmap", "2D FFT spectral energy ratio", "Noise consistency metrics"],
    },
    {
        "step_order": 3,
        "agent_name": "DEEPFAKE DETECTION AGENT",
        "agent_role": "Deep Learning Classification & Grad-CAM",
        "description": "Executes the modular Hugging Face Vision Transformer (ViT) classifier on face crops and full frames, computes softmax probabilities and predictive entropy, and produces Grad-CAM attention overlays.",
        "outputs": ["Raw class logits & softmax scores", "Normalized predictive entropy", "ViT Grad-CAM / attention overlay", "Documented model limitations"],
    },
    {
        "step_order": 4,
        "agent_name": "VERIFICATION AGENT",
        "agent_role": "Consistency Check & Evidence Audit",
        "description": "Cross-checks upstream vision quality, forensic indicators, and model scores to surface contradictory evidence, evaluate evidence sufficiency, and prevent unsupported conclusions.",
        "outputs": ["Evidence sufficiency score", "Detected contradictions", "Uncertainty notes", "Final conservative category"],
    },
    {
        "step_order": 5,
        "agent_name": "REPORT AGENT",
        "agent_role": "Report Synthesis & Risk Communication",
        "description": "Combines verified structured messages from all 4 upstream agents into an interpretable executive summary, probabilistic disclaimer, limitations list, and ReportLab PDF data bundle.",
        "outputs": ["Executive authenticity summary", "Actionable recommendations", "Limitations & disclaimers", "PDF report payload"],
    },
]


@router.get("/overview")
def get_agents_overview(db: Session = Depends(get_db)):
    logs = db.query(AgentExecutionLog).order_by(AgentExecutionLog.id.desc()).all()
    by_agent = defaultdict(list)
    for lg in logs:
        by_agent[lg.agent_name].append(lg)

    agents = []
    for meta in AGENT_DEFINITIONS:
        name = meta["agent_name"]
        agent_logs = by_agent.get(name, [])
        runs = len(agent_logs)
        completed = sum(1 for l in agent_logs if l.status == "completed")
        warnings = sum(1 for l in agent_logs if l.status == "warning")
        failed = sum(1 for l in agent_logs if l.status == "failed")
        avg_ms = round(sum(l.duration_ms for l in agent_logs) / runs, 1) if runs else 0.0
        latest = serialize_agent_log(agent_logs[0]) if agent_logs else None
        agents.append({
            **meta,
            "stats": {
                "total_runs": runs,
                "completed": completed,
                "warnings": warnings,
                "failed": failed,
                "avg_duration_ms": avg_ms,
            },
            "last_execution": latest,
        })
    return {"agents": agents, "total_logged_events": len(logs)}


@router.get("/logs")
def get_agent_logs(
    analysis_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    q = db.query(AgentExecutionLog).order_by(AgentExecutionLog.id.desc())
    if analysis_id:
        q = q.filter(AgentExecutionLog.analysis_id == analysis_id)
    rows = q.limit(limit).all()
    return [serialize_agent_log(r) for r in rows]
