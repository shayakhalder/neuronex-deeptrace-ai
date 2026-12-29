import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import DEMOS_DIR


def load_demo_manifest() -> Dict[str, Any]:
    manifest_path = DEMOS_DIR / "manifest.json"
    if not manifest_path.exists():
        return {"demos": [], "note": "Demo assets have not been generated yet. Run backend/scripts/create_demo_assets.py."}
    with open(manifest_path, "r", encoding="utf-8") as f:
        return json.load(f)


def list_demos() -> List[Dict[str, Any]]:
    data = load_demo_manifest()
    out = []
    for d in data.get("demos", []):
        p = DEMOS_DIR / d["filename"]
        out.append({
            **d,
            "available": p.exists(),
            "file_size_bytes": p.stat().st_size if p.exists() else 0,
            "preview_url": f"/api/demos/{d['id']}/media" if p.exists() else None,
        })
    return out


def get_demo_entry(demo_id: str) -> Optional[Dict[str, Any]]:
    for d in load_demo_manifest().get("demos", []):
        if d.get("id") == demo_id:
            p = DEMOS_DIR / d["filename"]
            if p.exists():
                return {**d, "path": p}
    return None
