from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

from .config import settings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


class User(Base):
    """Schema ready for optional authentication (not enabled by default for open exhibition mode)."""
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), default="researcher", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class MediaAnalysis(Base):
    __tablename__ = "media_analyses"

    id = Column(String(64), primary_key=True, index=True)  # UUID
    original_filename = Column(String(255), nullable=False)
    media_type = Column(String(20), nullable=False, index=True)  # 'image' | 'video'
    mime_type = Column(String(100), nullable=True)
    file_hash_sha256 = Column(String(64), nullable=False, index=True)
    file_size_bytes = Column(Integer, nullable=False)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    duration_sec = Column(Float, nullable=True)
    fps = Column(Float, nullable=True)
    total_video_frames = Column(Integer, nullable=True)
    frame_interval_used = Column(Integer, nullable=True)
    has_audio_track = Column(Boolean, default=False, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    demo_id = Column(String(64), nullable=True)
    raw_media_retained = Column(Boolean, default=False, nullable=False)
    status = Column(String(30), default="completed", nullable=False)  # processing|completed|failed
    error_message = Column(Text, nullable=True)
    analysis_duration_ms = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    result = relationship("DetectionResult", back_populates="analysis", uselist=False, cascade="all, delete-orphan")
    frames = relationship("FrameAnalysis", back_populates="analysis", cascade="all, delete-orphan", order_by="FrameAnalysis.frame_index")
    agent_logs = relationship("AgentExecutionLog", back_populates="analysis", cascade="all, delete-orphan", order_by="AgentExecutionLog.step_order")
    reports = relationship("GeneratedReport", back_populates="analysis", cascade="all, delete-orphan")


class DetectionResult(Base):
    __tablename__ = "detection_results"

    id = Column(Integer, primary_key=True, index=True)
    analysis_id = Column(String(64), ForeignKey("media_analyses.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    assessment_category = Column(String(80), nullable=False, index=True)
    model_id = Column(String(255), nullable=False)
    model_architecture = Column(String(120), nullable=True)
    model_mode = Column(String(40), nullable=False)  # pretrained_live | demonstration_unavailable
    inference_device = Column(String(32), nullable=True)
    predicted_label = Column(String(80), nullable=True)
    manipulation_score = Column(Float, nullable=True)  # 0.0 - 1.0 raw softmax for fake/deepfake class
    model_confidence = Column(Float, nullable=True)    # max softmax probability (NOT true probability!)
    raw_scores_json = Column(Text, nullable=True)
    faces_detected = Column(Integer, default=0, nullable=False)
    frames_analysed = Column(Integer, default=1, nullable=False)
    suspicious_frames_count = Column(Integer, default=0, nullable=False)
    explanation_method = Column(String(120), nullable=True)

    # Relative artifact filenames served safely via /api/artifacts/{analysis_id}/{filename}
    original_preview_path = Column(String(255), nullable=True)
    annotated_preview_path = Column(String(255), nullable=True)
    heatmap_artifact_path = Column(String(255), nullable=True)
    overlay_artifact_path = Column(String(255), nullable=True)
    ela_artifact_path = Column(String(255), nullable=True)
    fft_artifact_path = Column(String(255), nullable=True)

    metadata_findings_json = Column(Text, nullable=True)
    forensic_metrics_json = Column(Text, nullable=True)
    verification_json = Column(Text, nullable=True)
    report_summary_json = Column(Text, nullable=True)
    explanation_text = Column(Text, nullable=True)
    disclaimer_text = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    analysis = relationship("MediaAnalysis", back_populates="result")


class FrameAnalysis(Base):
    __tablename__ = "frame_analyses"

    id = Column(Integer, primary_key=True, index=True)
    analysis_id = Column(String(64), ForeignKey("media_analyses.id", ondelete="CASCADE"), nullable=False, index=True)
    frame_index = Column(Integer, nullable=False)
    timestamp_sec = Column(Float, nullable=False)
    faces_detected = Column(Integer, default=0, nullable=False)
    face_boxes_json = Column(Text, nullable=True)
    predicted_label = Column(String(80), nullable=True)
    manipulation_score = Column(Float, nullable=True)
    model_confidence = Column(Float, nullable=True)
    is_suspicious = Column(Boolean, default=False, nullable=False)
    blur_score = Column(Float, nullable=True)
    frame_artifact_path = Column(String(255), nullable=True)
    heatmap_artifact_path = Column(String(255), nullable=True)
    details_json = Column(Text, nullable=True)

    analysis = relationship("MediaAnalysis", back_populates="frames")


class AgentExecutionLog(Base):
    __tablename__ = "agent_execution_logs"

    id = Column(Integer, primary_key=True, index=True)
    analysis_id = Column(String(64), ForeignKey("media_analyses.id", ondelete="CASCADE"), nullable=False, index=True)
    agent_name = Column(String(80), nullable=False, index=True)
    agent_role = Column(String(120), nullable=False)
    step_order = Column(Integer, nullable=False)
    status = Column(String(30), nullable=False)  # completed | warning | failed | skipped
    duration_ms = Column(Float, default=0.0, nullable=False)
    summary_text = Column(Text, nullable=True)
    input_summary_json = Column(Text, nullable=True)
    output_summary_json = Column(Text, nullable=True)
    message_envelope_json = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    analysis = relationship("MediaAnalysis", back_populates="agent_logs")


class GeneratedReport(Base):
    __tablename__ = "generated_reports"

    id = Column(String(64), primary_key=True, index=True)
    analysis_id = Column(String(64), ForeignKey("media_analyses.id", ondelete="CASCADE"), nullable=False, index=True)
    report_filename = Column(String(255), nullable=False)
    report_path = Column(String(255), nullable=False)
    report_size_bytes = Column(Integer, nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    generated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    analysis = relationship("MediaAnalysis", back_populates="reports")


def init_db() -> None:
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
