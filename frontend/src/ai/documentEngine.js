import { jsPDF } from 'jspdf';
import { getClassifier } from './browserEngine';

const EDITOR_KEYWORDS = [
  'photoshop', 'canva', 'gimp', 'ilovepdf', 'sejda', 'pdfescape', 'foxit',
  'nitro', 'smallpdf', 'figma', 'illustrator', 'lightroom', 'inkscape',
  'midjourney', 'firefly', 'stable diffusion', 'dall-e', 'dalle', 'flux',
  'comfyui', 'adobe acrobat', 'coreldraw', 'affinity', 'paint.net', 'wps',
];

const DISCLAIMER =
  'IMPORTANT: Automated document forensics provides probabilistic technical indicators only. ' +
  'It does NOT verify documents against government, university, bank, or issuer registries (e.g., Aadhaar, Passport, PAN, DigiLocker). ' +
  'Always confirm authenticity with the original issuing authority before taking legal or financial action.';

function uid(prefix = 'doc') {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-5)}`;
}

async function sha256Hex(buffer) {
  try {
    const hash = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return 'unavailable';
  }
}

function makeLog(step, name, role, status, ms, summary, msgType, recipient, payload, flags = []) {
  const now = new Date().toISOString();
  return {
    id: Math.floor(Math.random() * 1e9),
    agent_name: name,
    agent_role: role,
    step_order: step,
    status,
    duration_ms: Number(ms.toFixed(1)),
    summary_text: summary,
    output_summary: payload,
    message_envelope: {
      message_id: uid('dmsg'),
      sender: name,
      recipient,
      message_type: msgType,
      timestamp: now,
      flags,
      payload,
    },
    started_at: now,
    completed_at: now,
  };
}

function detectMagic(bytes) {
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-') return 'pdf';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  return 'unknown';
}

/** Lightweight JPEG APP1 EXIF string scanner for Software/Make/Model/DateTime tags */
function parseJpegExifStrings(bytes) {
  const found = {};
  const tagMap = {
    0x010f: 'Make',
    0x0110: 'Model',
    0x0131: 'Software',
    0x0132: 'DateTime',
    0x013b: 'Artist',
    0x8298: 'Copyright',
    0x010e: 'ImageDescription',
  };
  try {
    let i = 2;
    while (i + 4 < bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1];
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker === 0xe1 && len > 10) {
        const hdr = String.fromCharCode(...bytes.slice(i + 4, i + 10));
        if (hdr === 'Exif\0\0') {
          const tiffStart = i + 10;
          const little = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
          const dv = new DataView(bytes.buffer, bytes.byteOffset + tiffStart, Math.min(len - 8, bytes.length - tiffStart));
          const ifdOffset = dv.getUint32(4, little);
          if (ifdOffset + 2 <= dv.byteLength) {
            const count = dv.getUint16(ifdOffset, little);
            for (let e = 0; e < Math.min(count, 40); e++) {
              const eo = ifdOffset + 2 + e * 12;
              if (eo + 12 > dv.byteLength) break;
              const tag = dv.getUint16(eo, little);
              const type = dv.getUint16(eo + 2, little);
              const num = dv.getUint32(eo + 4, little);
              if (tagMap[tag] && type === 2 && num > 0 && num < 256) {
                const valOff = num <= 4 ? eo + 8 : dv.getUint32(eo + 8, little);
                if (valOff + num <= dv.byteLength) {
                  const str = new TextDecoder('utf-8', { fatal: false })
                    .decode(new Uint8Array(dv.buffer, dv.byteOffset + valOff, num))
                    .replace(/\0+$/, '')
                    .trim();
                  if (str) found[tagMap[tag]] = str;
                }
              }
            }
          }
        }
        break;
      }
      if (len < 2) break;
      i += 2 + len;
    }
  } catch {
    // non-fatal
  }
  return found;
}

/** Parse PDF binary markers (revisions, annotations, embedded JS, Info dates/software) */
function inspectPdfBinary(bytes) {
  const txt = new TextDecoder('latin1').decode(bytes);
  const eofMatches = txt.match(/%%EOF/g) || [];
  const imageObjs = txt.match(/\/Subtype\s*\/Image/g) || [];
  const annots = txt.match(/\/Annots\b/g) || [];
  const jsHits = txt.match(/\/(JavaScript|JS)\b/g) || [];
  const encryptHits = txt.match(/\/Encrypt\b/g) || [];

  const grab = (key) => {
    const re = new RegExp(`\\/${key}\\s*\\(([^)]{1,200})\\)`);
    const m = txt.match(re);
    return m ? m[1].replace(/\\([()\\])/g, '$1').trim() : null;
  };

  const fields = {};
  for (const k of ['Title', 'Author', 'Subject', 'Creator', 'Producer', 'CreationDate', 'ModDate']) {
    const v = grab(k);
    if (v) fields[k] = v;
  }

  return {
    eof_count: eofMatches.length,
    incremental_edits_detected: eofMatches.length > 1,
    embedded_images_count: imageObjs.length,
    annotation_refs: annots.length,
    javascript_refs: jsHits.length,
    encrypted_flag: encryptHits.length > 0,
    info_fields: fields,
  };
}

function parsePdfDate(s) {
  if (!s) return null;
  const m = String(s).match(/D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
}

function findEditorFlags(obj) {
  const hits = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const low = String(v).toLowerCase();
    for (const kw of EDITOR_KEYWORDS) {
      if (low.includes(kw)) {
        hits.push(`${k}: '${v}' (matched '${kw}')`);
        break;
      }
    }
  }
  return hits;
}

function loadImageEl(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Could not decode document image.'));
    img.src = src;
  });
}

function inferno(t) {
  const v = Math.max(0, Math.min(1, t));
  return [
    Math.round(Math.min(255, 255 * Math.pow(v, 0.55) * 1.15)),
    Math.round(Math.min(255, 255 * Math.max(0, (v - 0.35) * 1.55))),
    Math.round(Math.min(255, 255 * (v < 0.5 ? v * 1.65 : (1 - v) * 1.55))),
  ];
}

function viridis(t) {
  const v = Math.max(0, Math.min(1, t));
  return [
    Math.round(255 * Math.max(0, Math.min(1, 0.27 + 0.7 * v * v))),
    Math.round(255 * Math.max(0, Math.min(1, 0.05 + 0.88 * Math.pow(v, 0.78)))),
    Math.round(255 * Math.max(0, Math.min(1, 0.33 + 0.55 * Math.sin(v * Math.PI * 0.9)))),
  ];
}

async function renderPdfPage1AndText(arrayBuffer) {
  const pdfjsLib = await import('pdfjs-dist');
  const workerUrlMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  let metaInfo = {};
  try {
    const md = await pdf.getMetadata();
    if (md?.info) {
      for (const [k, v] of Object.entries(md.info)) {
        if (v === null || v === undefined) continue;
        if (typeof v === 'object') {
          if (typeof v.name === 'string' && v.name.trim()) {
            metaInfo[k] = v.name.trim();
          }
          continue;
        }
        const s = String(v).trim();
        if (s && s !== '[object Object]') {
          metaInfo[k] = s.slice(0, 200);
        }
      }
    }
  } catch {
    // ignore
  }

  const page = await pdf.getPage(1);
  const vp0 = page.getViewport({ scale: 1 });
  const scale = Math.min(2.0, 960 / Math.max(vp0.width, vp0.height, 1));
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({ canvasContext: ctx, viewport: vp }).promise;

  let textLength = 0;
  const fontSet = new Set();
  let sampleText = '';
  try {
    const tc = await page.getTextContent();
    const parts = [];
    for (const it of tc.items || []) {
      if (it.str) {
        parts.push(it.str);
        textLength += it.str.trim().length;
      }
      if (it.fontName) fontSet.add(it.fontName);
    }
    sampleText = parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 320);
  } catch {
    // ignore
  }

  return {
    canvas,
    ctx,
    w: canvas.width,
    h: canvas.height,
    pageCount,
    metaInfo,
    textLength,
    fontsCount: fontSet.size,
    fonts: Array.from(fontSet).slice(0, 12),
    sampleText,
  };
}

async function runDocElaAndHotspots(canvas, ctx, w, h, { isVectorPdf = false } = {}) {
  const reUrl = canvas.toDataURL('image/jpeg', 0.9);
  const reImg = await loadImageEl(reUrl);
  const rc = document.createElement('canvas');
  rc.width = w;
  rc.height = h;
  const rctx = rc.getContext('2d', { willReadFrequently: true });
  rctx.drawImage(reImg, 0, 0, w, h);

  const orig = ctx.getImageData(0, 0, w, h).data;
  const comp = rctx.getImageData(0, 0, w, h).data;

  const elaCanvas = document.createElement('canvas');
  elaCanvas.width = w;
  elaCanvas.height = h;
  const ectx = elaCanvas.getContext('2d');
  const eImg = ectx.createImageData(w, h);

  const diffs = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < w * h; i++) {
    const err =
      (Math.abs(orig[i * 4] - comp[i * 4]) +
        Math.abs(orig[i * 4 + 1] - comp[i * 4 + 1]) +
        Math.abs(orig[i * 4 + 2] - comp[i * 4 + 2])) / 3;
    diffs[i] = err;
    sum += err;
    const [r, g, b] = inferno(Math.min(1, (err * 15) / 255));
    eImg.data[i * 4] = r;
    eImg.data[i * 4 + 1] = g;
    eImg.data[i * 4 + 2] = b;
    eImg.data[i * 4 + 3] = 255;
  }
  ectx.putImageData(eImg, 0, 0);

  const n = w * h;
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += (diffs[i] - mean) ** 2;
  const std = Math.sqrt(sq / n);

  // 8x8 regional ELA grid to localize tampered zones
  const cols = 8;
  const rows = 8;
  const bw = Math.floor(w / cols);
  const bh = Math.floor(h / rows);
  const cellMeans = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let cs = 0;
      let cnt = 0;
      for (let y = r * bh; y < (r + 1) * bh; y++) {
        for (let x = c * bw; x < (c + 1) * bw; x++) {
          cs += diffs[y * w + x];
          cnt++;
        }
      }
      cellMeans.push({ r, c, mean: cnt ? cs / cnt : 0 });
    }
  }
  const cMean = cellMeans.reduce((a, b) => a + b.mean, 0) / cellMeans.length;
  const cStd = Math.sqrt(cellMeans.reduce((a, b) => a + (b.mean - cMean) ** 2, 0) / cellMeans.length);
  // Vector-rendered PDF text naturally creates sharp JPEG ring errors around bold titles,
  // so use a stricter outlier threshold on native vector PDFs.
  const hotspotThr = isVectorPdf
    ? Math.max(4.8, cMean + 3.4 * cStd)
    : Math.max(1.25, cMean + 1.8 * cStd);
  const minAbs = isVectorPdf ? 4.8 : 1.3;
  const hotspots = cellMeans.filter((cell) => cell.mean > hotspotThr && cell.mean > minAbs);

  // Create annotated anomaly overlay on original document
  const ovCanvas = document.createElement('canvas');
  ovCanvas.width = w;
  ovCanvas.height = h;
  const octx = ovCanvas.getContext('2d');
  octx.drawImage(canvas, 0, 0);
  for (const hs of hotspots) {
    const x = hs.c * bw;
    const y = hs.r * bh;
    octx.fillStyle = 'rgba(244, 63, 94, 0.24)';
    octx.fillRect(x, y, bw, bh);
    octx.strokeStyle = 'rgba(244, 63, 94, 0.92)';
    octx.lineWidth = Math.max(2, Math.round(Math.min(w, h) / 260));
    octx.strokeRect(x, y, bw, bh);
  }

  return {
    elaDataUrl: elaCanvas.toDataURL('image/jpeg', 0.86),
    anomalyOverlayUrl: ovCanvas.toDataURL('image/jpeg', 0.88),
    metrics: {
      ela_mean_error: Number(mean.toFixed(3)),
      ela_std_error: Number(std.toFixed(3)),
      ela_grid_mean: Number(cMean.toFixed(3)),
      ela_grid_std: Number(cStd.toFixed(3)),
      hotspot_cells_count: hotspots.length,
      hotspot_ratio: Number((hotspots.length / cellMeans.length).toFixed(3)),
    },
    hotspots: hotspots.map((h_item) => ({
      row: h_item.r,
      col: h_item.c,
      x: h_item.c * bw,
      y: h_item.r * bh,
      w: bw,
      h: bh,
      error: Number(h_item.mean.toFixed(2)),
    })),
  };
}

function runLayoutEdgeNoiseAndCloneCheck(canvas, ctx, w, h) {
  const data = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const gray = new Float32Array(n);
  let brightCount = 0;
  let paperRSum = 0, paperGSum = 0, paperBSum = 0;
  const paperLum = [];

  for (let i = 0; i < n; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    if (lum >= 210) {
      brightCount++;
      paperRSum += r;
      paperGSum += g;
      paperBSum += b;
      if (paperLum.length < 20000) paperLum.push(lum);
    }
  }

  const edgeCanvas = document.createElement('canvas');
  edgeCanvas.width = w;
  edgeCanvas.height = h;
  const ectx = edgeCanvas.getContext('2d');
  const eImg = ectx.createImageData(w, h);
  const laps = new Float32Array(n);
  let lapSum = 0, lapSq = 0;
  const mags = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap = -4 * gray[idx] + gray[idx - 1] + gray[idx + 1] + gray[idx - w] + gray[idx + w];
      laps[idx] = Math.abs(lap);
      lapSum += lap;
      lapSq += lap * lap;
      const gx = -gray[idx - w - 1] + gray[idx - w + 1] - 2 * gray[idx - 1] + 2 * gray[idx + 1] - gray[idx + w - 1] + gray[idx + w + 1];
      const gy = -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1] + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
      mags[idx] = Math.hypot(gx, gy);
    }
  }
  const blurScore = Math.max(0, lapSq / n - (lapSum / n) ** 2);
  let maxM = 1e-3;
  for (let i = 0; i < n; i += 4) if (mags[i] > maxM) maxM = mags[i];
  for (let i = 0; i < n; i++) {
    const [r, g, b] = viridis(Math.min(1, mags[i] / (maxM * 0.65)));
    eImg.data[i * 4] = r;
    eImg.data[i * 4 + 1] = g;
    eImg.data[i * 4 + 2] = b;
    eImg.data[i * 4 + 3] = 255;
  }
  ectx.putImageData(eImg, 0, 0);

  // 8x8 noise residual CV
  const bw = Math.max(1, Math.floor(w / 8));
  const bh = Math.max(1, Math.floor(h / 8));
  const bVars = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      let s = 0, sq = 0, cnt = 0;
      for (let y = r * bh; y < Math.min(h, (r + 1) * bh); y++) {
        for (let x = c * bw; x < Math.min(w, (c + 1) * bw); x++) {
          const val = laps[y * w + x];
          s += val;
          sq += val * val;
          cnt++;
        }
      }
      if (cnt > 0) {
        const m = s / cnt;
        bVars.push(Math.max(0, sq / cnt - m * m));
      }
    }
  }
  const vMean = bVars.reduce((a, b) => a + b, 0) / Math.max(1, bVars.length);
  const vStd = Math.sqrt(bVars.reduce((a, b) => a + (b - vMean) ** 2, 0) / Math.max(1, bVars.length));
  const noiseCV = vStd / (vMean + 1e-6);

  // Lightweight block-hash copy-move clone detector (2D textured regions only — skips blank paper & straight border lines!)
  const patchSize = 24;
  const step = 12;
  const buckets = new Map();
  let clonedPairs = 0;
  for (let y = 0; y + patchSize <= h; y += step) {
    for (let x = 0; x + patchSize <= w; x += step) {
      const grid4 = [];
      let ps = 0, psq = 0;
      for (let dy = 0; dy < patchSize; dy += 6) {
        for (let dx = 0; dx < patchSize; dx += 6) {
          const val = gray[(y + dy) * w + (x + dx)];
          grid4.push(val);
          ps += val;
          psq += val * val;
        }
      }
      const pm = ps / 16;
      const pvar = psq / 16 - pm * pm;
      if (pvar < 500) continue;

      // Require non-trivial variation along BOTH rows and columns (rules out pure horizontal/vertical borders)
      let rowEnergy = 0;
      let colEnergy = 0;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          if (c < 3) rowEnergy += Math.abs(grid4[r * 4 + c + 1] - grid4[r * 4 + c]);
          if (r < 3) colEnergy += Math.abs(grid4[(r + 1) * 4 + c] - grid4[r * 4 + c]);
        }
      }
      if (rowEnergy < 260 || colEnergy < 260) continue;

      // Mean-centered coarse quantization detects copied texture robustly
      const key = grid4.map((v) => Math.round((v - pm) / 14)).join(',');
      const prev = buckets.get(key);
      if (prev) {
        if (Math.hypot(x - prev.x, y - prev.y) > patchSize * 2.0) {
          clonedPairs++;
        }
      } else {
        buckets.set(key, { x, y });
      }
    }
  }

  let paperSpread = 0;
  if (paperLum.length > 100) {
    const pm = paperLum.reduce((a, b) => a + b, 0) / paperLum.length;
    paperSpread = Math.sqrt(paperLum.reduce((a, b) => a + (b - pm) ** 2, 0) / paperLum.length);
  }
  const brightRatio = brightCount / n;

  return {
    edgeDataUrl: edgeCanvas.toDataURL('image/jpeg', 0.85),
    metrics: {
      sharpness_laplacian: Number(blurScore.toFixed(1)),
      noise_grid_cv: Number(noiseCV.toFixed(3)),
      bright_paper_ratio: Number(brightRatio.toFixed(3)),
      paper_luminance_spread: Number(paperSpread.toFixed(2)),
      duplicate_textured_patches: clonedPairs,
    },
  };
}

export async function analyzeDocument(fileOrBlob, filename, { runViT = true } = {}) {
  const tAll = performance.now();
  const ab = await fileOrBlob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const sha = await sha256Hex(ab);
  const magic = detectMagic(bytes);

  if (magic === 'unknown') {
    throw new Error('Unsupported document format. Please upload a valid PDF, JPG, JPEG, or PNG file.');
  }

  // ---- AGENT 1: DOCUMENT INTAKE & STRUCTURE AGENT ----
  const t1 = performance.now();
  let canvas, ctx, w, h;
  let pageCount = 1;
  let pdfStruct = null;
  let pdfTextInfo = null;
  let metadataFields = {};

  if (magic === 'pdf') {
    pdfStruct = inspectPdfBinary(bytes);
    const rendered = await renderPdfPage1AndText(ab);
    canvas = rendered.canvas;
    ctx = rendered.ctx;
    w = rendered.w;
    h = rendered.h;
    pageCount = rendered.pageCount;
    pdfTextInfo = {
      text_length: rendered.textLength,
      fonts_count: rendered.fontsCount,
      fonts: rendered.fonts,
      sample_text: rendered.sampleText,
      is_rasterized_image_pdf: rendered.textLength < 15,
    };
    metadataFields = { ...pdfStruct.info_fields, ...rendered.metaInfo };
  } else {
    const objUrl = URL.createObjectURL(fileOrBlob);
    try {
      const img = await loadImageEl(objUrl);
      const scale = Math.min(1, 960 / Math.max(img.naturalWidth, img.naturalHeight, 1));
      w = Math.max(32, Math.round(img.naturalWidth * scale));
      h = Math.max(32, Math.round(img.naturalHeight * scale));
      canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      if (magic === 'jpeg') {
        metadataFields = parseJpegExifStrings(bytes);
      }
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  const origPreviewUrl = canvas.toDataURL('image/jpeg', 0.88);
  const intakeFlags = [];
  if (pdfStruct?.incremental_edits_detected) intakeFlags.push(`pdf_incremental_updates:${pdfStruct.eof_count}`);
  if (pdfStruct?.javascript_refs > 0) intakeFlags.push('pdf_embedded_javascript');
  if (pdfStruct?.annotation_refs > 0) intakeFlags.push(`pdf_annotations:${pdfStruct.annotation_refs}`);

  const log1 = makeLog(
    1,
    'DOCUMENT INTAKE AGENT',
    'Format Validation & Binary Structure',
    intakeFlags.length ? 'warning' : 'completed',
    performance.now() - t1,
    magic === 'pdf'
      ? `Validated PDF (${pageCount} page(s), %%EOF revisions=${pdfStruct.eof_count}, embedded images=${pdfStruct.embedded_images_count}, annotations=${pdfStruct.annotation_refs}). Rendered page 1 (${w}×${h}px).`
      : `Validated ${magic.toUpperCase()} document image (${w}×${h}px). Extracted ${Object.keys(metadataFields).length} EXIF metadata tag(s).`,
    'DOCUMENT_INTAKE_COMPLETE',
    'ELA & LAYOUT AGENTS',
    { format: magic, width: w, height: h, page_count: pageCount, pdf_structure: pdfStruct, metadata_keys: Object.keys(metadataFields) },
    intakeFlags
  );

  // ---- AGENT 2: FORENSIC COMPRESSION & ELA AGENT ----
  const t2 = performance.now();
  const isVectorPdf = magic === 'pdf' && !pdfTextInfo?.is_rasterized_image_pdf;
  const ela = await runDocElaAndHotspots(canvas, ctx, w, h, { isVectorPdf });
  const elaFlags = [];
  if (ela.metrics.hotspot_cells_count >= (isVectorPdf ? 3 : 1)) {
    elaFlags.push(`localized_ela_hotspots:${ela.metrics.hotspot_cells_count}`);
  }
  const log2 = makeLog(
    2,
    'FORENSIC COMPRESSION AGENT',
    'JPEG Error Level Analysis & Hotspot Grid',
    elaFlags.length ? 'warning' : 'completed',
    performance.now() - t2,
    `Computed JPEG ELA (mean=${ela.metrics.ela_mean_error}, grid std=${ela.metrics.ela_grid_std}). Localized ${ela.metrics.hotspot_cells_count}/64 anomalous grid cell(s).` +
      (isVectorPdf ? ' (Vector-PDF tolerance applied.)' : ''),
    'ELA_ANALYSIS_COMPLETE',
    'VERIFICATION AGENT',
    { ...ela.metrics, is_vector_pdf: isVectorPdf, hotspots_count: ela.hotspots.length },
    elaFlags
  );

  // ---- AGENT 3: LAYOUT, EDGE & COPY-MOVE AGENT ----
  const t3 = performance.now();
  const layout = runLayoutEdgeNoiseAndCloneCheck(canvas, ctx, w, h);
  const layoutFlags = [];
  if (layout.metrics.noise_grid_cv > 1.35) layoutFlags.push(`noise_variance_mismatch:${layout.metrics.noise_grid_cv}`);
  if (layout.metrics.duplicate_textured_patches >= 5) layoutFlags.push(`copy_move_duplicates:${layout.metrics.duplicate_textured_patches}`);
  const log3 = makeLog(
    3,
    'LAYOUT & CLONE AGENT',
    'Edge Sharpness, Noise & Copy-Move Audit',
    layoutFlags.length ? 'warning' : 'completed',
    performance.now() - t3,
    `Mapped 2D Sobel edges (sharpness=${layout.metrics.sharpness_laplacian}), 8×8 noise CV=${layout.metrics.noise_grid_cv}, and detected ${layout.metrics.duplicate_textured_patches} repeated textured patch pair(s).`,
    'LAYOUT_CLONE_COMPLETE',
    'VERIFICATION AGENT',
    layout.metrics,
    layoutFlags
  );

  // ---- AGENT 4: TEXT & METADATA CONSISTENCY AGENT ----
  const t4 = performance.now();
  const editorHits = findEditorFlags(metadataFields);
  let dateMismatchDays = null;
  if (metadataFields.CreationDate && metadataFields.ModDate) {
    const cd = parsePdfDate(metadataFields.CreationDate);
    const md = parsePdfDate(metadataFields.ModDate);
    if (cd && md) {
      const diff = (md.getTime() - cd.getTime()) / (1000 * 60 * 60 * 24);
      dateMismatchDays = Number(diff.toFixed(2));
    }
  }
  const metaFlags = [];
  if (editorHits.length) metaFlags.push('editing_or_ai_software_tag');
  if (dateMismatchDays !== null && dateMismatchDays > 0.1) metaFlags.push(`mod_after_create_days:${dateMismatchDays}`);
  if (pdfTextInfo && pdfTextInfo.fonts_count >= 6) metaFlags.push(`excessive_mixed_fonts:${pdfTextInfo.fonts_count}`);
  if (pdfTextInfo?.is_rasterized_image_pdf) metaFlags.push('rasterized_no_selectable_text');

  const log4 = makeLog(
    4,
    'METADATA & TEXT AGENT',
    'Chronology, Software Tags & Font Check',
    editorHits.length || (dateMismatchDays !== null && dateMismatchDays > 0.1) ? 'warning' : 'completed',
    performance.now() - t4,
    editorHits.length
      ? `Flagged editing/generative software tag(s): ${editorHits.join('; ')}.`
      : `Inspected metadata (${Object.keys(metadataFields).length} fields). No editing/AI software tags matched.` +
        (pdfTextInfo ? ` Extracted ${pdfTextInfo.text_length} chars across ${pdfTextInfo.fonts_count} font(s).` : ''),
    'METADATA_CONSISTENCY_COMPLETE',
    'DOCUMENT AUDITOR AGENT',
    { metadata_fields: metadataFields, editor_flags: editorHits, date_mismatch_days: dateMismatchDays, pdf_text: pdfTextInfo },
    metaFlags
  );

  // ---- AGENT 5: AI VISUAL VERIFICATION AGENT ----
  const t5 = performance.now();
  let vitResult = null;
  if (runViT) {
    try {
      const clf = await getClassifier();
      const out = await clf(canvas.toDataURL('image/png'));
      const scores = {};
      let fakeP = 0;
      for (const it of out || []) {
        scores[it.label] = Number(Number(it.score).toFixed(4));
        if (String(it.label).toLowerCase().includes('fake')) fakeP += Number(it.score);
      }
      vitResult = {
        available: true,
        model_id: 'onnx-community/deepfake_vs_real_image_detection-ONNX',
        fake_score: Number(fakeP.toFixed(4)),
        raw_scores: scores,
        contextual_note: 'Experimental visual cue only — this ViT backbone is face-trained, so document verdicts weigh forensic signals primarily.',
      };
    } catch (err) {
      vitResult = { available: false, error: err.message };
    }
  }
  const log5 = makeLog(
    5,
    'AI VISUAL VERIFICATION AGENT',
    'Contextual ONNX ViT Screening',
    vitResult?.available ? 'completed' : 'warning',
    performance.now() - t5,
    vitResult?.available
      ? `Contextual ONNX ViT scan completed (synthetic visual score: ${(vitResult.fake_score * 100).toFixed(1)}%). Weighted cautiously because ViT is face-trained.`
      : 'Skipped or unavailable contextual ViT screening — verdict relies on deterministic forensic checks.',
    'VISUAL_AI_CHECK_COMPLETE',
    'DOCUMENT AUDITOR AGENT',
    vitResult || { skipped: true }
  );

  // ---- AGENT 6: DOCUMENT AUDITOR & REPORT AGENT ----
  const t6 = performance.now();
  const evidenceItems = [];
  let riskScore = 0;

  if (editorHits.length > 0) {
    riskScore += 34;
    evidenceItems.push({ severity: 'high', factor: 'Editing / AI Software Metadata', detail: editorHits.join('; ') });
  }
  if (pdfStruct?.incremental_edits_detected) {
    riskScore += 22;
    evidenceItems.push({ severity: 'medium', factor: 'Multiple PDF Revisions (%%EOF)', detail: `${pdfStruct.eof_count} revision trailers indicate re-saving/editing after creation.` });
  }
  if (dateMismatchDays !== null && dateMismatchDays > 0.1) {
    riskScore += 18;
    evidenceItems.push({ severity: 'medium', factor: 'Date Chronology Mismatch', detail: `ModDate is ${dateMismatchDays} day(s) after CreationDate.` });
  }
  if (pdfStruct?.javascript_refs > 0) {
    riskScore += 20;
    evidenceItems.push({ severity: 'high', factor: 'Embedded PDF JavaScript', detail: `${pdfStruct.javascript_refs} script reference(s) detected.` });
  }
  if (isVectorPdf) {
    if (ela.metrics.hotspot_cells_count >= 3 && ela.metrics.ela_grid_std > 1.2) {
      riskScore += 12;
      evidenceItems.push({ severity: 'low', factor: 'ELA Outliers on Vector PDF', detail: `${ela.metrics.hotspot_cells_count}/64 regions show higher edge error (weak signal alone on vector text; verify structure/metadata).` });
    }
  } else if (ela.metrics.hotspot_cells_count >= 2 && ela.metrics.ela_grid_std > 0.45) {
    const pts = Math.min(34, 18 + ela.metrics.hotspot_cells_count * 4);
    riskScore += pts;
    evidenceItems.push({ severity: 'high', factor: 'Localized ELA Compression Hotspots', detail: `${ela.metrics.hotspot_cells_count}/64 regions diverge strongly in JPEG error levels (red boxes).` });
  } else if (ela.metrics.hotspot_cells_count === 1 && ela.metrics.ela_grid_std > 0.45) {
    riskScore += 18;
    evidenceItems.push({ severity: 'medium', factor: 'Localized ELA Compression Hotspot', detail: 'One grid region shows elevated compression mismatch (red box); inspect closely for splicing or pasted text/stamps.' });
  }
  if (layout.metrics.noise_grid_cv > 1.35) {
    riskScore += 16;
    evidenceItems.push({ severity: 'medium', factor: 'Noise Residual Divergence', detail: `8×8 noise CV=${layout.metrics.noise_grid_cv} suggests mixed scan/digital regions.` });
  }
  if (layout.metrics.duplicate_textured_patches >= 5) {
    riskScore += 18;
    evidenceItems.push({ severity: 'medium', factor: 'Repeated 2D Textured Patches (Copy-Move)', detail: `${layout.metrics.duplicate_textured_patches} distant textured patches match closely.` });
  }
  if (pdfTextInfo && pdfTextInfo.fonts_count >= 6) {
    riskScore += 12;
    evidenceItems.push({ severity: 'low', factor: 'High Font Diversity', detail: `${pdfTextInfo.fonts_count} font definitions found on page 1.` });
  }
  if (pdfTextInfo?.is_rasterized_image_pdf) {
    riskScore += 8;
    evidenceItems.push({ severity: 'low', factor: 'Rasterized / Image-Only PDF', detail: 'Zero selectable text found — typical of scans or flattened edits.' });
  }

  riskScore = Math.max(0, Math.min(100, riskScore));

  let assessment = 'No manipulation detected by the model';
  const strongCount = evidenceItems.filter((e) => e.severity === 'high').length;
  if (riskScore >= 45 || (strongCount >= 1 && evidenceItems.length >= 2)) {
    assessment = 'Potentially manipulated';
  } else if (riskScore >= 20 || layout.metrics.sharpness_laplacian < 30) {
    assessment = 'Inconclusive';
  }

  const recommendations =
    assessment === 'Potentially manipulated'
      ? [
          'Inspect the red-boxed ELA anomaly overlay closely around totals, dates, names, signatures, and stamps.',
          'Request the original unaltered PDF/source directly from the issuing organization.',
          'Do not rely solely on automated forensics — verify IDs/certificates with the official issuer registry.',
        ]
      : assessment === 'Inconclusive'
        ? [
            'Upload a higher-resolution, uncompressed copy if available.',
            'Review the individual forensic notes carefully before making any decision.',
          ]
        : [
            'No strong tampering indicators fired across structure, metadata, ELA, noise, or clone checks.',
            'Still verify official issuer authenticity independently (e.g., DigiLocker, QR code, or issuer portal).',
          ];

  const execSummary =
    `6-agent forensic inspection of '${filename}' (${magic.toUpperCase()}) yielded a Forensic Risk Index of ${riskScore}/100 ` +
    `(${evidenceItems.length} signal indicator(s) triggered). Assessment: ${assessment}.`;

  const log6 = makeLog(
    6,
    'DOCUMENT AUDITOR AGENT',
    'Evidence Fusion & Final Verdict',
    assessment === 'Potentially manipulated' ? 'warning' : 'completed',
    performance.now() - t6,
    execSummary,
    'DOCUMENT_VERDICT_COMPLETE',
    'UI & PDF EXPORTER',
    { assessment, risk_score: riskScore, factors_count: evidenceItems.length }
  );

  return {
    id: uid('nxdoc'),
    filename,
    format: magic,
    file_size_bytes: fileOrBlob.size || bytes.byteLength,
    sha256: sha,
    width: w,
    height: h,
    page_count: pageCount,
    duration_ms: Number((performance.now() - tAll).toFixed(1)),
    created_at: new Date().toISOString(),
    assessment,
    risk_score: riskScore,
    executive_summary: execSummary,
    evidence_items: evidenceItems,
    recommendations,
    disclaimer: DISCLAIMER,
    images: {
      original: origPreviewUrl,
      anomaly_overlay: ela.anomalyOverlayUrl,
      ela_map: ela.elaDataUrl,
      edge_map: layout.edgeDataUrl,
    },
    metrics: {
      ...ela.metrics,
      ...layout.metrics,
      hotspots: ela.hotspots,
    },
    metadata_fields: metadataFields,
    editor_flags: editorHits,
    date_mismatch_days: dateMismatchDays,
    pdf_structure: pdfStruct,
    pdf_text: pdfTextInfo,
    vit_check: vitResult,
    agent_logs: [log1, log2, log3, log4, log5, log6],
  };
}

export function exportDocumentReportPdf(docRes) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  pdf.setFillColor(10, 16, 38);
  pdf.rect(0, 0, 595, 74, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(17);
  pdf.text('NEURONEX DEEPTRACE AI — DOCUMENT FORENSICS', 34, 34);
  pdf.setFontSize(8.8);
  pdf.setTextColor(103, 232, 249);
  pdf.text('6-Agent Document Verification Report  |  AGENTIX 2K26  |  SEE BEYOND THE REAL.', 34, 52);

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(12);
  pdf.text(`Document: ${docRes.filename}`, 34, 102);
  pdf.setFontSize(9.2);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`ID: ${docRes.id}   |   Format: ${docRes.format.toUpperCase()}   |   Pages: ${docRes.page_count}   |   SHA-256: ${docRes.sha256.slice(0, 22)}...`, 34, 118);

  pdf.setFontSize(12);
  pdf.setTextColor(docRes.assessment === 'Potentially manipulated' ? 190 : 5, docRes.assessment === 'Potentially manipulated' ? 18 : 130, 60);
  pdf.text(`Verdict: ${docRes.assessment}   (Forensic Risk Index: ${docRes.risk_score}/100)`, 34, 144);

  pdf.setFillColor(254, 243, 199);
  pdf.rect(34, 158, 527, 46, 'F');
  pdf.setTextColor(120, 53, 15);
  pdf.setFontSize(7.8);
  pdf.text(pdf.splitTextToSize(docRes.disclaimer, 510), 42, 173);

  // Visuals
  const yImg = 220;
  try { pdf.addImage(docRes.images.anomaly_overlay, 'JPEG', 34, yImg, 255, 175); } catch {}
  try { pdf.addImage(docRes.images.ela_map, 'JPEG', 306, yImg, 255, 175); } catch {}
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text('Anomaly Hotspot Overlay (Red Boxes)', 85, yImg + 188);
  pdf.text('JPEG Error Level Analysis (ELA)', 368, yImg + 188);

  let y = 432;
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text('Detected Forensic Factors', 34, y);
  y += 16;
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  if (docRes.evidence_items.length === 0) {
    pdf.text('• No strong tampering indicators fired.', 40, y);
    y += 14;
  } else {
    for (const item of docRes.evidence_items) {
      const lines = pdf.splitTextToSize(`• [${item.severity.toUpperCase()}] ${item.factor}: ${item.detail}`, 518);
      pdf.text(lines, 40, y);
      y += lines.length * 11 + 4;
    }
  }

  y += 8;
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text('6-Agent Execution Trace', 34, y);
  y += 15;
  pdf.setFontSize(7.8);
  pdf.setTextColor(71, 85, 105);
  for (const lg of docRes.agent_logs) {
    const lines = pdf.splitTextToSize(`[Agent ${lg.step_order}] ${lg.agent_name} (${lg.status.toUpperCase()}): ${lg.summary_text}`, 522);
    pdf.text(lines, 38, y);
    y += lines.length * 10 + 4;
    if (y > 780) break;
  }

  pdf.save(`NEURONEX_Document_Report_${docRes.id}.pdf`);
}
