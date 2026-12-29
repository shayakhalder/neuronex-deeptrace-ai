import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from app.services.model_manager import model_manager

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

if __name__ == "__main__":
    print(f"Downloading / verifying model: {settings.DEEPFAKE_MODEL_ID}")
    ok = model_manager.ensure_loaded()
    st = model_manager.status()
    print("Status:", st)
    if not ok:
        raise SystemExit(1)
    print("MODEL READY")
