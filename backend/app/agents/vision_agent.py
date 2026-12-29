from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image

from .bus import AgentStepRecord, MessageEnvelope
from ..config import DATA_DIR, settings

YUNET_MODEL_PATH = DATA_DIR / "models" / "face_detection_yunet_2023mar.onnx"


@dataclass
class DetectedFace:
    bbox: Tuple[int, int, int, int]        # tight (x1, y1, x2, y2)
    padded_bbox: Tuple[int, int, int, int] # padded for ViT input
    crop_pil: Image.Image
    width: int
    height: int
    confidence: float
    landmarks: List[List[int]]
    blur_score: float
    brightness: float
    detector: str


@dataclass
class VisionOutput:
    rgb: np.ndarray
    width: int
    height: int
    faces: List[DetectedFace] = field(default_factory=list)
    annotated_rgb: np.ndarray | None = None
    image_blur_score: float = 0.0
    image_brightness: float = 0.0
    quality_flags: List[str] = field(default_factory=list)


class VisionAgent:
    """
    AGENT 1: VISION AGENT
    Detects faces using OpenCV's YuNet DNN FaceDetectorYN (5-point facial landmarks + confidence),
    measures visual quality (blur via Laplacian variance, luminance),
    and extracts padded face crops for downstream ViT classification.
    """

    NAME = "VISION AGENT"
    ROLE = "Computer Vision & Face Extraction"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._yunet = None
        self._detector_name = "unavailable"
        if YUNET_MODEL_PATH.exists() and hasattr(cv2, "FaceDetectorYN"):
            try:
                self._yunet = cv2.FaceDetectorYN.create(
                    str(YUNET_MODEL_PATH),
                    "",
                    (320, 320),
                    score_threshold=float(settings.MIN_FACE_CONFIDENCE),
                    nms_threshold=0.3,
                    top_k=20,
                )
                self._detector_name = "yunet_dnn_2023mar"
            except Exception:
                self._yunet = None
        elif hasattr(cv2, "CascadeClassifier"):
            self._haar = cv2.CascadeClassifier(
                cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            )
            self._detector_name = "haar_frontal"

    @staticmethod
    def compute_blur_score(gray: np.ndarray) -> float:
        return round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2)

    def _run_detector(self, rgb: np.ndarray) -> List[Tuple[int, int, int, int, float, List[List[int]], str]]:
        h, w = rgb.shape[:2]
        scale = 1.0
        max_dim = 960
        if max(h, w) > max_dim:
            scale = max_dim / max(h, w)
            small_rgb = cv2.resize(rgb, (int(w * scale), int(h * scale)))
        else:
            small_rgb = rgb

        sh, sw = small_rgb.shape[:2]
        results: List[Tuple[int, int, int, int, float, List[List[int]], str]] = []

        if self._yunet is not None:
            bgr = cv2.cvtColor(small_rgb, cv2.COLOR_RGB2BGR)
            with self._lock:
                self._yunet.setInputSize((sw, sh))
                _, faces = self._yunet.detect(bgr)
            if faces is not None:
                for det in faces:
                    x, y, fw, fh = det[:4]
                    conf = float(det[14]) if len(det) > 14 else 0.75
                    landmarks = []
                    for li in range(4, 14, 2):
                        lx = int(det[li] / scale)
                        ly = int(det[li + 1] / scale)
                        landmarks.append([lx, ly])
                    results.append((
                        int(x / scale),
                        int(y / scale),
                        int(fw / scale),
                        int(fh / scale),
                        round(conf, 4),
                        landmarks,
                        self._detector_name,
                    ))
        elif hasattr(self, "_haar"):
            gray = cv2.cvtColor(small_rgb, cv2.COLOR_RGB2GRAY)
            eq = cv2.equalizeHist(gray)
            dets = self._haar.detectMultiScale(eq, 1.1, 5, minSize=(32, 32))
            for (x, y, fw, fh) in (dets if len(dets) else []):
                results.append((
                    int(x / scale), int(y / scale), int(fw / scale), int(fh / scale),
                    0.75, [], "haar_frontal",
                ))
        return results

    def detect_faces(self, rgb: np.ndarray, draw_annotations: bool = True) -> VisionOutput:
        h, w = rgb.shape[:2]
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        img_blur = self.compute_blur_score(gray)
        img_bright = round(float(gray.mean()), 2)

        raw_dets = self._run_detector(rgb)
        # Sort by confidence * area proxy, keep top 6
        raw_dets.sort(key=lambda d: d[4] * max(d[2] * d[3], 1), reverse=True)

        faces: List[DetectedFace] = []
        annotated = rgb.copy() if draw_annotations else None
        pad_ratio = 0.25

        for (x, y, fw, fh, conf, landmarks, det_name) in raw_dets[:6]:
            x1, y1 = max(0, x), max(0, y)
            x2, y2 = min(w, x + fw), min(h, y + fh)
            if x2 - x1 < 20 or y2 - y1 < 20:
                continue
            px = int((x2 - x1) * pad_ratio)
            py = int((y2 - y1) * pad_ratio)
            px1, py1 = max(0, x1 - px), max(0, y1 - py)
            px2, py2 = min(w, x2 + px), min(h, y2 + py)

            crop_np = rgb[py1:py2, px1:px2]
            if crop_np.size == 0:
                continue
            crop_gray = gray[y1:y2, x1:x2]
            f_blur = self.compute_blur_score(crop_gray)
            f_bright = round(float(crop_gray.mean()), 2)

            faces.append(
                DetectedFace(
                    bbox=(x1, y1, x2, y2),
                    padded_bbox=(px1, py1, px2, py2),
                    crop_pil=Image.fromarray(crop_np),
                    width=x2 - x1,
                    height=y2 - y1,
                    confidence=conf,
                    landmarks=landmarks,
                    blur_score=f_blur,
                    brightness=f_bright,
                    detector=det_name,
                )
            )
            if annotated is not None:
                thickness = max(2, min(w, h) // 220)
                cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 229, 255), thickness)
                # Futuristic corner brackets
                c_len = max(10, min(x2 - x1, y2 - y1) // 5)
                for (cx, cy, dx, dy) in [
                    (x1, y1, c_len, c_len),
                    (x2, y1, -c_len, c_len),
                    (x1, y2, c_len, -c_len),
                    (x2, y2, -c_len, -c_len),
                ]:
                    cv2.line(annotated, (cx, cy), (cx + dx, cy), (124, 92, 255), thickness + 1)
                    cv2.line(annotated, (cx, cy), (cx, cy + dy), (124, 92, 255), thickness + 1)
                # 5 facial landmarks from YuNet
                for lx, ly in landmarks:
                    if 0 <= lx < w and 0 <= ly < h:
                        cv2.circle(annotated, (lx, ly), max(2, thickness), (56, 189, 248), -1)
                label_txt = f"FACE {len(faces)}  {conf*100:.0f}%"
                cv2.putText(
                    annotated,
                    label_txt,
                    (x1, max(18, y1 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    max(0.45, min(w, h) / 1100.0),
                    (0, 229, 255),
                    max(1, thickness - 1),
                    cv2.LINE_AA,
                )

        flags: List[str] = []
        if not faces:
            flags.append("no_face_detected_fallback_full_frame")
        if img_blur < 35.0:
            flags.append("low_sharpness_blur_detected")
        if img_bright < 35.0:
            flags.append("underexposed_low_luminance")
        elif img_bright > 225.0:
            flags.append("overexposed_high_luminance")
        if min(w, h) < 160:
            flags.append("low_source_resolution")

        return VisionOutput(
            rgb=rgb,
            width=w,
            height=h,
            faces=faces,
            annotated_rgb=annotated,
            image_blur_score=img_blur,
            image_brightness=img_bright,
            quality_flags=flags,
        )

    def run_for_image(self, image_pil: Image.Image) -> Tuple[VisionOutput, AgentStepRecord]:
        started = datetime.now(timezone.utc)
        t0 = time.perf_counter()
        rgb = np.array(image_pil.convert("RGB"))
        out = self.detect_faces(rgb, draw_annotations=True)
        duration = (time.perf_counter() - t0) * 1000.0
        completed = datetime.now(timezone.utc)

        status = "completed" if out.faces else "warning"
        summary = (
            f"Processed {out.width}x{out.height}px image; detected {len(out.faces)} face region(s) "
            f"via OpenCV {self._detector_name}. Sharpness (Laplacian var): {out.image_blur_score}."
        )
        if not out.faces:
            summary += " No face bounding boxes matched — downstream detector will evaluate the full frame."

        payload = {
            "width": out.width,
            "height": out.height,
            "detector": self._detector_name,
            "faces_detected": len(out.faces),
            "face_boxes": [
                {
                    "bbox": list(f.bbox),
                    "padded_bbox": list(f.padded_bbox),
                    "resolution": f"{f.width}x{f.height}",
                    "confidence": f.confidence,
                    "landmarks_count": len(f.landmarks),
                    "blur_score": f.blur_score,
                    "detector": f.detector,
                }
                for f in out.faces
            ],
            "image_blur_score": out.image_blur_score,
            "image_brightness": out.image_brightness,
            "quality_flags": out.quality_flags,
        }
        envelope = MessageEnvelope(
            sender=self.NAME,
            recipient="FORENSIC & DETECTION AGENTS",
            message_type="VISION_PREPROCESSING_COMPLETE",
            payload=payload,
            flags=out.quality_flags,
        )
        record = AgentStepRecord(
            agent_name=self.NAME,
            agent_role=self.ROLE,
            step_order=1,
            status=status,
            duration_ms=round(duration, 2),
            summary_text=summary,
            input_summary={"media_type": "image", "dimensions": f"{out.width}x{out.height}"},
            output_summary=payload,
            envelope=envelope,
            started_at=started,
            completed_at=completed,
        )
        return out, record
