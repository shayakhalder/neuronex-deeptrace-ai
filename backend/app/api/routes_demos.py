from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .serializers import serialize_analysis_detail
from ..agents.orchestrator import orchestrator
from ..database import get_db
from ..security import compute_sha256
from ..services.demo_service import get_demo_entry, list_demos, load_demo_manifest

router = APIRouter(prefix="/api/demos", tags=["AGENTIX Demos"])


@router.get("")
def get_demos():
    manifest = load_demo_manifest()
    return {
        "dataset_source": manifest.get("dataset_source"),
        "split": manifest.get("split"),
        "note": manifest.get("note"),
        "demos": list_demos(),
    }


@router.get("/{demo_id}/media")
def serve_demo_media(demo_id: str):
    entry = get_demo_entry(demo_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Demo media not found.")
    media_type = "video/mp4" if entry["media_type"] == "video" else "image/jpeg"
    return FileResponse(entry["path"], media_type=media_type)


@router.post("/{demo_id}/run")
def run_demo_analysis(demo_id: str, db: Session = Depends(get_db)):
    """Execute the REAL 5-agent inference pipeline on the selected labelled demo sample."""
    entry = get_demo_entry(demo_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Demo sample not found.")
    path = entry["path"]
    sha = compute_sha256(path)
    size_bytes = path.stat().st_size

    if entry["media_type"] == "image":
        analysis = orchestrator.analyse_image(
            db=db,
            image_path=path,
            original_filename=f"[DEMO] {entry['filename']}",
            mime_type="image/jpeg",
            file_size_bytes=size_bytes,
            file_hash_sha256=sha,
            is_demo=True,
            demo_id=demo_id,
            save_raw=False,
        )
    else:
        analysis = orchestrator.analyse_video(
            db=db,
            video_path=path,
            original_filename=f"[DEMO] {entry['filename']}",
            mime_type="video/mp4",
            file_size_bytes=size_bytes,
            file_hash_sha256=sha,
            frame_interval=6,
            max_frames=10,
            is_demo=True,
            demo_id=demo_id,
        )
    return serialize_analysis_detail(analysis)
