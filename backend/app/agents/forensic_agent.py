from dataclasses import dataclass, field
from datetime import datetime, timezone
import io
import time
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import ExifTags, Image

from .bus import AgentStepRecord, MessageEnvelope


AI_SOFTWARE_KEYWORDS = (
    "midjourney", "stable diffusion", "dall-e", "dalle", "firefly", "comfyui",
    "automatic1111", "runway", "sora", "kling", "pika", "flux", "imagen",
    "leonardo", "novelai", "photoshop", "gimp", "faceswap", "deepfacelab",
    "roop", "refacer", "lightroom", "canva", "ai generated",
)


@dataclass
class ForensicOutput:
    metadata_findings: Dict[str, Any]
    forensic_metrics: Dict[str, Any]
    ela_rgb: np.ndarray
    fft_rgb: np.ndarray
    indicators: List[str] = field(default_factory=list)
    anomaly_level: str = "low"  # low | moderate | elevated


class ForensicAnalysisAgent:
    """
    AGENT 2: FORENSIC ANALYSIS AGENT
    Inspects genuine EXIF/image metadata, JPEG Error Level Analysis (ELA),
    2D FFT radial frequency spectrum, and spatial noise consistency.
    All findings are corroborating signal indicators — never standalone proof.
    """

    NAME = "FORENSIC ANALYSIS AGENT"
    ROLE = "Metadata, Compression & Spectral Forensics"

    def extract_metadata(self, image_path_or_pil: Image.Image) -> Dict[str, Any]:
        info = image_path_or_pil.info or {}
        exif_dict: Dict[str, str] = {}
        software_flags: List[str] = []

        try:
            raw_exif = image_path_or_pil.getexif()
            if raw_exif:
                for tag_id, value in raw_exif.items():
                    tag_name = ExifTags.TAGS.get(tag_id, str(tag_id))
                    val_str = str(value).strip()
                    if len(val_str) > 200:
                        val_str = val_str[:200] + "..."
                    if tag_name in (
                        "Make", "Model", "Software", "DateTime", "DateTimeOriginal",
                        "Orientation", "Artist", "Copyright", "ImageDescription",
                        "ExifOffset", "ColorSpace",
                    ):
                        exif_dict[tag_name] = val_str
                    low_val = val_str.lower()
                    for kw in AI_SOFTWARE_KEYWORDS:
                        if kw in low_val and kw not in software_flags:
                            software_flags.append(f"{tag_name}: contains '{kw}'")
        except Exception:
            pass

        # Also inspect PNG text chunks / PIL info
        png_text_keys = []
        for k, v in info.items():
            if isinstance(k, str) and isinstance(v, (str, bytes)):
                s = v.decode("utf-8", errors="ignore") if isinstance(v, bytes) else v
                if k.lower() in ("parameters", "prompt", "workflow", "software", "comment", "description", "author"):
                    png_text_keys.append(k)
                    exif_dict[f"info:{k}"] = s[:200]
                low_s = s.lower()
                for kw in AI_SOFTWARE_KEYWORDS:
                    if kw in low_s and kw not in software_flags:
                        software_flags.append(f"chunk:{k} contains '{kw}'")

        has_camera_signature = bool(exif_dict.get("Make") or exif_dict.get("Model"))
        return {
            "format": image_path_or_pil.format or "Unknown",
            "color_mode": image_path_or_pil.mode,
            "width": image_path_or_pil.width,
            "height": image_path_or_pil.height,
            "exif_present": bool(exif_dict),
            "camera_make_model_present": has_camera_signature,
            "exif_fields": exif_dict,
            "png_metadata_keys": png_text_keys,
            "software_or_ai_flags": software_flags,
        }

    def compute_ela(self, rgb: np.ndarray, quality: int = 90) -> Tuple[np.ndarray, Dict[str, float]]:
        """Error Level Analysis: measure pixel delta after JPEG re-compression."""
        pil_img = Image.fromarray(rgb)
        buf = io.BytesIO()
        pil_img.save(buf, format="JPEG", quality=quality)
        buf.seek(0)
        recompressed = np.array(Image.open(buf).convert("RGB"), dtype=np.float32)
        orig = rgb.astype(np.float32)
        diff = np.abs(orig - recompressed)

        # Scientific metrics on unscaled error levels
        gray_diff = diff.mean(axis=-1)
        ela_mean = float(gray_diff.mean())
        ela_std = float(gray_diff.std())
        ela_p95 = float(np.percentile(gray_diff, 95))
        ela_max = float(gray_diff.max())
        # Ratio of pixels with elevated error (> mean + 3*std)
        thresh = max(8.0, ela_mean + 3.0 * ela_std)
        high_error_ratio = float((gray_diff > thresh).mean())

        # Amplified visualization (15x) using Turbo colormap
        amp = np.clip(gray_diff * 15.0, 0, 255).astype(np.uint8)
        ela_bgr = cv2.applyColorMap(amp, cv2.COLORMAP_INFERNO)
        ela_rgb = cv2.cvtColor(ela_bgr, cv2.COLOR_BGR2RGB)

        return ela_rgb, {
            "ela_quality": quality,
            "ela_mean_error": round(ela_mean, 3),
            "ela_std_error": round(ela_std, 3),
            "ela_p95_error": round(ela_p95, 3),
            "ela_max_error": round(ela_max, 3),
            "ela_high_error_ratio": round(high_error_ratio, 5),
        }

    def compute_fft_analysis(self, rgb: np.ndarray) -> Tuple[np.ndarray, Dict[str, float]]:
        """2D FFT log-magnitude spectrum to inspect high-frequency distribution."""
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
        size = 512
        resized = cv2.resize(gray, (size, size), interpolation=cv2.INTER_AREA)
        # Apply Hann window to suppress border leakage artifacts
        win = np.outer(np.hanning(size), np.hanning(size))
        fshift = np.fft.fftshift(np.fft.fft2(resized * win))
        mag = np.log1p(np.abs(fshift))

        # Radial energy ratio (outer high-freq ring vs total energy)
        cy, cx = size // 2, size // 2
        y, x = np.ogrid[:size, :size]
        r = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / (size / 2.0)
        low_mask = r <= 0.25
        mid_mask = (r > 0.25) & (r <= 0.65)
        high_mask = (r > 0.65) & (r <= 1.0)
        total_e = float(mag.mean()) + 1e-6
        low_e = float(mag[low_mask].mean())
        mid_e = float(mag[mid_mask].mean())
        high_e = float(mag[high_mask].mean())
        high_to_low_ratio = high_e / max(low_e, 1e-6)

        norm = (mag - mag.min()) / max(float(mag.max() - mag.min()), 1e-6)
        spec_u8 = np.clip(norm * 255.0, 0, 255).astype(np.uint8)
        fft_bgr = cv2.applyColorMap(spec_u8, cv2.COLORMAP_VIRIDIS)
        fft_rgb = cv2.cvtColor(fft_bgr, cv2.COLOR_BGR2RGB)

        return fft_rgb, {
            "fft_mean_energy": round(total_e, 4),
            "fft_low_freq_energy": round(low_e, 4),
            "fft_mid_freq_energy": round(mid_e, 4),
            "fft_high_freq_energy": round(high_e, 4),
            "fft_high_to_low_ratio": round(high_to_low_ratio, 4),
        }

    def compute_noise_consistency(
        self,
        rgb: np.ndarray,
        face_bbox: Optional[Tuple[int, int, int, int]] = None,
    ) -> Dict[str, Any]:
        """Measure local Laplacian noise residual variance across an 8x8 spatial grid."""
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
        h, w = gray.shape
        lap = np.abs(cv2.Laplacian(gray, cv2.CV_32F))
        gh, gw = max(1, h // 8), max(1, w // 8)
        block_vars: List[float] = []
        for r in range(8):
            for c in range(8):
                blk = lap[r * gh : (r + 1) * gh, c * gw : (c + 1) * gw]
                if blk.size > 0:
                    block_vars.append(float(blk.var()))
        arr = np.array(block_vars) if block_vars else np.array([0.0])
        cv_noise = float(arr.std() / (arr.mean() + 1e-6))

        face_bg_ratio = None
        if face_bbox is not None:
            x1, y1, x2, y2 = face_bbox
            face_patch = lap[max(0, y1) : min(h, y2), max(0, x1) : min(w, x2)]
            mask = np.ones((h, w), dtype=bool)
            mask[max(0, y1) : min(h, y2), max(0, x1) : min(w, x2)] = False
            bg_vals = lap[mask]
            if face_patch.size > 0 and bg_vals.size > 0:
                face_bg_ratio = round(float(face_patch.var() / (bg_vals.var() + 1e-6)), 3)

        return {
            "noise_grid_mean_var": round(float(arr.mean()), 3),
            "noise_grid_cv": round(cv_noise, 3),
            "face_to_background_noise_ratio": face_bg_ratio,
        }

    def run(
        self,
        image_pil: Image.Image,
        rgb: np.ndarray,
        primary_face_bbox: Optional[Tuple[int, int, int, int]] = None,
        extra_media_info: Optional[Dict[str, Any]] = None,
    ) -> Tuple[ForensicOutput, AgentStepRecord]:
        started = datetime.now(timezone.utc)
        t0 = time.perf_counter()

        metadata = self.extract_metadata(image_pil)
        if extra_media_info:
            metadata["video_info"] = extra_media_info

        ela_rgb, ela_metrics = self.compute_ela(rgb, quality=90)
        fft_rgb, fft_metrics = self.compute_fft_analysis(rgb)
        noise_metrics = self.compute_noise_consistency(rgb, primary_face_bbox)

        metrics = {
            **ela_metrics,
            **fft_metrics,
            **noise_metrics,
        }

        indicators: List[str] = []
        score_points = 0
        if metadata["software_or_ai_flags"]:
            indicators.append(
                "Metadata references editing/generative software: "
                + ", ".join(metadata["software_or_ai_flags"][:3])
            )
            score_points += 2
        if not metadata["exif_present"]:
            indicators.append(
                "EXIF metadata is absent or stripped (common on social media uploads and AI exports; weak signal alone)."
            )
        if ela_metrics["ela_high_error_ratio"] > 0.045:
            indicators.append(
                f"Elevated localized ELA compression variance ({ela_metrics['ela_high_error_ratio']*100:.2f}% high-error pixels)."
            )
            score_points += 1
        if noise_metrics["face_to_background_noise_ratio"] is not None:
            ratio = noise_metrics["face_to_background_noise_ratio"]
            if ratio > 2.8 or ratio < 0.32:
                indicators.append(
                    f"Noise residual divergence between face and background regions (ratio={ratio})."
                )
                score_points += 1
        if fft_metrics["fft_high_to_low_ratio"] < 0.42:
            indicators.append(
                f"Low high-frequency spectral energy ratio ({fft_metrics['fft_high_to_low_ratio']}), consistent with heavy smoothing, resizing, or synthesis."
            )
            score_points += 1

        if score_points >= 3:
            anomaly_level = "elevated"
        elif score_points >= 1:
            anomaly_level = "moderate"
        else:
            anomaly_level = "low"

        duration = (time.perf_counter() - t0) * 1000.0
        completed = datetime.now(timezone.utc)

        summary = (
            f"Completed metadata inspection, JPEG ELA (mean={ela_metrics['ela_mean_error']}, "
            f"p95={ela_metrics['ela_p95_error']}), 2D FFT spectral ratio "
            f"({fft_metrics['fft_high_to_low_ratio']}), and 8x8 noise consistency analysis. "
            f"Corroborating anomaly level: {anomaly_level}."
        )

        payload = {
            "anomaly_level": anomaly_level,
            "indicators": indicators,
            "exif_present": metadata["exif_present"],
            "camera_make_model_present": metadata["camera_make_model_present"],
            "software_or_ai_flags": metadata["software_or_ai_flags"],
            "metrics": metrics,
        }
        envelope = MessageEnvelope(
            sender=self.NAME,
            recipient="VERIFICATION AGENT",
            message_type="FORENSIC_INDICATORS_READY",
            payload=payload,
            flags=indicators[:5],
        )
        record = AgentStepRecord(
            agent_name=self.NAME,
            agent_role=self.ROLE,
            step_order=2,
            status="warning" if anomaly_level == "elevated" else "completed",
            duration_ms=round(duration, 2),
            summary_text=summary,
            input_summary={"dimensions": f"{rgb.shape[1]}x{rgb.shape[0]}", "has_face_bbox": primary_face_bbox is not None},
            output_summary=payload,
            envelope=envelope,
            started_at=started,
            completed_at=completed,
        )
        return ForensicOutput(
            metadata_findings=metadata,
            forensic_metrics=metrics,
            ela_rgb=ela_rgb,
            fft_rgb=fft_rgb,
            indicators=indicators,
            anomaly_level=anomaly_level,
        ), record
