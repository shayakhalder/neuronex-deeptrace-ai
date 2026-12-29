"""
Runs a real, reproducible scikit-learn evaluation of the configured deepfake
detection model on a balanced subset drawn strictly from the held-out TEST split
of JamieWithofs/Deepfake-and-real-images (separate from train/validation).

Outputs real computed metrics to backend/data/eval_results.json:
  - Accuracy, Precision, Recall, F1-Score
  - Confusion Matrix
  - ROC-AUC & ROC curve points
"""
from datetime import datetime, timezone
import io
import json
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.config import EVAL_RESULTS_PATH, settings
from app.services.model_manager import model_manager

DATASET_ID = "JamieWithofs/Deepfake-and-real-images"
SPLIT = "test"
SAMPLES_PER_CLASS = 50  # 100 balanced held-out samples — fast on CPU, real variance


def fetch_batch(offset: int, length: int):
    url = (
        f"https://datasets-server.huggingface.co/rows"
        f"?dataset={DATASET_ID}&config=default&split={SPLIT}&offset={offset}&length={length}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "neuronex-deeptrace"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read())["rows"]


def load_pil(url: str) -> Image.Image:
    req = urllib.request.Request(url, headers={"User-Agent": "neuronex-deeptrace"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return Image.open(io.BytesIO(resp.read())).convert("RGB")


def main():
    t0 = time.perf_counter()
    print(f"Loading model '{settings.DEEPFAKE_MODEL_ID}'...")
    if not model_manager.ensure_loaded():
        raise RuntimeError("Model could not be loaded for evaluation.")

    # Dataset layout in JamieWithofs test split: 0=Fake (offsets 0..~5490), 1=Real (offsets ~5493..10904)
    # Sample evenly from different offsets to avoid clustering
    fake_rows = []
    real_rows = []
    for off in (250, 1800):
        fake_rows.extend([r for r in fetch_batch(off, 40) if r["row"]["label"] == 0])
    for off in (6200, 8200):
        real_rows.extend([r for r in fetch_batch(off, 40) if r["row"]["label"] == 1])

    selected = fake_rows[:SAMPLES_PER_CLASS] + real_rows[:SAMPLES_PER_CLASS]
    y_true = []
    y_scores = []
    y_pred = []
    latencies_ms = []
    errors = 0

    for i, item in enumerate(selected):
        gt_fake = 1 if item["row"]["label"] == 0 else 0  # positive class = Deepfake/Fake
        try:
            img = load_pil(item["row"]["image"]["src"])
            pred = model_manager.predict_pil(img, with_explainability=False)
            if not pred.available or pred.manipulation_score is None:
                errors += 1
                continue
            score = float(pred.manipulation_score)
            y_true.append(gt_fake)
            y_scores.append(score)
            y_pred.append(1 if score >= 0.5 else 0)
            latencies_ms.append(pred.inference_ms)
            if (i + 1) % 20 == 0:
                print(f"  Evaluated {i+1}/{len(selected)} samples...")
        except Exception as exc:
            errors += 1
            print(f"  Skipped sample {i}: {exc}")

    y_true_np = np.array(y_true)
    y_pred_np = np.array(y_pred)
    y_scores_np = np.array(y_scores)

    acc = float(accuracy_score(y_true_np, y_pred_np))
    prec = float(precision_score(y_true_np, y_pred_np, zero_division=0))
    rec = float(recall_score(y_true_np, y_pred_np, zero_division=0))
    f1 = float(f1_score(y_true_np, y_pred_np, zero_division=0))
    cm = confusion_matrix(y_true_np, y_pred_np, labels=[0, 1])  # [[TN, FP], [FN, TP]]
    roc_auc = float(roc_auc_score(y_true_np, y_scores_np))
    fpr, tpr, _ = roc_curve(y_true_np, y_scores_np)

    # Subsample ROC curve cleanly to <= 40 points for Recharts rendering
    idxs = np.linspace(0, len(fpr) - 1, min(len(fpr), 40), dtype=int)
    roc_points = [
        {"fpr": round(float(fpr[k]), 4), "tpr": round(float(tpr[k]), 4)}
        for k in idxs
    ]

    result = {
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "model_id": model_manager.status()["model_id"],
        "model_architecture": model_manager.status()["architecture"],
        "device": model_manager.status()["device"],
        "dataset": {
            "id": DATASET_ID,
            "split": SPLIT,
            "split_integrity": "Held-out test split only (separate from train and validation splits).",
            "samples_evaluated": len(y_true),
            "samples_real": int((y_true_np == 0).sum()),
            "samples_fake": int((y_true_np == 1).sum()),
            "skipped_errors": errors,
            "decision_threshold": 0.5,
            "positive_class": "Fake / Deepfake",
        },
        "metrics": {
            "accuracy": round(acc, 4),
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "roc_auc": round(roc_auc, 4),
        },
        "confusion_matrix": {
            "labels": ["Real (Actual)", "Fake (Actual)"],
            "matrix": cm.tolist(),
            "tn": int(cm[0, 0]),
            "fp": int(cm[0, 1]),
            "fn": int(cm[1, 0]),
            "tp": int(cm[1, 1]),
        },
        "roc_curve": roc_points,
        "latency_stats_ms": {
            "mean": round(float(np.mean(latencies_ms)), 2),
            "median": round(float(np.median(latencies_ms)), 2),
            "p95": round(float(np.percentile(latencies_ms, 95)), 2),
        },
        "total_eval_runtime_sec": round(time.perf_counter() - t0, 2),
        "caveat": (
            f"Measured on a {len(y_true)}-sample balanced subset of the {DATASET_ID} test split "
            "for live CPU verification. Small subsets have wider confidence intervals than the "
            "upstream 56K-sample benchmark and should not be interpreted as universal real-world accuracy."
        ),
    }

    with open(EVAL_RESULTS_PATH, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)

    print("\n=== REAL EVALUATION RESULTS ===")
    print(json.dumps(result["metrics"], indent=2))
    print("Confusion Matrix [[TN, FP], [FN, TP]]:", cm.tolist())
    print("Saved to:", EVAL_RESULTS_PATH)


if __name__ == "__main__":
    main()
