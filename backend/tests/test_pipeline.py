import io
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import ALL_CATEGORIES, DEMOS_DIR
from app.database import init_db
from app.main import app
from app.security import detect_magic_format

@pytest.fixture(scope="module")
def client():
    init_db()
    with TestClient(app) as c:
        yield c


def _make_png_bytes(w=256, h=256, color=(120, 140, 170)) -> bytes:
    img = Image.new("RGB", (w, h), color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_health_and_model_status(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["privacy"]["persist_raw_uploads_default"] is False
    assert data["privacy"]["audio_analysis_supported"] is False
    assert data["model"]["loaded"] is True


def test_magic_byte_validation():
    assert detect_magic_format(b"\xff\xd8\xff\xe0" + b"\x00" * 16) == "jpeg"
    assert detect_magic_format(b"\x89PNG\r\n\x1a\n" + b"\x00" * 16) == "png"
    assert detect_magic_format(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 16) == "mp4"
    assert detect_magic_format(b"MZ\x90\x00\x03\x00\x00\x00") is None
    assert detect_magic_format(b"<html><script>alert(1)</script></html>") is None


def test_reject_disguised_executable_upload(client):
    fake_jpg = b"MZ\x90\x00not_a_real_jpeg_payload_123456"
    resp = client.post(
        "/api/analyze/image",
        files={"file": ("malware.jpg", fake_jpg, "image/jpeg")},
    )
    assert resp.status_code == 400
    assert "signature" in resp.json()["detail"].lower()


def test_reject_unsupported_extension(client):
    resp = client.post(
        "/api/analyze/image",
        files={"file": ("script.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert resp.status_code == 400


def test_path_traversal_blocked(client):
    resp = client.get("/api/artifacts/nx_invalid/../../etc/passwd")
    assert resp.status_code in (400, 403, 404)


def test_image_pipeline_end_to_end_and_pdf(client):
    demo_real = DEMOS_DIR / "demo_1_real.jpg"
    if demo_real.exists():
        img_bytes = demo_real.read_bytes()
        fname = "test_real_portrait.jpg"
        mime = "image/jpeg"
    else:
        img_bytes = _make_png_bytes()
        fname = "test_blank.png"
        mime = "image/png"

    resp = client.post(
        "/api/analyze/image",
        files={"file": (fname, img_bytes, mime)},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    aid = data["id"]
    assert data["status"] == "completed"
    assert data["media_type"] == "image"
    assert data["raw_media_retained"] is False
    assert data["result"]["assessment_category"] in ALL_CATEGORIES
    assert data["result"]["model_mode"] == "pretrained_live"
    assert data["result"]["overlay_artifact_url"] is not None
    assert data["result"]["ela_artifact_url"] is not None
    assert data["result"]["fft_artifact_url"] is not None
    assert len(data["agent_logs"]) == 5

    # Verify PDF report generation & download
    pdf_resp = client.post(f"/api/reports/{aid}/generate")
    assert pdf_resp.status_code == 200
    rep = pdf_resp.json()
    dl = client.get(rep["download_url"])
    assert dl.status_code == 200
    assert dl.headers["content-type"] == "application/pdf"
    assert dl.content.startswith(b"%PDF")

    # Verify dashboard stats reflect real DB rows
    dash = client.get("/api/dashboard/stats")
    assert dash.status_code == 200
    assert dash.json()["totals"]["total_media_analysed"] >= 1

    # Verify artifact serving works
    art = client.get(data["result"]["overlay_artifact_url"])
    assert art.status_code == 200
    assert art.content.startswith(b"\x89PNG")


def test_demo_real_fake_and_video_pipeline(client):
    resp_list = client.get("/api/demos")
    assert resp_list.status_code == 200
    demos = {d["id"]: d for d in resp_list.json()["demos"]}

    if "demo-1-real" in demos and demos["demo-1-real"]["available"]:
        r1 = client.post("/api/demos/demo-1-real/run")
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["result"]["assessment_category"] == "No manipulation detected by the model", d1["result"]
        assert d1["result"]["manipulation_score"] <= 0.35

    if "demo-2-deepfake" in demos and demos["demo-2-deepfake"]["available"]:
        r2 = client.post("/api/demos/demo-2-deepfake/run")
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["result"]["assessment_category"] == "Potentially manipulated", d2["result"]
        assert d2["result"]["manipulation_score"] >= 0.65

    if "demo-3-video-mix" in demos and demos["demo-3-video-mix"]["available"]:
        r3 = client.post("/api/demos/demo-3-video-mix/run")
        assert r3.status_code == 200
        d3 = r3.json()
        assert d3["media_type"] == "video"
        assert d3["result"]["frames_analysed"] >= 4
        scores = [f["manipulation_score"] for f in d3["frames"] if f["manipulation_score"] is not None]
        assert min(scores) < 0.35, f"Expected real segment frames <0.35, got {scores}"
        assert max(scores) >= 0.65, f"Expected fake segment frames >=0.65, got {scores}"
        assert len(d3["agent_logs"]) == 5


def test_evaluation_endpoint(client):
    resp = client.get("/api/evaluation")
    assert resp.status_code == 200
    data = resp.json()
    assert data["active_model_id"] == "dima806/deepfake_vs_real_image_detection"
    assert data["published_model_card"] is not None
