from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional, Tuple

import cv2
import numpy as np

from ..config import settings


@dataclass
class ExtractedVideoFrame:
    frame_index: int
    timestamp_sec: float
    rgb: np.ndarray


@dataclass
class VideoMetadata:
    width: int
    height: int
    fps: float
    total_frames: int
    duration_sec: float
    has_audio_track: bool
    frame_interval_used: int
    frames: List[ExtractedVideoFrame] = field(default_factory=list)


def _probe_audio_track(video_path: Path) -> bool:
    """Detect whether an audio stream exists (for transparency: audio is NOT analysed)."""
    try:
        import av
        with av.open(str(video_path)) as container:
            return len(container.streams.audio) > 0
    except Exception:
        return False


def extract_video_frames(
    video_path: Path,
    frame_interval: Optional[int] = None,
    max_frames: Optional[int] = None,
) -> VideoMetadata:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError("Could not open video file with OpenCV.")

    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        if fps <= 0 or fps > 240:
            fps = 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)

        if width <= 0 or height <= 0:
            raise ValueError("Video has invalid frame dimensions.")

        duration_sec = (total_frames / fps) if total_frames > 0 else 0.0
        if duration_sec > settings.MAX_VIDEO_DURATION_SEC:
            raise ValueError(
                f"Video duration ({duration_sec:.1f}s) exceeds maximum allowed limit of "
                f"{settings.MAX_VIDEO_DURATION_SEC}s."
            )

        cap_max_frames = min(
            max_frames or settings.MAX_VIDEO_FRAMES_ANALYSED,
            settings.MAX_VIDEO_FRAMES_ANALYSED,
        )
        interval = max(1, int(frame_interval or settings.DEFAULT_VIDEO_FRAME_INTERVAL))

        # Auto-adjust interval so long videos stay evenly sampled within safety cap
        if total_frames > 0 and (total_frames // interval) > cap_max_frames:
            interval = max(interval, int(np.ceil(total_frames / cap_max_frames)))

        extracted: List[ExtractedVideoFrame] = []
        idx = 0
        while True:
            ret, frame_bgr = cap.read()
            if not ret:
                break
            if idx % interval == 0:
                rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                extracted.append(
                    ExtractedVideoFrame(
                        frame_index=idx,
                        timestamp_sec=round(idx / fps, 3),
                        rgb=rgb,
                    )
                )
                if len(extracted) >= cap_max_frames:
                    break
            idx += 1

        actual_total = max(total_frames, idx)
        if duration_sec == 0.0 and actual_total > 0:
            duration_sec = actual_total / fps

        if not extracted:
            raise ValueError("No readable frames could be extracted from the video.")

        return VideoMetadata(
            width=width,
            height=height,
            fps=round(fps, 2),
            total_frames=actual_total,
            duration_sec=round(duration_sec, 2),
            has_audio_track=_probe_audio_track(video_path),
            frame_interval_used=interval,
            frames=extracted,
        )
    finally:
        cap.release()
