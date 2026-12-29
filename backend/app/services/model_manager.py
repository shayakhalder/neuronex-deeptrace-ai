import logging
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

from .explainability import ExplainabilityResult, generate_vit_gradcam
from ..config import settings

logger = logging.getLogger("neuronex.model_manager")


@dataclass
class ModelPrediction:
    available: bool
    model_id: str
    model_architecture: str
    model_mode: str  # "pretrained_live" | "demonstration_unavailable"
    device: str
    predicted_label: Optional[str] = None
    manipulation_score: Optional[float] = None  # softmax prob for fake/deepfake/ai class
    real_score: Optional[float] = None
    model_confidence: Optional[float] = None    # max softmax probability
    entropy_normalized: Optional[float] = None  # 0 (sharp) to 1 (uniform uncertain)
    raw_scores: Dict[str, float] = field(default_factory=dict)
    inference_ms: float = 0.0
    error: Optional[str] = None
    explainability: Optional[ExplainabilityResult] = None


FAKE_KEYWORDS = ("deepfake", "fake", "ai", "synthetic", "manipulated", "generated", "spoof")
REAL_KEYWORDS = ("real", "realism", "authentic", "genuine", "bonafide", "human")


def _classify_label_indices(id2label: Dict[int, str]) -> Tuple[List[int], List[int]]:
    fake_idx: List[int] = []
    real_idx: List[int] = []
    for idx, label in id2label.items():
        low = str(label).lower()
        if any(k in low for k in FAKE_KEYWORDS):
            fake_idx.append(int(idx))
        elif any(k in low for k in REAL_KEYWORDS):
            real_idx.append(int(idx))
    # Fallback binary assumption only if id2label is completely numeric
    if not fake_idx and not real_idx and len(id2label) == 2:
        real_idx = [0]
        fake_idx = [1]
    return fake_idx, real_idx


class ModelManager:
    """
    Modular Hugging Face image-classification loader for deepfake detection.
    Supports switching models via DEEPFAKE_MODEL_ID / MODEL_LOCAL_DIR in .env.
    Never fabricates predictions if weights cannot be loaded.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded = False
        self._load_attempted = False
        self._load_error: Optional[str] = None
        self._model = None
        self._processor = None
        self._device: str = "cpu"
        self._id2label: Dict[int, str] = {}
        self._fake_indices: List[int] = []
        self._real_indices: List[int] = []
        self._architecture: str = "unknown"
        self._model_id: str = settings.DEEPFAKE_MODEL_ID
        self._load_time_sec: float = 0.0

    def _resolve_device(self) -> str:
        try:
            import torch
            pref = settings.MODEL_DEVICE.lower().strip()
            if pref == "cuda" and torch.cuda.is_available():
                return "cuda"
            if pref == "auto" and torch.cuda.is_available():
                return "cuda"
        except Exception:
            pass
        return "cpu"

    def ensure_loaded(self) -> bool:
        if self._loaded:
            return True
        if self._load_attempted and not self._loaded:
            return False

        with self._lock:
            if self._loaded:
                return True
            if self._load_attempted:
                return False

            self._load_attempted = True
            t0 = time.perf_counter()
            source = settings.MODEL_LOCAL_DIR.strip() or settings.DEEPFAKE_MODEL_ID.strip()
            self._model_id = source

            if not source:
                self._load_error = "No DEEPFAKE_MODEL_ID or MODEL_LOCAL_DIR configured."
                return False

            is_local = Path(source).exists()
            if not is_local and not settings.HF_ALLOW_DOWNLOAD:
                self._load_error = (
                    f"Model '{source}' not found locally and HF_ALLOW_DOWNLOAD is false."
                )
                return False

            try:
                import torch
                from transformers import AutoImageProcessor, AutoModelForImageClassification

                self._device = self._resolve_device()
                token = settings.HF_TOKEN.strip() or None
                kwargs = {"token": token} if token else {}

                logger.info("Loading deepfake detection model '%s' on %s...", source, self._device)
                self._processor = AutoImageProcessor.from_pretrained(
                    source,
                    local_files_only=is_local,
                    **kwargs,
                )
                # Load with eager attention so we can optionally inspect ViT attention maps
                try:
                    self._model = AutoModelForImageClassification.from_pretrained(
                        source,
                        attn_implementation="eager",
                        local_files_only=is_local,
                        **kwargs,
                    )
                except TypeError:
                    self._model = AutoModelForImageClassification.from_pretrained(
                        source,
                        local_files_only=is_local,
                        **kwargs,
                    )

                self._model.to(self._device)
                self._model.eval()

                raw_id2label = getattr(self._model.config, "id2label", {}) or {}
                self._id2label = {int(k): str(v) for k, v in raw_id2label.items()}
                self._fake_indices, self._real_indices = _classify_label_indices(self._id2label)
                archs = getattr(self._model.config, "architectures", None) or []
                self._architecture = archs[0] if archs else self._model.__class__.__name__
                self._load_time_sec = round(time.perf_counter() - t0, 2)
                self._loaded = True
                self._load_error = None
                logger.info(
                    "Model '%s' loaded (%s) on %s in %.2fs | labels=%s",
                    source,
                    self._architecture,
                    self._device,
                    self._load_time_sec,
                    self._id2label,
                )
                return True
            except Exception as exc:
                self._load_error = f"{type(exc).__name__}: {exc}"
                logger.warning("Failed to load model '%s': %s", source, self._load_error)
                return False

    def reload(self) -> bool:
        with self._lock:
            self._loaded = False
            self._load_attempted = False
            self._load_error = None
            self._model = None
            self._processor = None
        return self.ensure_loaded()

    def status(self) -> Dict:
        return {
            "loaded": self._loaded,
            "load_attempted": self._load_attempted,
            "model_id": self._model_id,
            "architecture": self._architecture if self._loaded else None,
            "model_mode": "pretrained_live" if self._loaded else "demonstration_unavailable",
            "device": self._device,
            "labels": self._id2label,
            "fake_indices": self._fake_indices,
            "real_indices": self._real_indices,
            "load_time_sec": self._load_time_sec if self._loaded else None,
            "error": self._load_error,
            "thresholds": {
                "manipulation": settings.MANIPULATION_THRESHOLD,
                "inconclusive_low": settings.INCONCLUSIVE_LOW_THRESHOLD,
            },
            "explainability_supported": bool(
                self._loaded and hasattr(self._model, "vit")
            ),
        }

    def predict_pil(
        self,
        image: Image.Image,
        with_explainability: bool = False,
    ) -> ModelPrediction:
        if not self.ensure_loaded():
            return ModelPrediction(
                available=False,
                model_id=self._model_id,
                model_architecture=self._architecture,
                model_mode="demonstration_unavailable",
                device=self._device,
                error=self._load_error or "Model weights unavailable.",
            )

        import torch

        t0 = time.perf_counter()
        rgb = image.convert("RGB")
        inputs = self._processor(images=rgb, return_tensors="pt")
        inputs = {k: v.to(self._device) for k, v in inputs.items()}

        with torch.no_grad():
            outputs = self._model(**inputs)
            logits = outputs.logits[0]
            probs = torch.softmax(logits, dim=-1).detach().cpu().numpy()

        raw_scores: Dict[str, float] = {}
        for idx in range(len(probs)):
            lbl = self._id2label.get(idx, f"class_{idx}")
            raw_scores[lbl] = round(float(probs[idx]), 6)

        pred_idx = int(np.argmax(probs))
        pred_label = self._id2label.get(pred_idx, f"class_{pred_idx}")
        confidence = float(probs[pred_idx])

        fake_prob = float(sum(probs[i] for i in self._fake_indices)) if self._fake_indices else None
        real_prob = float(sum(probs[i] for i in self._real_indices)) if self._real_indices else None

        # Normalized Shannon entropy as uncertainty proxy
        n_classes = max(len(probs), 2)
        eps = 1e-12
        entropy = float(-np.sum(probs * np.log(probs + eps)) / np.log(n_classes))

        expl: Optional[ExplainabilityResult] = None
        if with_explainability:
            try:
                target_idx = (
                    self._fake_indices[0]
                    if (self._fake_indices and fake_prob is not None and fake_prob >= 0.35)
                    else pred_idx
                )
                expl = generate_vit_gradcam(
                    model=self._model,
                    processor=self._processor,
                    image=rgb,
                    target_class_idx=target_idx,
                    target_label=self._id2label.get(target_idx, f"class_{target_idx}"),
                    device=self._device,
                )
            except Exception as exc:
                logger.warning("Explainability generation failed: %s", exc)

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return ModelPrediction(
            available=True,
            model_id=self._model_id,
            model_architecture=self._architecture,
            model_mode="pretrained_live",
            device=self._device,
            predicted_label=pred_label,
            manipulation_score=round(fake_prob, 6) if fake_prob is not None else None,
            real_score=round(real_prob, 6) if real_prob is not None else None,
            model_confidence=round(confidence, 6),
            entropy_normalized=round(entropy, 6),
            raw_scores=raw_scores,
            inference_ms=round(elapsed_ms, 2),
            explainability=expl,
        )


model_manager = ModelManager()
