import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..config import ARTIFACTS_DIR
from ..database import GeneratedReport, MediaAnalysis, get_db
from ..services.pdf_report import generate_pdf_report

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("")
def list_reports(db: Session = Depends(get_db)):
    rows = db.query(GeneratedReport).order_by(GeneratedReport.generated_at.desc()).all()
    out = []
    for r in rows:
        a = r.analysis
        res = a.result if a else None
        out.append({
            "id": r.id,
            "analysis_id": r.analysis_id,
            "report_filename": r.report_filename,
            "report_size_bytes": r.report_size_bytes,
            "sha256_hash": r.sha256_hash,
            "generated_at": r.generated_at.isoformat() if r.generated_at else "",
            "download_url": f"/api/reports/{r.id}/download",
            "original_filename": a.original_filename if a else "unknown",
            "media_type": a.media_type if a else "unknown",
            "assessment_category": res.assessment_category if res else "N/A",
            "manipulation_score": res.manipulation_score if res else None,
        })
    return out


@router.post("/{analysis_id}/generate")
def create_report(analysis_id: str, db: Session = Depends(get_db)):
    analysis = db.query(MediaAnalysis).filter(MediaAnalysis.id == analysis_id).first()
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    if not analysis.result:
        raise HTTPException(status_code=400, detail="Analysis has no completed detection result.")

    report_path, filename, size_bytes, sha256_hash = generate_pdf_report(analysis)
    existing = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.analysis_id == analysis_id)
        .first()
    )
    if existing:
        existing.report_filename = filename
        existing.report_path = report_path.name
        existing.report_size_bytes = size_bytes
        existing.sha256_hash = sha256_hash
        db.commit()
        db.refresh(existing)
        rep = existing
    else:
        rep = GeneratedReport(
            id=f"rpt_{uuid.uuid4().hex[:12]}",
            analysis_id=analysis_id,
            report_filename=filename,
            report_path=report_path.name,
            report_size_bytes=size_bytes,
            sha256_hash=sha256_hash,
        )
        db.add(rep)
        db.commit()
        db.refresh(rep)

    return {
        "id": rep.id,
        "analysis_id": rep.analysis_id,
        "report_filename": rep.report_filename,
        "report_size_bytes": rep.report_size_bytes,
        "sha256_hash": rep.sha256_hash,
        "generated_at": rep.generated_at.isoformat() if rep.generated_at else "",
        "download_url": f"/api/reports/{rep.id}/download",
    }


@router.get("/{report_id}/download")
def download_report(report_id: str, db: Session = Depends(get_db)):
    rep = db.query(GeneratedReport).filter(GeneratedReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found.")
    file_path = (ARTIFACTS_DIR / rep.analysis_id / rep.report_path).resolve()
    if ARTIFACTS_DIR.resolve() not in file_path.parents or not file_path.exists():
        raise HTTPException(status_code=404, detail="Report PDF file is missing on disk.")
    return FileResponse(
        path=file_path,
        media_type="application/pdf",
        filename=rep.report_filename,
    )
