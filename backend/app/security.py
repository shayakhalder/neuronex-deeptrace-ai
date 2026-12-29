import hashlib
import os
import re
import uuid
from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, UploadFile
from PIL import Image

from .config import ARTIFACTS_DIR, TEMP_DIR, settings

# Safety cap to prevent decompression bomb attacks
Image.MAX_IMAGE_PIXELS = settings.MAX_IMAGE_DIMENSION * settings.MAX_IMAGE_DIMENSION

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png"}
ALLOWED_VIDEO_EXTS = {".mp4"}
ALLOWED_EXTS = ALLOWED_IMAGE_EXTS | ALLOWED_VIDEO_EXTS

SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def sanitize_display_filename(filename: str | None) -> str:
    base = Path(filename or "upload").name
    cleaned = SAFE_NAME_RE.sub("_", base).strip("._")
    return (cleaned[:120] if cleaned else "upload")


def detect_magic_format(header: bytes) -> str | None:
    """Inspect leading bytes to verify actual file format (never trust extension alone)."""
    if len(header) >= 3 and header[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if len(header) >= 8 and header[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    # ISO BMFF MP4 container: 4-byte size + 'ftyp' at bytes 4..8
    if len(header) >= 12 and header[4:8] == b"ftyp":
        return "mp4"
    return None


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


async def save_and_validate_upload(
    upload: UploadFile,
    expected_kind: str,  # 'image' | 'video'
) -> Tuple[Path, str, str, int, str]:
    """
    Validate extension, size, and magic bytes, then save to an isolated temp path.
    Returns: (temp_path, safe_display_name, detected_mime, file_size_bytes, sha256)
    """
    display_name = sanitize_display_filename(upload.filename)
    ext = Path(display_name).suffix.lower()

    if expected_kind == "image":
        if ext not in ALLOWED_IMAGE_EXTS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported image format '{ext}'. Allowed formats: JPG, JPEG, PNG.",
            )
        max_bytes = settings.max_image_bytes
    elif expected_kind == "video":
        if ext not in ALLOWED_VIDEO_EXTS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported video format '{ext}'. Allowed format: MP4.",
            )
        max_bytes = settings.max_video_bytes
    else:
        raise HTTPException(status_code=400, detail="Invalid media type specified.")

    temp_name = f"{uuid.uuid4().hex}{ext}"
    temp_path = (TEMP_DIR / temp_name).resolve()
    if TEMP_DIR.resolve() not in temp_path.parents:
        raise HTTPException(status_code=400, detail="Invalid storage path.")

    total_written = 0
    sha256 = hashlib.sha256()
    header = bytearray()

    try:
        with open(temp_path, "wb") as out:
            while True:
                chunk = await upload.read(65536)
                if not chunk:
                    break
                if len(header) < 32:
                    header.extend(chunk[: 32 - len(header)])
                total_written += len(chunk)
                if total_written > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                    )
                sha256.update(chunk)
                out.write(chunk)

        if total_written == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

        magic = detect_magic_format(bytes(header))
        if expected_kind == "image" and magic not in ("jpeg", "png"):
            raise HTTPException(
                status_code=400,
                detail="File content signature does not match a valid JPEG or PNG image.",
            )
        if expected_kind == "video" and magic != "mp4":
            raise HTTPException(
                status_code=400,
                detail="File content signature does not match a valid MP4 video container.",
            )

        # Deep structural validation for images
        if expected_kind == "image":
            try:
                with Image.open(temp_path) as img:
                    img.verify()
                with Image.open(temp_path) as img:
                    w, h = img.size
                    if w > settings.MAX_IMAGE_DIMENSION or h > settings.MAX_IMAGE_DIMENSION:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Image dimensions ({w}x{h}) exceed safety limit of {settings.MAX_IMAGE_DIMENSION}px.",
                        )
                    if w < 16 or h < 16:
                        raise HTTPException(
                            status_code=400,
                            detail="Image resolution is too small for analysis (minimum 16x16 pixels).",
                        )
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(status_code=400, detail="Image file is corrupted or unreadable.")

        mime_map = {"jpeg": "image/jpeg", "png": "image/png", "mp4": "video/mp4"}
        return temp_path, display_name, mime_map[magic], total_written, sha256.hexdigest()

    except Exception:
        safe_delete(temp_path)
        raise


def safe_delete(path: Path | None) -> None:
    if path is None:
        return
    try:
        if path.exists() and path.is_file():
            os.remove(path)
    except OSError:
        pass


def safe_artifact_path(analysis_id: str, filename: str) -> Path:
    """Resolve an artifact file path strictly inside ARTIFACTS_DIR/<analysis_id>/."""
    if not re.fullmatch(r"[a-zA-Z0-9_-]{8,64}", analysis_id):
        raise HTTPException(status_code=400, detail="Invalid analysis ID.")
    if not re.fullmatch(r"[a-zA-Z0-9._-]{1,128}", filename) or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid artifact filename.")
    target_dir = (ARTIFACTS_DIR / analysis_id).resolve()
    target = (target_dir / filename).resolve()
    if target_dir not in target.parents or ARTIFACTS_DIR.resolve() not in target.parents:
        raise HTTPException(status_code=403, detail="Access denied.")
    return target
