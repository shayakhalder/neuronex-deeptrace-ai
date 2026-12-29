from fastapi import APIRouter

from ..services.evaluation_service import get_evaluation_payload
from ..services.model_manager import model_manager

router = APIRouter(prefix="/api/evaluation", tags=["Model Evaluation"])


@router.get("")
def get_evaluation():
    status = model_manager.status()
    return get_evaluation_payload(status["model_id"])
