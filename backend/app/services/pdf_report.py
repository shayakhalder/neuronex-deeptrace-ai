import hashlib
import json
from pathlib import Path
from typing import Tuple

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    HRFlowable,
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from ..config import ARTIFACTS_DIR
from ..database import MediaAnalysis


NAVY = colors.HexColor("#0A1026")
CYAN = colors.HexColor("#00A3C4")
VIOLET = colors.HexColor("#6D4AFF")
SLATE = colors.HexColor("#334155")
MUTED = colors.HexColor("#64748B")
BG_LIGHT = colors.HexColor("#F1F5F9")
BORDER = colors.HexColor("#CBD5E1")
WARN_BG = colors.HexColor("#FEF3C7")
WARN_BORDER = colors.HexColor("#D97706")


def generate_pdf_report(analysis: MediaAnalysis) -> Tuple[Path, str, int, str]:
    """Generate a formal scientific PDF analysis report using ReportLab."""
    art_dir = ARTIFACTS_DIR / analysis.id
    art_dir.mkdir(parents=True, exist_ok=True)
    report_filename = f"NEURONEX_DEEPTRACE_Report_{analysis.id}.pdf"
    report_path = art_dir / report_filename

    doc = SimpleDocTemplate(
        str(report_path),
        pagesize=A4,
        rightMargin=1.8 * cm,
        leftMargin=1.8 * cm,
        topMargin=1.6 * cm,
        bottomMargin=1.6 * cm,
        title=f"NEURONEX DEEPTRACE AI Report - {analysis.id}",
        author="NEURONEX DEEPTRACE AI | Team NeuroNex | AGENTIX 2K26",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "Title", parent=styles["Heading1"], fontSize=18, textColor=NAVY, spaceAfter=4, leading=22
    )
    subtitle_style = ParagraphStyle(
        "Subtitle", parent=styles["Normal"], fontSize=9.5, textColor=CYAN, spaceAfter=10
    )
    h2 = ParagraphStyle(
        "H2", parent=styles["Heading2"], fontSize=12.5, textColor=NAVY, spaceBefore=12, spaceAfter=5
    )
    body = ParagraphStyle(
        "Body", parent=styles["Normal"], fontSize=9, textColor=SLATE, leading=13, spaceAfter=4
    )
    small = ParagraphStyle(
        "Small", parent=styles["Normal"], fontSize=7.8, textColor=MUTED, leading=10.5
    )

    res = analysis.result
    story = []

    # Header Banner
    banner_tbl = Table(
        [[
            Paragraph("<font color='#FFFFFF'><b>NEURONEX DEEPTRACE AI</b></font><br/><font color='#67E8F9' size='8'>SEE BEYOND THE REAL  |  AGENTIX 2K26  |  Dept. of AI &amp; Data Science</font>", styles["Normal"]),
            Paragraph(f"<font color='#CBD5E1' size='8'>Report ID: {analysis.id}<br/>Generated: {analysis.created_at.strftime('%Y-%m-%d %H:%M UTC')}</font>", ParagraphStyle("R", parent=styles["Normal"], alignment=2)),
        ]],
        colWidths=[11.4 * cm, 6.0 * cm],
    )
    banner_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 11),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 11),
        ("LEFTPADDING", (0, 0), (-1, -1), 12),
        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
    ]))
    story.append(banner_tbl)
    story.append(Spacer(1, 10))

    story.append(Paragraph("Media Authenticity Investigation Report", title_style))
    story.append(Paragraph(f"File: {analysis.original_filename}  |  Type: {analysis.media_type.upper()}  |  SHA-256: {analysis.file_hash_sha256[:20]}...", subtitle_style))

    # Assessment Summary Box
    if res:
        cat = res.assessment_category
        score_str = f"{res.manipulation_score*100:.1f}%" if res.manipulation_score is not None else "N/A"
        conf_str = f"{res.model_confidence*100:.1f}%" if res.model_confidence is not None else "N/A"
        if "Potentially" in cat:
            cat_color = colors.HexColor("#DC2626")
        elif "No manipulation" in cat:
            cat_color = colors.HexColor("#059669")
        else:
            cat_color = colors.HexColor("#D97706")

        summary_data = [
            ["Overall Assessment", cat],
            ["Model Classification / Mode", f"{res.predicted_label or 'N/A'}  ({res.model_mode})"],
            ["Model ID & Architecture", f"{res.model_id} ({res.model_architecture or 'N/A'})"],
            ["Manipulation Class Score (Softmax)", f"{score_str}  (NOT calibrated true probability)"],
            ["Model Softmax Confidence", conf_str],
            ["Faces Detected / Frames Analysed", f"{res.faces_detected} face(s)  |  {res.frames_analysed} frame(s)  ({res.suspicious_frames_count} flagged)"],
            ["Analysis Duration", f"{analysis.analysis_duration_ms:.0f} ms  (Device: {res.inference_device or 'cpu'})"],
        ]
        if analysis.media_type == "video":
            summary_data.append(["Video Stream Info", f"{analysis.width}x{analysis.height} | {analysis.fps} fps | {analysis.duration_sec}s | Audio track: {'Yes (NOT analysed)' if analysis.has_audio_track else 'No'}"])

        t = Table(summary_data, colWidths=[6.2 * cm, 11.2 * cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), BG_LIGHT),
            ("TEXTCOLOR", (0, 0), (0, -1), NAVY),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("TEXTCOLOR", (1, 0), (1, 0), cat_color),
            ("FONTNAME", (1, 0), (1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ]))
        story.append(t)
        story.append(Spacer(1, 8))

        # Disclaimer Box
        disc_tbl = Table([[Paragraph(f"<b>PROBABILISTIC NOTICE:</b> {res.disclaimer_text}", small)]], colWidths=[17.4 * cm])
        disc_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), WARN_BG),
            ("BOX", (0, 0), (-1, -1), 0.8, WARN_BORDER),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        story.append(disc_tbl)

        # Executive Summary
        report_sum = json.loads(res.report_summary_json or "{}")
        if report_sum.get("executive_summary"):
            story.append(Paragraph("1. Executive Summary", h2))
            story.append(Paragraph(report_sum["executive_summary"], body))

        # Visual Evidence Comparison (Original, Grad-CAM Overlay, ELA, FFT)
        img_cells = []
        cap_cells = []
        for label, fname in [
            ("Original / Peak Frame", res.annotated_preview_path or res.original_preview_path),
            ("Model Attention / Grad-CAM", res.overlay_artifact_path),
            ("Error Level Analysis (ELA)", res.ela_artifact_path),
        ]:
            if fname and (art_dir / fname).exists():
                try:
                    img_cells.append(RLImage(str(art_dir / fname), width=5.4 * cm, height=4.0 * cm, kind="proportional"))
                    cap_cells.append(Paragraph(f"<b>{label}</b>", ParagraphStyle("C", parent=small, alignment=1)))
                except Exception:
                    pass
        if img_cells:
            story.append(Paragraph("2. Visual Evidence & Model Explainability", h2))
            vis_tbl = Table([img_cells, cap_cells], colWidths=[5.8 * cm] * len(img_cells))
            vis_tbl.setStyle(TableStyle([
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("BOX", (0, 0), (-1, -1), 0.4, BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(vis_tbl)
            if res.explanation_text:
                story.append(Spacer(1, 3))
                story.append(Paragraph(res.explanation_text, small))

        # Forensic Metrics & Metadata
        metrics = json.loads(res.forensic_metrics_json or "{}")
        meta = json.loads(res.metadata_findings_json or "{}")
        story.append(Paragraph("3. Forensic Signal & Metadata Indicators", h2))
        f_rows = [
            ["Indicator", "Observed Value"],
            ["EXIF Metadata Present", "Yes" if meta.get("exif_present") else "No / Stripped"],
            ["Camera Make/Model Tag", "Present" if meta.get("camera_make_model_present") else "Not found"],
            ["Software / AI Tags", ", ".join(meta.get("software_or_ai_flags") or []) or "None observed"],
            ["ELA Mean / P95 Error", f"{metrics.get('ela_mean_error', 'N/A')} / {metrics.get('ela_p95_error', 'N/A')}"],
            ["ELA High-Error Pixel Ratio", f"{float(metrics.get('ela_high_error_ratio', 0))*100:.2f}%"],
            ["FFT High-to-Low Energy Ratio", str(metrics.get("fft_high_to_low_ratio", "N/A"))],
            ["Noise Grid CV / Face-BG Ratio", f"{metrics.get('noise_grid_cv', 'N/A')} / {metrics.get('face_to_background_noise_ratio', 'N/A')}"],
            ["Forensic Anomaly Level", str(metrics.get("anomaly_level", "N/A")).upper()],
        ]
        ft = Table(f_rows, colWidths=[6.5 * cm, 10.9 * cm])
        ft.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
            ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(ft)

        # Multi-Agent Execution Log
        if analysis.agent_logs:
            story.append(Paragraph("4. Multi-Agent Pipeline Execution Trace", h2))
            a_rows = [["Step", "Agent", "Status", "Time (ms)", "Summary"]]
            for lg in analysis.agent_logs:
                a_rows.append([
                    str(lg.step_order),
                    lg.agent_name,
                    lg.status.upper(),
                    f"{lg.duration_ms:.1f}",
                    Paragraph((lg.summary_text or "")[:180], small),
                ])
            at = Table(a_rows, colWidths=[1.0 * cm, 4.1 * cm, 2.0 * cm, 1.8 * cm, 8.5 * cm])
            at.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), VIOLET),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(at)

        # Limitations & Recommendations
        lims = report_sum.get("limitations") or []
        recs = report_sum.get("recommendations") or []
        if lims or recs:
            story.append(Paragraph("5. Limitations & Recommendations", h2))
            if lims:
                story.append(Paragraph("<b>Known Limitations:</b>", body))
                for item in lims:
                    story.append(Paragraph(f"• {item}", small))
            if recs:
                story.append(Spacer(1, 4))
                story.append(Paragraph("<b>Recommended Next Steps:</b>", body))
                for item in recs:
                    story.append(Paragraph(f"• {item}", small))

    # Footer
    story.append(Spacer(1, 14))
    story.append(HRFlowable(width="100%", thickness=0.6, color=BORDER))
    story.append(Spacer(1, 4))
    story.append(Paragraph(
        "NEURONEX DEEPTRACE AI  •  Team NeuroNex  •  Department of Artificial Intelligence & Data Science  •  AGENTIX 2K26  |  "
        "Raw uploaded media is automatically deleted after analysis unless explicitly retained.",
        small,
    ))

    doc.build(story)

    size_bytes = report_path.stat().st_size
    h = hashlib.sha256()
    with open(report_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return report_path, report_filename, size_bytes, h.hexdigest()
