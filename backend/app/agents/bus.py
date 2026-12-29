import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class MessageEnvelope:
    """Structured inter-agent message recorded for real execution auditability."""
    sender: str
    recipient: str
    message_type: str
    payload: Dict[str, Any]
    message_id: str = field(default_factory=lambda: f"msg_{uuid.uuid4().hex[:12]}")
    timestamp: str = field(default_factory=_now_iso)
    confidence: Optional[float] = None
    flags: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "message_id": self.message_id,
            "sender": self.sender,
            "recipient": self.recipient,
            "message_type": self.message_type,
            "timestamp": self.timestamp,
            "confidence": self.confidence,
            "flags": self.flags,
            "payload": self.payload,
        }


@dataclass
class AgentStepRecord:
    agent_name: str
    agent_role: str
    step_order: int
    status: str  # completed | warning | failed | skipped
    duration_ms: float
    summary_text: str
    input_summary: Dict[str, Any]
    output_summary: Dict[str, Any]
    envelope: MessageEnvelope
    started_at: datetime
    completed_at: datetime
