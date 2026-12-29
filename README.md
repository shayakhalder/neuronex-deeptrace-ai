# NEURONEX DEEPTRACE AI

**AI-Powered Deepfake Detection and Media Authenticity Intelligence**  
**Tagline:** *SEE BEYOND THE REAL.*  
**Team:** NeuroNex  
**Department:** Artificial Intelligence and Data Science  
**Event:** AGENTIX 2K26  

---

## Overview

**NEURONEX DEEPTRACE AI** is a full-stack AI and Computer Vision research platform that analyses uploaded images (`JPG`, `JPEG`, `PNG`) and videos (`MP4`) for potential signs of facial manipulation or AI synthesis.

It combines:
- **Real Pretrained Deep Learning Inference** via PyTorch & Hugging Face Vision Transformer (`dima806/deepfake_vs_real_image_detection`, `ViTForImageClassification`, Apache-2.0, modularly swappable via `.env`)
- **Modern Face Localization** via OpenCV 5.1 **YuNet DNN (`FaceDetectorYN`)** with 5-point facial landmarks and confidence scores
- **Visual Explainability** via **ViT Grad-CAM** on the final encoder block (`layernorm_before` 14×14 patch tokens) with automatic fallback to last-layer CLS self-attention maps
- **Signal & Metadata Forensics** — EXIF/PNG chunk inspection, JPEG Error Level Analysis (ELA), 2D FFT radial frequency spectrum analysis, and 8×8 Laplacian noise residual consistency
- **Genuine 5-Agent Orchestration** — Structured `MessageEnvelope` passing persisted in SQLite:
  1. **VISION AGENT** — Image/frame validation, OpenCV YuNet face detection, landmarks, quality scoring
  2. **FORENSIC ANALYSIS AGENT** — Metadata, ELA, 2D FFT, and spatial noise consistency
  3. **DEEPFAKE DETECTION AGENT** — Modular ViT inference, softmax scores, predictive entropy, Grad-CAM
  4. **VERIFICATION AGENT** — Contradiction auditing, evidence sufficiency scoring, conservative override to *Inconclusive*
  5. **REPORT AGENT** — Readable executive summary, limitations, recommendations, ReportLab PDF payload
- **Professional PDF Reports** generated via ReportLab with SHA-256 integrity checksums
- **Exhibition Demo Mode** running real live inference on 3 clearly labelled samples from the held-out test split of `JamieWithofs/Deepfake-and-real-images`

---

## Real Empirical Model Evaluation

All metrics below were **actually measured** with `scikit-learn` via `backend/scripts/evaluate_model.py` on a balanced 100-sample subset drawn strictly from the held-out `test` split of `JamieWithofs/Deepfake-and-real-images` (separate from `train` and `validation`). Results are stored in `backend/data/eval_results.json`.

### Active Default Model: `dima806/deepfake_vs_real_image_detection`
- **Architecture:** `ViTForImageClassification` (`google/vit-base-patch16-224-in21k` fine-tuned)
- **Classes:** `0: Real`, `1: Fake`
- **Local Test Subset (N = 100: 50 Real, 50 Fake; threshold = 0.50):**
  - **Accuracy:** `99.0%` (`0.9900`)
  - **Precision:** `98.04%` (`0.9804`)
  - **Recall:** `100.0%` (`1.0000`)
  - **F1-Score:** `99.01%` (`0.9901`)
  - **ROC-AUC:** `1.0000`
  - **Confusion Matrix `[[TN, FP], [FN, TP]]`:** `[[49, 1], [0, 50]]`

### Important Scientific Discovery (Model Verification)
During initial evaluation of `prithivMLmods/Deep-Fake-Detector-v2-Model` on the same held-out test split, our real evaluation script revealed an **inverted label orientation** (`ROC-AUC = 0.062`, i.e. `0.938` inverted): class `0 ("Realism")` fired strongly on Fake images and class `1 ("Deepfake")` fired strongly on Real images. We therefore switched the verified default to **`dima806/deepfake_vs_real_image_detection`** and documented this empirical finding transparently inside the Model Evaluation page.

### Key Limitations
- Upstream author notes **significant concept drift**: detectors trained on older benchmarks may miss newer 2025–2026 diffusion/video synthesis models.
- **Visual-only analysis**: audio tracks are probed solely to notify users; **no audio deepfake detection** is implemented.
- **Probabilistic outputs**: model softmax confidence is **NOT** the true calibrated probability that a file is genuinely fake or real.
- Grad-CAM heatmaps highlight regions influencing model logits — **NOT** definitive proof of manipulation.

---

## Project Structure

```text
neuronex-deeptrace/
├── .env.example                 # Configuration & modular model switching
├── requirements.txt             # Python backend dependencies
├── start.sh                     # One-command launcher (FastAPI + Vite)
├── README.md
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI entry point
│   │   ├── config.py            # Settings, thresholds, 4 exact categories
│   │   ├── database.py          # SQLAlchemy SQLite schema (6 tables)
│   │   ├── security.py          # Magic-byte validation, limits, safe cleanup
│   │   ├── schemas.py           # Pydantic response models
│   │   ├── agents/              # 5 specialized agents + bus + orchestrator
│   │   ├── services/            # ModelManager, Grad-CAM, Video, PDF, Demo, Eval
│   │   └── api/                 # REST routes
│   ├── scripts/
│   │   ├── download_model.py    # Pre-downloads HF weights
│   │   ├── create_demo_assets.py# Prepares labelled AGENTIX demos (incl. H.264 MP4)
│   │   └── evaluate_model.py    # Real sklearn evaluation on test split
│   ├── data/
│   │   ├── models/              # YuNet DNN ONNX weights
│   │   ├── demos/               # Labelled demo assets + manifest.json
│   │   └── eval_results.json    # Real measured metrics
│   └── tests/
│       └── test_pipeline.py     # End-to-end pytest verification suite
└── frontend/
    ├── package.json
    ├── vite.config.js           # Proxies /api -> http://127.0.0.1:8000
    └── src/
        ├── api/client.js
        ├── components/          # Layout, NeuralCanvas, ComparisonSlider, etc.
        └── pages/               # All 8 requested pages + Evaluation + Results Detail
```

---

## Frontend Pages

1. **Landing Page** (`/`) — *"CAN YOU TRUST WHAT YOU SEE?"*, animated neural network canvas, 5-agent overview, live AGENTIX 2K26 demo launchpad.
2. **AI Dashboard** (`/dashboard`) — Live SQLite metrics & Recharts visualizations (activity timeline, category distribution, modality split, model performance snapshot).
3. **Image Detection Lab** (`/image-lab`) — Drag-and-drop JPG/JPEG/PNG upload, scanning animation, Demo 1 & 2 runners.
4. **Video Detection Lab** (`/video-lab`) — Drag-and-drop MP4 upload, configurable frame interval & cap, Demo 3 mixed-segment clip, audio-not-analysed notice.
5. **AI Forensic Workspace** (`/forensic-workspace`) — Interactive before/after comparison slider (Original vs Grad-CAM, Heatmap, YuNet Faces, ELA, 2D FFT) and EXIF metadata explorer.
6. **Agent Activity Centre** (`/agents`) — Real logged execution states, latencies, and expandable structured `MessageEnvelope` JSON payloads.
7. **Report Centre** (`/reports`) — ReportLab PDF generation, SHA-256 verification checksums, and downloads.
8. **Model Evaluation** (`/evaluation`) — Real local scikit-learn metrics, Confusion Matrix, ROC Curve, and strictly separated upstream model-card benchmarks.
9. **About NeuroNex** (`/about`) — Team, department, AGENTIX 2K26 details, tech stack, and ethical AI notice.
10. **Detection Results Detail** (`/results/:id`) — Full report view including video frame-by-frame timeline chart.

---

## Quick Start

### 1. Backend Environment
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
cp .env.example .env
```

### 2. Download Weights, Prepare Demos & Run Evaluation
```bash
python backend/scripts/download_model.py
python backend/scripts/create_demo_assets.py
python backend/scripts/evaluate_model.py
```

### 3. Frontend Setup
```bash
cd frontend
npm install
```

### 4. Launch Full Platform
```bash
./start.sh
```
- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:8000
- **Interactive API Docs (Swagger):** http://localhost:8000/docs

### 5. Run Tests
```bash
pytest -v backend/tests/test_pipeline.py
```

---

## Security & Privacy Architecture

- **Strict format & magic-byte validation:** rejects disguised executables, HTML/SVG scripts, and mismatched extensions.
- **Safety limits:** max 15 MB images (≤ 6000 px), max 100 MB MP4 videos (≤ 90 s, ≤ 24 sampled frames).
- **Safe temporary storage:** random UUID filenames inside isolated temp directory; **path traversal blocked**.
- **Privacy by default:** raw uploaded media is **deleted immediately after analysis**; no user media is sent to external APIs.
- **No fabricated predictions:** if model weights cannot be loaded, the system explicitly reports `Analysis unavailable` instead of inventing scores.
