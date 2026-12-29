import json
from typing import Any, Dict

from ..config import EVAL_RESULTS_PATH


PUBLISHED_MODEL_CARDS: Dict[str, Dict[str, Any]] = {
    "prithivMLmods/Deep-Fake-Detector-v2-Model": {
        "model_id": "prithivMLmods/Deep-Fake-Detector-v2-Model",
        "base_model": "google/vit-base-patch16-224-in21k",
        "architecture": "ViTForImageClassification (Vision Transformer Base, 16x16 patches, 224x224 input)",
        "license": "Apache-2.0",
        "classes": {"0": "Realism", "1": "Deepfake"},
        "published_source": "https://huggingface.co/prithivMLmods/Deep-Fake-Detector-v2-Model",
        "published_test_support": 56001,
        "published_metrics": {
            "accuracy": 0.9212,
            "macro_precision": 0.9255,
            "macro_recall": 0.9212,
            "macro_f1": 0.9210,
            "per_class": {
                "Realism": {"precision": 0.9683, "recall": 0.8708, "f1": 0.9170, "support": 28001},
                "Deepfake": {"precision": 0.8826, "recall": 0.9715, "f1": 0.9249, "support": 28000},
            },
        },
        "limitations": [
            "EMPIRICAL FINDING: During local verification on JamieWithofs/Deepfake-and-real-images (test split), this checkpoint's published id2label mapping produced inverted predictions (ROC-AUC 0.062 -> 0.938 inverted). Default switched to dima806/deepfake_vs_real_image_detection.",
            "Published metrics come from the upstream model card; real-world performance may differ significantly.",
            "Trained primarily on still facial imagery — heavy JPEG/MP4 compression, motion blur, or occlusions degrade accuracy.",
            "Rapid evolution of modern diffusion and video synthesis models introduces concept drift.",
            "Visual-only classifier: does not inspect audio tracks, voice cloning, or temporal lip-sync dynamics.",
        ],
    },
    "dima806/deepfake_vs_real_image_detection": {
        "model_id": "dima806/deepfake_vs_real_image_detection",
        "base_model": "google/vit-base-patch16-224-in21k",
        "architecture": "ViTForImageClassification (Vision Transformer Base, 16x16 patches, 224x224 input)",
        "license": "Apache-2.0",
        "classes": {"0": "Real", "1": "Fake"},
        "published_source": "https://huggingface.co/dima806/deepfake_vs_real_image_detection",
        "published_test_support": 76161,
        "published_metrics": {
            "accuracy": 0.9927,
            "macro_precision": 0.9927,
            "macro_recall": 0.9927,
            "macro_f1": 0.9927,
            "per_class": {
                "Real": {"precision": 0.9921, "recall": 0.9933, "f1": 0.9927, "support": 38080},
                "Fake": {"precision": 0.9933, "recall": 0.9921, "f1": 0.9927, "support": 38081},
            },
        },
        "limitations": [
            "Upstream author explicitly warns of significant concept drift since the dataset was collected ~3 years ago.",
            "High validation accuracy on historical benchmarks does not generalize equally to 2025–2026 generators.",
            "Threshold tuning trades false positives against false negatives and should be calibrated per domain.",
        ],
    },
}


def get_evaluation_payload(active_model_id: str) -> Dict[str, Any]:
    local_eval = None
    if EVAL_RESULTS_PATH.exists():
        try:
            with open(EVAL_RESULTS_PATH, "r", encoding="utf-8") as f:
                local_eval = json.load(f)
        except Exception:
            local_eval = None

    card = PUBLISHED_MODEL_CARDS.get(active_model_id)
    return {
        "active_model_id": active_model_id,
        "published_model_card": card,
        "local_evaluation": local_eval,
        "all_supported_models": list(PUBLISHED_MODEL_CARDS.values()),
        "integrity_note": (
            "Published upstream model-card metrics and locally executed evaluation runs are strictly "
            "separated. No benchmark metrics are invented or estimated."
        ),
    }
