from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import (
    routes_agents,
    routes_analysis,
    routes_dashboard,
    routes_demos,
    routes_evaluation,
    routes_reports,
)
from .config import settings
from .database import init_db
from .services.model_manager import model_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("neuronex.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing SQLite database...")
    init_db()
    logger.info("Warming up deepfake detection model (%s)...", settings.DEEPFAKE_MODEL_ID)
    try:
        model_manager.ensure_loaded()
    except Exception as exc:
        logger.warning("Startup model warm-up deferred: %s", exc)
    yield
    logger.info("Shutting down NEURONEX DEEPTRACE AI backend.")


app = FastAPI(
    title="NEURONEX DEEPTRACE AI API",
    description=(
        "AI-Powered Deepfake Detection and Media Authenticity Intelligence platform "
        "by Team NeuroNex, Department of AI & Data Science — AGENTIX 2K26."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(routes_analysis.router)
app.include_router(routes_dashboard.router)
app.include_router(routes_reports.router)
app.include_router(routes_agents.router)
app.include_router(routes_demos.router)
app.include_router(routes_evaluation.router)


@app.get("/")
def root():
    return {
        "product": "NEURONEX DEEPTRACE AI",
        "tagline": "SEE BEYOND THE REAL.",
        "team": "NeuroNex",
        "event": "AGENTIX 2K26",
        "docs": "/docs",
        "health": "/api/health",
    }
