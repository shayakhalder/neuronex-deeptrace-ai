from collections import Counter
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .serializers import serialize_agent_log, serialize_analysis_summary
from ..config import (
    CATEGORY_INCONCLUSIVE,
    CATEGORY_NO_MANIPULATION,
    CATEGORY_POTENTIALLY_MANIPULATED,
    CATEGORY_UNAVAILABLE,
)
from ..database import AgentExecutionLog, DetectionResult, MediaAnalysis, get_db
from ..services.evaluation_service import get_evaluation_payload
from ..services.model_manager import model_manager

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/stats")
def get_dashboard_stats(db: Session = Depends(get_db)):
    analyses = db.query(MediaAnalysis).order_by(MediaAnalysis.created_at.desc()).all()
    total = len(analyses)
    images = sum(1 for a in analyses if a.media_type == "image")
    videos = sum(1 for a in analyses if a.media_type == "video")

    cat_counts = Counter()
    scores_by_date = {}
    media_type_counts = [
        {"name": "Images", "value": images},
        {"name": "Videos", "value": videos},
    ]

    avg_duration_ms = 0.0
    if analyses:
        avg_duration_ms = round(sum(a.analysis_duration_ms for a in analyses) / total, 1)

    for a in analyses:
        res = a.result
        cat = res.assessment_category if res else CATEGORY_UNAVAILABLE
        cat_counts[cat] += 1
        day = a.created_at.strftime("%Y-%m-%d") if a.created_at else "unknown"
        if day not in scores_by_date:
            scores_by_date[day] = {"date": day, "total": 0, "manipulated": 0, "clean": 0, "inconclusive": 0}
        scores_by_date[day]["total"] += 1
        if cat == CATEGORY_POTENTIALLY_MANIPULATED:
            scores_by_date[day]["manipulated"] += 1
        elif cat == CATEGORY_NO_MANIPULATION:
            scores_by_date[day]["clean"] += 1
        else:
            scores_by_date[day]["inconclusive"] += 1

    category_distribution = [
        {"name": "No Manipulation", "fullName": CATEGORY_NO_MANIPULATION, "value": cat_counts.get(CATEGORY_NO_MANIPULATION, 0), "color": "#10B981"},
        {"name": "Potentially Manipulated", "fullName": CATEGORY_POTENTIALLY_MANIPULATED, "value": cat_counts.get(CATEGORY_POTENTIALLY_MANIPULATED, 0), "color": "#EF4444"},
        {"name": "Inconclusive", "fullName": CATEGORY_INCONCLUSIVE, "value": cat_counts.get(CATEGORY_INCONCLUSIVE, 0), "color": "#F59E0B"},
        {"name": "Unavailable", "fullName": CATEGORY_UNAVAILABLE, "value": cat_counts.get(CATEGORY_UNAVAILABLE, 0), "color": "#64748B"},
    ]

    recent_logs = (
        db.query(AgentExecutionLog)
        .order_by(AgentExecutionLog.id.desc())
        .limit(15)
        .all()
    )

    m_status = model_manager.status()
    eval_info = get_evaluation_payload(m_status["model_id"])

    return {
        "totals": {
            "total_media_analysed": total,
            "images_analysed": images,
            "videos_analysed": videos,
            "potentially_manipulated": cat_counts.get(CATEGORY_POTENTIALLY_MANIPULATED, 0),
            "no_manipulation_detected": cat_counts.get(CATEGORY_NO_MANIPULATION, 0),
            "inconclusive_analyses": cat_counts.get(CATEGORY_INCONCLUSIVE, 0),
            "analysis_unavailable": cat_counts.get(CATEGORY_UNAVAILABLE, 0),
            "avg_duration_ms": avg_duration_ms,
        },
        "category_distribution": category_distribution,
        "media_type_distribution": media_type_counts,
        "timeline_activity": sorted(scores_by_date.values(), key=lambda x: x["date"]),
        "recent_investigations": [serialize_analysis_summary(a) for a in analyses[:8]],
        "recent_agent_activity": [serialize_agent_log(lg) for lg in recent_logs],
        "model_status": m_status,
        "model_evaluation_summary": {
            "has_local_eval": eval_info["local_evaluation"] is not None,
            "local_metrics": (eval_info["local_evaluation"] or {}).get("metrics"),
            "published_metrics": (eval_info["published_model_card"] or {}).get("published_metrics"),
        },
    }
