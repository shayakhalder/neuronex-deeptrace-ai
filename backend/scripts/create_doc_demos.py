"""
Generates two clearly labelled synthetic document demo samples for the
AGENTIX 2K26 Document Verification Lab:
  1. doc_demo_clean.pdf     : Clean single-revision ReportLab PDF certificate
  2. doc_demo_tampered.jpg  : Controlled splicing test (altered total + stamp + EXIF editor tag)
"""
import io
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

OUT_DIRS = [
    Path(__file__).resolve().parent.parent / "data" / "demos",
    Path(__file__).resolve().parent.parent.parent / "frontend" / "public" / "browser-assets" / "demos",
]


def _font(size: int, bold: bool = False):
    cands = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for p in cands:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def make_clean_pdf(path: Path):
    c = canvas.Canvas(str(path), pagesize=letter)
    c.setTitle("AGENTIX 2K26 Participation Certificate (Clean Sample)")
    c.setAuthor("NEURONEX Demo Generator")
    c.setCreator("ReportLab PDF Library")
    c.setSubject("Clean synthetic control document for forensic verification demo")

    w, h = letter
    # Background & clean border
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.rect(0, 0, w, h, fill=1, stroke=0)
    c.setStrokeColor(colors.HexColor("#0F172A"))
    c.setLineWidth(4)
    c.rect(36, 36, w - 72, h - 72, fill=0, stroke=1)
    c.setStrokeColor(colors.HexColor("#0284C7"))
    c.setLineWidth(1.5)
    c.rect(48, 48, w - 96, h - 96, fill=0, stroke=1)

    c.setFillColor(colors.HexColor("#0284C7"))
    c.setFont("Helvetica-Bold", 14)
    c.drawCentredString(w / 2, h - 120, "DEPARTMENT OF ARTIFICIAL INTELLIGENCE & DATA SCIENCE")

    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont("Helvetica-Bold", 34)
    c.drawCentredString(w / 2, h - 190, "CERTIFICATE OF PARTICIPATION")

    c.setFont("Helvetica", 15)
    c.setFillColor(colors.HexColor("#334155"))
    c.drawCentredString(w / 2, h - 255, "This synthetic sample certificate confirms that")

    c.setFont("Helvetica-Bold", 26)
    c.setFillColor(colors.HexColor("#0F172A"))
    c.drawCentredString(w / 2, h - 310, "TEAM NEURONEX (SAMPLE)")

    c.setFont("Helvetica", 14)
    c.setFillColor(colors.HexColor("#334155"))
    c.drawCentredString(w / 2, h - 365, "presented NEURONEX DEEPTRACE AI at AGENTIX 2K26.")

    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setLineWidth(1)
    c.line(120, 175, 270, 175)
    c.line(w - 270, 175, w - 120, 175)
    c.setFont("Helvetica", 11)
    c.setFillColor(colors.HexColor("#475569"))
    c.drawCentredString(195, 155, "Date: 30 Dec 2026")
    c.drawCentredString(w - 195, 155, "Ref: NX-CONTROL-001")

    c.setFont("Helvetica-Oblique", 9)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawCentredString(w / 2, 78, "SYNTHETIC UNMODIFIED CONTROL DOCUMENT FOR TESTING — NOT AN OFFICIAL CERTIFICATE")
    c.save()


def make_tampered_image(path: Path):
    w, h = 900, 620
    # Base clean invoice rendered with natural slight scan noise
    base = Image.new("RGB", (w, h), (244, 245, 247))
    d = ImageDraw.Draw(base)
    d.rectangle([28, 28, w - 28, h - 28], outline=(30, 41, 59), width=3)
    d.rectangle([28, 28, w - 28, 118], fill=(15, 23, 42))
    d.text((54, 52), "SAMPLE TAX INVOICE — CONTROLLED TEST", font=_font(26, True), fill=(255, 255, 255))
    d.text((54, 88), "Invoice #: INV-2026-8841   |   Date: 2026-12-28   |   Synthetic Demo Document", font=_font(14), fill=(148, 163, 184))

    rows = [
        ("Item Description", "Qty", "Unit Price", "Amount"),
        ("Cloud Research Compute (CPU)", "2", "$ 150.00", "$ 300.00"),
        ("Dataset Storage Bucket", "1", "$ 75.00", "$ 75.00"),
        ("Exhibition Poster Print", "4", "$ 25.00", "$ 100.00"),
        ("Subtotal", "", "", "$ 475.00"),
        ("TOTAL DUE", "", "", "$ 475.00"),
    ]
    y = 160
    for idx, (a, b, c_txt, amt) in enumerate(rows):
        if idx == 0:
            d.rectangle([50, y - 6, w - 50, y + 32], fill=(226, 232, 240))
        if idx == len(rows) - 1:
            d.line([(50, y - 10), (w - 50, y - 10)], fill=(30, 41, 59), width=2)
        fnt = _font(18 if idx in (0, len(rows) - 1) else 16, bold=idx in (0, len(rows) - 1))
        d.text((64, y), a, font=fnt, fill=(15, 23, 42))
        d.text((500, y), b, font=fnt, fill=(51, 65, 85))
        d.text((590, y), c_txt, font=fnt, fill=(51, 65, 85))
        d.text((725, y), amt, font=fnt, fill=(15, 23, 42))
        y += 52

    d.text((54, h - 72), "NOTE: Controlled synthetic tampering sample (altered total + pasted stamp).", font=_font(13), fill=(100, 116, 139))

    # Re-compress base heavily (simulates older original scan)
    buf = io.BytesIO()
    base.save(buf, format="JPEG", quality=58)
    buf.seek(0)
    recomp = Image.open(buf).convert("RGB")
    arr = np.array(recomp, dtype=np.int16)

    # Now splice a freshly edited high-contrast/sharp altered total patch + fake APPROVED stamp!
    # Also introduce slight off-white background & subtle high-freq noise mismatch
    patch_total = Image.new("RGB", (175, 48), (255, 255, 255))
    pd = ImageDraw.Draw(patch_total)
    pd.text((12, 10), "$ 9,475.00", font=_font(24, True), fill=(185, 28, 28))
    p_arr = np.array(patch_total, dtype=np.int16)
    rng = np.random.default_rng(7)
    p_arr = np.clip(p_arr + rng.integers(-6, 7, size=p_arr.shape), 0, 255)
    arr[410:458, 710:885] = p_arr

    stamp = Image.new("RGB", (210, 74), (254, 242, 242))
    sd = ImageDraw.Draw(stamp)
    sd.rectangle([4, 4, 206, 70], outline=(220, 38, 38), width=4)
    sd.text((28, 20), "APPROVED", font=_font(28, True), fill=(220, 38, 38))
    s_arr = np.array(stamp, dtype=np.int16)
    s_arr = np.clip(s_arr + rng.integers(-8, 9, size=s_arr.shape), 0, 255)
    arr[480:554, 520:730] = s_arr

    final_img = Image.fromarray(arr.astype(np.uint8))

    # Attach authentic editing software EXIF tag (tag 0x0131 = Software)
    exif = final_img.getexif()
    exif[0x0131] = "Adobe Photoshop 25.0 (Synthetic Tampering Test)"
    exif[0x0132] = "2026:12:29 14:22:08"
    final_img.save(path, format="JPEG", quality=96, exif=exif)


def main():
    for d in OUT_DIRS:
        d.mkdir(parents=True, exist_ok=True)
        make_clean_pdf(d / "doc_demo_clean.pdf")
        make_tampered_image(d / "doc_demo_tampered.jpg")
        print("Created document demos in:", d)


if __name__ == "__main__":
    main()
