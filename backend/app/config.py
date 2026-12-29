from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent  # backend/
DATA_DIR = BASE_DIR / "data"
TEMP_DIR = DATA_DIR / "temp"
ARTIFACTS_DIR = DATA_DIR / "artifacts"
DEMOS_DIR = DATA_DIR / "demos"
EVAL_RESULTS_PATH = DATA_DIR / "eval_results.json"

for _d in (DATA_DIR, TEMP_DIR, ARTIFACTS_DIR, DEMOS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


# Exact standardized result categories required by specification
CATEGORY_NO_MANIPULATION = "No manipulation detected by the model"
CATEGORY_POTENTIALLY_MANIPULATED = "Potentially manipulated"
CATEGORY_INCONCLUSIVE = "Inconclusive"
CATEGORY_UNAVAILABLE = "Analysis unavailable"

ALL_CATEGORIES = [
    CATEGORY_NO_MANIPULATION,
    CATEGORY_POTENTIALLY_MANIPULATED,
    CATEGORY_INCONCLUSIVE,
    CATEGORY_UNAVAILABLE,
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "NEURONEX DEEPTRACE AI"
    APP_ENV: str = "development"
    DEBUG: bool = False

    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"

    # Modular Hugging Face model selection
    DEEPFAKE_MODEL_ID: str = "dima806/deepfake_vs_real_image_detection"
    SECONDARY_MODEL_ID: str = ""
    MODEL_LOCAL_DIR: str = ""
    HF_ALLOW_DOWNLOAD: bool = True
    HF_TOKEN: str = ""
    MODEL_DEVICE: str = "auto"

    # Probabilistic thresholds
    MANIPULATION_THRESHOLD: float = 0.65
    INCONCLUSIVE_LOW_THRESHOLD: float = 0.35
    MIN_FACE_CONFIDENCE: float = 0.50

    # Security & limits
    MAX_IMAGE_SIZE_MB: int = 15
    MAX_VIDEO_SIZE_MB: int = 100
    MAX_IMAGE_DIMENSION: int = 6000
    MAX_VIDEO_DURATION_SEC: int = 90
    MAX_VIDEO_FRAMES_ANALYSED: int = 24
    DEFAULT_VIDEO_FRAME_INTERVAL: int = 15
    VIDEO_PROCESSING_TIMEOUT_SEC: int = 120
    PERSIST_RAW_UPLOADS: bool = False

    DATABASE_URL: str = f"sqlite:///{DATA_DIR / 'neuronex.db'}"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def max_image_bytes(self) -> int:
        return self.MAX_IMAGE_SIZE_MB * 1024 * 1024

    @property
    def max_video_bytes(self) -> int:
        return self.MAX_VIDEO_SIZE_MB * 1024 * 1024


settings = Settings()

PROBABILISTIC_DISCLAIMER = (
    "IMPORTANT: AI deepfake detection is probabilistic and cannot guarantee media authenticity "
    "or prove manipulation. Model confidence scores reflect the classifier's softmax output "
    "on its learned feature space and MUST NOT be interpreted as the calibrated probability "
    "that a media file is genuinely real or fake. Visual attention heatmaps highlight regions "
    "that influenced the model's prediction and are NOT definitive proof of tampering. "
    "This platform analyses visual streams only — audio streams are NOT analysed."
)
