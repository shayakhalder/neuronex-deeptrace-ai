from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .serializers import serialize_analysis_detail, serialize_analysis_summary
from ..agents.orchestrator import orchestrator
from ..config import ARTIFACTS_DIR, settings
from ..database import MediaAnalysis, get_db
from ..security import safe_artifact_path, safe_delete, save_and_validate_upload
from ..services.model_manager import model_manager

router = APIRouter(prefix="/api", tags=["Analysis"])


@router.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "model": model_manager.status(),
        "privacy": {
            "persist_raw_uploads_default": False,
            "external_media_transmission": False,
            "audio_analysis_supported": False,
        },
        "limits": {
            "max_image_size_mb": settings.MAX_IMAGE_SIZE_MB,
            "max_video_size_mb": settings.MAX_VIDEO_SIZE_MB,
            "max_video_duration_sec": settings.MAX_VIDEO_DURATION_SEC,
            "max_video_frames_analysed": settings.MAX_VIDEO_FRAMES_ANALYSED,
        },
    }


@router.post("/analyze/image")
async def analyze_image_endpoint(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    temp_path = None
    try:
        temp_path, display_name, mime, size_bytes, sha256 = await save_and_validate_upload(file, "image")
        analysis = orchestrator.analyse_image(
            db=db,
            image_path=temp_path,
            original_filename=display_name,
            mime_type=mime,
            file_size_bytes=size_bytes,
            file_hash_sha256=sha256,
            is_demo=False,
            save_raw=False,
        )
        return serialize_analysis_detail(analysis)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Image analysis failed: {exc}")
    finally:
        # Privacy guarantee: always delete raw temporary upload after analysis
        safe_delete(temp_path)


@router.post("/analyze/video")
async def analyze_video_endpoint(
    file: UploadFile = File(...),
    frame_interval: Optional[int] = Form(default=None),
    max_frames: Optional[int] = Form(default=None),
    db: Session = Depends(get_db),
):
    temp_path = None
    try:
        if frame_interval is not None and (frame_interval < 1 or frame_interval > 120):
            raise HTTPException(status_code=400, detail="frame_interval must be between 1 and 120.")
        if max_frames is not None and (max_frames < 2 or max_frames > settings.MAX_VIDEO_FRAMES_ANALYSED):
            raise HTTPException(
                status_code=400,
                detail=f"max_frames must be between 2 and {settings.MAX_VIDEO_FRAMES_ANALYSED}.",
            )
        temp_path, display_name, mime, size_bytes, sha256 = await save_and_validate_upload(file, "video")
        analysis = orchestrator.analyse_video(
            db=db,
            video_path=temp_path,
            original_filename=display_name,
            mime_type=mime,
            file_size_bytes=size_bytes,
            file_hash_sha256=sha256,
            frame_interval=frame_interval,
            max_frames=max_frames,
            is_demo=False,
        )
        return serialize_analysis_detail(analysis)
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Video analysis failed: {exc}")
    finally:
        safe_delete(temp_path)


@router.get("/analyses")
def list_analyses(
    media_type: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    q = db.query(MediaAnalysis).order_by(MediaAnalysis.created_at.desc())
    if media_type in ("image", "video"):
        q = q.filter(MediaAnalysis.media_type == media_type)
    items = q.limit(limit).all()
    return [serialize_analysis_summary(a) for a in items]


@router.get("/analyses/{analysis_id}")
def get_analysis_detail(analysis_id: str, db: Session = Depends(get_db)):
    item = db.query(MediaAnalysis).filter(MediaAnalysis.id == analysis_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    return serialize_analysis_detail(item)


@router.delete("/analyses/{analysis_id}")
def delete_analysis(analysis_id: str, db: Session = Depends(get_db)):
    import shutil
    item = db.query(MediaAnalysis).filter(MediaAnalysis.id == analysis_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    art_dir = (ARTIFACTS_DIR / analysis_id).resolve()
    if ARTIFACTS_DIR.resolve() in art_dir.parents and art_dir.exists():
        shutil.rmtree(art_dir, ignore_errors=True)
    db.delete(item)
    db.commit()
    return {"deleted": True, "analysis_id": analysis_id}


@router.get("/artifacts/{analysis_id}/{filename}")
def serve_artifact(analysis_id: str, filename: str):
    path = safe_artifact_path(analysis_id, filename)
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Artifact not found.")
    return FileResponse(path)
