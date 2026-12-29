from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class AgentLogOut(BaseModel):
    id: int
    agent_name: str
    agent_role: str
    step_order: int
    status: str
    duration_ms: float
    summary_text: Optional[str] = None
    input_summary: Dict[str, Any] = {}
    output_summary: Dict[str, Any] = {}
    message_envelope: Dict[str, Any] = {}
    started_at: str
    completed_at: str


class FrameAnalysisOut(BaseModel):
    frame_index: int
    timestamp_sec: float
    faces_detected: int
    face_boxes: List[Dict[str, Any]] = []
    predicted_label: Optional[str] = None
    manipulation_score: Optional[float] = None
    model_confidence: Optional[float] = None
    is_suspicious: bool = False
    blur_score: Optional[float] = None
    frame_artifact_url: Optional[str] = None
    heatmap_artifact_url: Optional[str] = None
    details: Dict[str, Any] = {}


class DetectionResultOut(BaseModel):
    assessment_category: str
    model_id: str
    model_architecture: Optional[str] = None
    model_mode: str
    inference_device: Optional[str] = None
    predicted_label: Optional[str] = None
    manipulation_score: Optional[float] = None
    model_confidence: Optional[float] = None
    raw_scores: Dict[str, float] = {}
    faces_detected: int = 0
    frames_analysed: int = 1
    suspicious_frames_count: int = 0
    explanation_method: Optional[str] = None
    original_preview_url: Optional[str] = None
    annotated_preview_url: Optional[str] = None
    heatmap_artifact_url: Optional[str] = None
    overlay_artifact_url: Optional[str] = None
    ela_artifact_url: Optional[str] = None
    fft_artifact_url: Optional[str] = None
    metadata_findings: Dict[str, Any] = {}
    forensic_metrics: Dict[str, Any] = {}
    verification: Dict[str, Any] = {}
    report_summary: Dict[str, Any] = {}
    explanation_text: Optional[str] = None
    disclaimer_text: str


class AnalysisDetailOut(BaseModel):
    id: str
    original_filename: str
    media_type: str
    mime_type: Optional[str] = None
    file_hash_sha256: str
    file_size_bytes: int
    width: Optional[int] = None
    height: Optional[int] = None
    duration_sec: Optional[float] = None
    fps: Optional[float] = None
    total_video_frames: Optional[int] = None
    frame_interval_used: Optional[int] = None
    has_audio_track: bool = False
    is_demo: bool = False
    demo_id: Optional[str] = None
    raw_media_retained: bool = False
    status: str
    error_message: Optional[str] = None
    analysis_duration_ms: float
    created_at: str
    result: Optional[DetectionResultOut] = None
    frames: List[FrameAnalysisOut] = []
    agent_logs: List[AgentLogOut] = []
    reports: List[Dict[str, Any]] = []


class AnalysisSummaryOut(BaseModel):
    id: str
    original_filename: str
    media_type: str
    is_demo: bool
    assessment_category: str
    predicted_label: Optional[str] = None
    manipulation_score: Optional[float] = None
    model_confidence: Optional[float] = None
    model_mode: str
    faces_detected: int
    frames_analysed: int
    suspicious_frames_count: int
    analysis_duration_ms: float
    original_preview_url: Optional[str] = None
    created_at: str
