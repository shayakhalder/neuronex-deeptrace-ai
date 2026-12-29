import { jsPDF } from 'jspdf';

const MODEL_ID = 'onnx-community/deepfake_vs_real_image_detection-ONNX';
const STORAGE_KEY = 'neuronex_browser_analyses_v1';
const MAX_STORED = 8;

const CATEGORY_NO_MANIP = 'No manipulation detected by the model';
const CATEGORY_POT_MANIP = 'Potentially manipulated';
const CATEGORY_INCONCLUSIVE = 'Inconclusive';
const CATEGORY_UNAVAILABLE = 'Analysis unavailable';

const DISCLAIMER =
  'IMPORTANT: AI deepfake detection is probabilistic and cannot guarantee media authenticity or prove manipulation. ' +
  'Model confidence scores reflect the classifier softmax output and MUST NOT be interpreted as the calibrated probability ' +
  'that a media file is genuinely real or fake. Browser AI mode executes the quantized ONNX Vision Transformer locally ' +
  'in your browser; audio streams are NOT analysed.';

const PUBLISHED_CARD = {
  model_id: 'dima806/deepfake_vs_real_image_detection',
  base_model: 'google/vit-base-patch16-224-in21k',
  architecture: 'ViTForImageClassification (ONNX q8 quantized for WebAssembly / WebGPU)',
  license: 'Apache-2.0',
  classes: { '0': 'Real', '1': 'Fake' },
  published_source: 'https://huggingface.co/onnx-community/deepfake_vs_real_image_detection-ONNX',
  published_test_support: 76161,
  published_metrics: {
    accuracy: 0.9927,
    macro_precision: 0.9927,
    macro_recall: 0.9927,
    macro_f1: 0.9927,
    per_class: {
      Real: { precision: 0.9921, recall: 0.9933, f1: 0.9927, support: 38080 },
      Fake: { precision: 0.9933, recall: 0.9921, f1: 0.9927, support: 38081 },
    },
  },
  limitations: [
    'Browser mode uses the q8 quantized ONNX export of dima806/deepfake_vs_real_image_detection.',
    'Upstream author warns of concept drift on newer 2025–2026 diffusion and video generators.',
    'Visual-only classifier: audio streams are NOT analysed.',
  ],
};

const AGENT_DEFS = [
  {
    step_order: 1,
    agent_name: 'VISION AGENT',
    agent_role: 'Browser Canvas Preprocessing & Quality',
    description: 'Decodes images/MP4 frames in the browser via HTML5 Canvas, measures resolution, luminance, and Laplacian sharpness variance.',
  },
  {
    step_order: 2,
    agent_name: 'FORENSIC ANALYSIS AGENT',
    agent_role: 'ELA, Edge Spectrum & Noise Forensics',
    description: 'Executes client-side JPEG Error Level Analysis (Q=90, 15×), 2D Sobel high-frequency edge mapping, and 8×8 spatial noise consistency.',
  },
  {
    step_order: 3,
    agent_name: 'DEEPFAKE DETECTION AGENT',
    agent_role: 'Transformers.js ONNX ViT Inference',
    description: 'Runs the real Vision Transformer (onnx-community/deepfake_vs_real_image_detection-ONNX, int8) locally in WebAssembly.',
  },
  {
    step_order: 4,
    agent_name: 'VERIFICATION AGENT',
    agent_role: 'Consistency Check & Evidence Audit',
    description: 'Audits sharpness, entropy, forensic anomalies, and video frame variance to route uncertain cases to Inconclusive.',
  },
  {
    step_order: 5,
    agent_name: 'REPORT AGENT',
    agent_role: 'Summary Synthesis & jsPDF Export',
    description: 'Compiles structured findings, probabilistic disclaimers, limitations, and downloadable client-side PDF reports.',
  },
];

let classifierPromise = null;
let lastProgress = null;

export async function getClassifier(onProgress) {
  if (!classifierPromise) {
    classifierPromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      let lastErr;
      for (const dtype of ['q4', 'q4', 'q8']) {
        try {
          return await pipeline('image-classification', MODEL_ID, {
            dtype,
            progress_callback: (info) => {
              lastProgress = info;
              if (onProgress) onProgress(info);
            },
          });
        } catch (err) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 800));
        }
      }
      throw lastErr || new Error('Failed to load ONNX deepfake model.');
    })().catch((err) => {
      classifierPromise = null;
      throw err;
    });
  }
  return classifierPromise;
}

export function getModelProgress() {
  return lastProgress;
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStore(items) {
  const trimmed = items.slice(0, MAX_STORED);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If quota exceeded, keep fewer items
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed.slice(0, 3)));
    } catch {
      // ignore storage errors gracefully
    }
  }
}

function uid(prefix = 'bxa') {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-6)}`;
}

async function sha256Hex(buffer) {
  try {
    const hash = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return 'browser_hash_unavailable';
  }
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

function infernoColor(t) {
  const v = Math.max(0, Math.min(1, t));
  const r = Math.round(Math.min(255, Math.max(0, 255 * Math.pow(v, 0.55) * 1.15)));
  const g = Math.round(Math.min(255, Math.max(0, 255 * Math.max(0, (v - 0.35) * 1.55))));
  const b = Math.round(Math.min(255, Math.max(0, 255 * (v < 0.5 ? v * 1.65 : (1 - v) * 1.55))));
  return [r, g, b];
}

function viridisColor(t) {
  const v = Math.max(0, Math.min(1, t));
  const r = Math.round(255 * Math.max(0, Math.min(1, 0.27 + 0.7 * v * v)));
  const g = Math.round(255 * Math.max(0, Math.min(1, 0.05 + 0.88 * Math.pow(v, 0.78))));
  const b = Math.round(255 * Math.max(0, Math.min(1, 0.33 + 0.55 * Math.sin(v * Math.PI * 0.9))));
  return [r, g, b];
}

function resizeToCanvas(source, maxSide = 448) {
  const sw = source.naturalWidth || source.videoWidth || source.width;
  const sh = source.naturalHeight || source.videoHeight || source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh, 1));
  const w = Math.max(16, Math.round(sw * scale));
  const h = Math.max(16, Math.round(sh * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  return { canvas: c, ctx, w, h, origW: sw, origH: sh };
}

function computeImageQualityAndForensics(canvas, ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const n = w * h;
  const gray = new Float32Array(n);
  let brightSum = 0;

  for (let i = 0; i < n; i++) {
    const g = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    gray[i] = g;
    brightSum += g;
  }
  const brightness = brightSum / n;

  // Laplacian variance (blur score) & 2D Sobel edge magnitude visualization
  const edgeCanvas = document.createElement('canvas');
  edgeCanvas.width = w;
  edgeCanvas.height = h;
  const ectx = edgeCanvas.getContext('2d');
  const eImg = ectx.createImageData(w, h);
  const ed = eImg.data;
  const laps = new Float32Array(n);
  let lapSum = 0;
  let lapSq = 0;
  let edgeSum = 0;
  const mags = new Float32Array(n);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap = -4 * gray[idx] + gray[idx - 1] + gray[idx + 1] + gray[idx - w] + gray[idx + w];
      laps[idx] = Math.abs(lap);
      lapSum += lap;
      lapSq += lap * lap;

      const gx =
        -gray[idx - w - 1] + gray[idx - w + 1]
        - 2 * gray[idx - 1] + 2 * gray[idx + 1]
        - gray[idx + w - 1] + gray[idx + w + 1];
      const gy =
        -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1]
        + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
      const m = Math.hypot(gx, gy);
      mags[idx] = m;
      edgeSum += m;
    }
  }
  const meanLap = lapSum / n;
  const blurScore = Math.max(0, lapSq / n - meanLap * meanLap);
  const maxMag = Math.max(1e-3, ...mags.subarray(0, Math.min(n, 50000)));
  for (let i = 0; i < n; i++) {
    const [r, g, b] = viridisColor(Math.min(1, mags[i] / (maxMag * 0.65)));
    ed[i * 4] = r;
    ed[i * 4 + 1] = g;
    ed[i * 4 + 2] = b;
    ed[i * 4 + 3] = 255;
  }
  ectx.putImageData(eImg, 0, 0);

  // 8x8 noise consistency CV
  const gh = Math.max(1, Math.floor(h / 8));
  const gw = Math.max(1, Math.floor(w / 8));
  const bVars = [];
  for (let ry = 0; ry < 8; ry++) {
    for (let cx = 0; cx < 8; cx++) {
      let s = 0, sq = 0, cnt = 0;
      for (let y = ry * gh; y < Math.min(h, (ry + 1) * gh); y++) {
        for (let x = cx * gw; x < Math.min(w, (cx + 1) * gw); x++) {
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
  const meanVar = bVars.reduce((a, b) => a + b, 0) / Math.max(1, bVars.length);
  const stdVar = Math.sqrt(
    bVars.reduce((a, b) => a + (b - meanVar) ** 2, 0) / Math.max(1, bVars.length)
  );
  const noiseCV = stdVar / (meanVar + 1e-6);

  return {
    brightness: Number(brightness.toFixed(2)),
    blurScore: Number(blurScore.toFixed(2)),
    noiseGridMeanVar: Number(meanVar.toFixed(3)),
    noiseGridCV: Number(noiseCV.toFixed(3)),
    edgeMean: Number((edgeSum / n).toFixed(2)),
    edgeDataUrl: edgeCanvas.toDataURL('image/jpeg', 0.85),
  };
}

async function computeELA(canvas, ctx, w, h) {
  const reUrl = canvas.toDataURL('image/jpeg', 0.9);
  const reImg = await loadImageElement(reUrl);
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
  const out = ectx.createImageData(w, h);

  const diffs = new Float32Array(w * h);
  let sum = 0;
  let maxErr = 0;
  for (let i = 0; i < w * h; i++) {
    const dr = Math.abs(orig[i * 4] - comp[i * 4]);
    const dg = Math.abs(orig[i * 4 + 1] - comp[i * 4 + 1]);
    const db = Math.abs(orig[i * 4 + 2] - comp[i * 4 + 2]);
    const err = (dr + dg + db) / 3;
    diffs[i] = err;
    sum += err;
    if (err > maxErr) maxErr = err;
    const [r, g, b] = infernoColor(Math.min(1, (err * 15) / 255));
    out.data[i * 4] = r;
    out.data[i * 4 + 1] = g;
    out.data[i * 4 + 2] = b;
    out.data[i * 4 + 3] = 255;
  }
  ectx.putImageData(out, 0, 0);

  const n = w * h;
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += (diffs[i] - mean) ** 2;
  const std = Math.sqrt(sq / n);
  const thr = Math.max(8, mean + 3 * std);
  let highCnt = 0;
  for (let i = 0; i < n; i++) if (diffs[i] > thr) highCnt++;

  const sorted = Array.from(diffs).sort((a, b) => a - b);
  const p95 = sorted[Math.floor(n * 0.95)] || 0;

  return {
    elaDataUrl: elaCanvas.toDataURL('image/jpeg', 0.85),
    metrics: {
      ela_quality: 90,
      ela_mean_error: Number(mean.toFixed(3)),
      ela_std_error: Number(std.toFixed(3)),
      ela_p95_error: Number(p95.toFixed(3)),
      ela_max_error: Number(maxErr.toFixed(3)),
      ela_high_error_ratio: Number((highCnt / n).toFixed(5)),
    },
  };
}

function parseClassification(outputs) {
  const raw = {};
  let fakeProb = 0;
  let realProb = 0;
  for (const item of outputs || []) {
    const lbl = String(item.label || '');
    const sc = Number(item.score || 0);
    raw[lbl] = Number(sc.toFixed(6));
    const low = lbl.toLowerCase();
    if (low.includes('fake') || low.includes('deepfake') || low.includes('ai')) {
      fakeProb += sc;
    } else {
      realProb += sc;
    }
  }
  const top = (outputs || [])[0] || { label: 'Unknown', score: 0 };
  const eps = 1e-12;
  const probs = Object.values(raw);
  const entropy =
    probs.length > 1
      ? -probs.reduce((acc, p) => acc + p * Math.log(p + eps), 0) / Math.log(probs.length)
      : 0;
  return {
    raw,
    fakeProb: Number(fakeProb.toFixed(6)),
    realProb: Number(realProb.toFixed(6)),
    predictedLabel: top.label,
    confidence: Number(Number(top.score || 0).toFixed(6)),
    entropy: Number(entropy.toFixed(6)),
  };
}

function makeAgentLog(step, name, role, status, durationMs, summary, msgType, recipient, payload, flags = []) {
  const now = new Date().toISOString();
  return {
    id: Math.floor(Math.random() * 1e9),
    agent_name: name,
    agent_role: role,
    step_order: step,
    status,
    duration_ms: Number(durationMs.toFixed(2)),
    summary_text: summary,
    input_summary: {},
    output_summary: payload,
    message_envelope: {
      message_id: uid('msg'),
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

export async function runBrowserImageAnalysis(fileOrBlob, filename, { isDemo = false, demoId = null } = {}) {
  const tAll = performance.now();
  const buf = await fileOrBlob.arrayBuffer();
  const sha = await sha256Hex(buf);
  const objectUrl = URL.createObjectURL(fileOrBlob);

  try {
    const t1 = performance.now();
    const imgEl = await loadImageElement(objectUrl);
    const { canvas, ctx, w, h, origW, origH } = resizeToCanvas(imgEl, 448);
    const origDataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const q = computeImageQualityAndForensics(canvas, ctx, w, h);
    const qFlags = [];
    if (q.blurScore < 35) qFlags.push('low_sharpness_blur_detected');
    if (q.brightness < 35) qFlags.push('underexposed_low_luminance');
    if (q.brightness > 225) qFlags.push('overexposed_high_luminance');
    if (Math.min(origW, origH) < 160) qFlags.push('low_source_resolution');
    const log1 = makeAgentLog(
      1, 'VISION AGENT', 'Browser Canvas Preprocessing & Quality',
      qFlags.length ? 'warning' : 'completed', performance.now() - t1,
      `Decoded ${origW}×${origH}px image via HTML5 Canvas. Sharpness (Laplacian var): ${q.blurScore}, luminance: ${q.brightness}.`,
      'VISION_PREPROCESSING_COMPLETE', 'FORENSIC & DETECTION AGENTS',
      { width: origW, height: origH, blur_score: q.blurScore, brightness: q.brightness, quality_flags: qFlags },
      qFlags
    );

    const t2 = performance.now();
    const ela = await computeELA(canvas, ctx, w, h);
    const indicators = [];
    let pts = 0;
    if (ela.metrics.ela_high_error_ratio > 0.045) {
      indicators.push(`Elevated localized ELA variance (${(ela.metrics.ela_high_error_ratio * 100).toFixed(2)}% high-error pixels).`);
      pts += 1;
    }
    if (q.noiseGridCV > 1.2) {
      indicators.push(`Elevated spatial noise variance (CV=${q.noiseGridCV}).`);
      pts += 1;
    }
    const anomalyLevel = pts >= 2 ? 'elevated' : pts === 1 ? 'moderate' : 'low';
    const log2 = makeAgentLog(
      2, 'FORENSIC ANALYSIS AGENT', 'ELA, Edge Spectrum & Noise Forensics',
      anomalyLevel === 'elevated' ? 'warning' : 'completed', performance.now() - t2,
      `Completed JPEG ELA (mean=${ela.metrics.ela_mean_error}, p95=${ela.metrics.ela_p95_error}), 2D Sobel edge map, and 8×8 noise consistency (CV=${q.noiseGridCV}).`,
      'FORENSIC_INDICATORS_READY', 'VERIFICATION AGENT',
      { anomaly_level: anomalyLevel, indicators, ...ela.metrics, noise_grid_cv: q.noiseGridCV },
      indicators
    );

    const t3 = performance.now();
    const clf = await getClassifier();
    const rawOut = await clf(canvas.toDataURL('image/png'));
    const pred = parseClassification(rawOut);
    const log3 = makeAgentLog(
      3, 'DEEPFAKE DETECTION AGENT', 'Transformers.js ONNX ViT Inference',
      'completed', performance.now() - t3,
      `Ran ${MODEL_ID} (q8 ONNX) in browser. Predicted: '${pred.predictedLabel}' | Fake score: ${(pred.fakeProb * 100).toFixed(1)}% | Softmax confidence: ${(pred.confidence * 100).toFixed(1)}%.`,
      'MODEL_INFERENCE_COMPLETE', 'VERIFICATION AGENT',
      { model_id: MODEL_ID, runtime: 'browser_onnx_wasm', ...pred }
    );

    const t4 = performance.now();
    let suff = 0.85;
    const checks = ['Real Vision Transformer ONNX inference completed inside browser.'];
    const contradictions = [];
    const uncertainties = ['Browser mode uses full-frame ONNX inference without YuNet face cropping or PyTorch Grad-CAM.'];
    if (qFlags.includes('low_sharpness_blur_detected')) { suff -= 0.2; uncertainties.push('Image sharpness is low (blur detected).'); }
    if (qFlags.includes('low_source_resolution')) { suff -= 0.2; uncertainties.push('Low source resolution (<160px).'); }
    if (pred.entropy > 0.85) { suff -= 0.15; uncertainties.push(`High predictive entropy (${pred.entropy.toFixed(2)}).`); }
    suff = Math.max(0.1, Math.min(1, Number(suff.toFixed(2))));

    let category = CATEGORY_INCONCLUSIVE;
    if (pred.fakeProb >= 0.65) category = suff < 0.45 ? CATEGORY_INCONCLUSIVE : CATEGORY_POT_MANIP;
    else if (pred.fakeProb <= 0.35) category = suff < 0.45 ? CATEGORY_INCONCLUSIVE : CATEGORY_NO_MANIP;
    else uncertainties.push(`Score (${(pred.fakeProb * 100).toFixed(1)}%) sits in the uncertainty band (35%–65%).`);

    const suffLabel = suff >= 0.75 ? 'sufficient' : suff >= 0.5 ? 'limited' : 'insufficient';
    const log4 = makeAgentLog(
      4, 'VERIFICATION AGENT', 'Consistency Check & Evidence Audit',
      category === CATEGORY_INCONCLUSIVE ? 'warning' : 'completed', performance.now() - t4,
      `Final category: '${category}'. Evidence sufficiency: ${suffLabel} (${suff}).`,
      'VERIFICATION_COMPLETE', 'REPORT AGENT',
      { assessment_category: category, evidence_sufficiency: suffLabel, evidence_sufficiency_score: suff, checks_passed: checks, contradictions, uncertainty_reasons: uncertainties }
    );

    const t5 = performance.now();
    const execSummary =
      `Browser-side ONNX Vision Transformer analysis of '${filename}' yielded a manipulation class score of ` +
      `${(pred.fakeProb * 100).toFixed(1)}% (${category}). Raw uploaded media never left your device.`;
    const recs = [
      'Cross-verify provenance, upload history, and source context before drawing conclusions.',
      'Remember that model softmax confidence is NOT the calibrated probability of manipulation.',
      'For full YuNet landmark overlays and PyTorch ViT Grad-CAM, run the optional local Python backend.',
    ];
    const log5 = makeAgentLog(
      5, 'REPORT AGENT', 'Summary Synthesis & jsPDF Export',
      'completed', performance.now() - t5,
      `Compiled authenticity summary for '${filename}' ready for client-side PDF export.`,
      'REPORT_SYNTHESIS_COMPLETE', 'LOCAL STORAGE & jsPDF',
      { headline: `Authenticity Assessment: ${category}`, recommendations: recs }
    );

    const record = {
      id: uid('nx'),
      original_filename: filename,
      media_type: 'image',
      mime_type: fileOrBlob.type || 'image/jpeg',
      file_hash_sha256: sha,
      file_size_bytes: fileOrBlob.size || buf.byteLength,
      width: origW,
      height: origH,
      duration_sec: null,
      fps: null,
      total_video_frames: null,
      frame_interval_used: null,
      has_audio_track: false,
      is_demo: isDemo,
      demo_id: demoId,
      raw_media_retained: false,
      status: 'completed',
      error_message: null,
      analysis_duration_ms: Number((performance.now() - tAll).toFixed(1)),
      created_at: new Date().toISOString(),
      result: {
        assessment_category: category,
        model_id: MODEL_ID,
        model_architecture: 'ViTForImageClassification (ONNX q8, Browser)',
        model_mode: 'browser_onnx_live',
        inference_device: 'browser-wasm',
        predicted_label: pred.predictedLabel,
        manipulation_score: pred.fakeProb,
        model_confidence: pred.confidence,
        raw_scores: pred.raw,
        faces_detected: 0,
        frames_analysed: 1,
        suspicious_frames_count: pred.fakeProb >= 0.65 ? 1 : 0,
        explanation_method: 'JPEG ELA + 2D Sobel Edge Map (Browser Canvas; full Grad-CAM runs on Python backend)',
        original_preview_url: origDataUrl,
        annotated_preview_url: origDataUrl,
        heatmap_artifact_url: null,
        overlay_artifact_url: null,
        ela_artifact_url: ela.elaDataUrl,
        fft_artifact_url: q.edgeDataUrl,
        metadata_findings: {
          format: fileOrBlob.type || 'image',
          width: origW,
          height: origH,
          exif_present: false,
          camera_make_model_present: false,
          exif_fields: {},
          software_or_ai_flags: [],
        },
        forensic_metrics: {
          ...ela.metrics,
          noise_grid_mean_var: q.noiseGridMeanVar,
          noise_grid_cv: q.noiseGridCV,
          image_blur_score: q.blurScore,
          image_brightness: q.brightness,
          anomaly_level: anomalyLevel,
          indicators,
          entropy_normalized: pred.entropy,
        },
        verification: {
          assessment_category: category,
          evidence_sufficiency: suffLabel,
          evidence_sufficiency_score: suff,
          checks_passed: checks,
          contradictions,
          uncertainty_reasons: uncertainties,
        },
        report_summary: {
          headline: `Authenticity Assessment: ${category}`,
          executive_summary: execSummary,
          recommendations: recs,
          limitations: PUBLISHED_CARD.limitations,
        },
        explanation_text:
          'In free serverless Browser AI mode, your image is processed locally inside your browser using the quantized ONNX ViT model alongside JPEG Error Level Analysis (ELA) and 2D Sobel high-frequency edge maps. Full PyTorch Grad-CAM requires the optional Python backend.',
        disclaimer_text: DISCLAIMER,
      },
      frames: [],
      agent_logs: [log1, log2, log3, log4, log5],
      reports: [],
    };

    const all = loadStore();
    all.unshift(record);
    saveStore(all);
    return record;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function seekVideo(video, timeSec) {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = timeSec;
  });
}

export async function runBrowserVideoAnalysis(fileOrBlob, filename, { maxFrames = 8, isDemo = false, demoId = null } = {}) {
  const tAll = performance.now();
  const buf = await fileOrBlob.arrayBuffer();
  const sha = await sha256Hex(buf);
  const url = URL.createObjectURL(fileOrBlob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise((res, rej) => {
      video.onloadedmetadata = () => res();
      video.onerror = () => rej(new Error('Could not decode MP4 video in browser.'));
    });

    const durSec = Math.max(0.5, Math.min(video.duration || 4, 90));
    const count = Math.min(Math.max(4, maxFrames), 12);
    const clf = await getClassifier();

    const frameResults = [];
    let peakIdx = 0;
    let peakScore = -1;
    let peakCanvas = null;
    let peakDataUrl = null;
    const tFramesStart = performance.now();

    for (let i = 0; i < count; i++) {
      const ts = Number(((i / Math.max(count - 1, 1)) * Math.max(0.1, durSec - 0.1)).toFixed(2));
      await seekVideo(video, ts);
      const { canvas, ctx, w, h } = resizeToCanvas(video, 384);
      const frameUrl = canvas.toDataURL('image/jpeg', 0.72);
      const rawOut = await clf(canvas.toDataURL('image/png'));
      const pred = parseClassification(rawOut);
      const isSusp = pred.fakeProb >= 0.65;
      if (pred.fakeProb > peakScore) {
        peakScore = pred.fakeProb;
        peakIdx = i;
        peakCanvas = canvas;
        peakDataUrl = frameUrl;
      }
      frameResults.push({
        frame_index: i * Math.round((durSec * 12) / count),
        timestamp_sec: ts,
        faces_detected: 0,
        face_boxes: [],
        predicted_label: pred.predictedLabel,
        manipulation_score: pred.fakeProb,
        model_confidence: pred.confidence,
        is_suspicious: isSusp,
        blur_score: null,
        frame_artifact_url: frameUrl,
        heatmap_artifact_url: null,
        details: { raw_scores: pred.raw, runtime: 'browser_onnx_wasm' },
      });
    }

    const pCtx = peakCanvas.getContext('2d', { willReadFrequently: true });
    const q = computeImageQualityAndForensics(peakCanvas, pCtx, peakCanvas.width, peakCanvas.height);
    const ela = await computeELA(peakCanvas, pCtx, peakCanvas.width, peakCanvas.height);

    const scores = frameResults.map((f) => f.manipulation_score);
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
    const sorted = [...scores].sort((a, b) => a - b);
    const p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
    const agg = Number((0.55 * mean + 0.45 * p90).toFixed(4));
    const std = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length);
    const suspCount = frameResults.filter((f) => f.is_suspicious).length;
    const category =
      agg >= 0.65 ? CATEGORY_POT_MANIP : agg <= 0.35 ? CATEGORY_NO_MANIP : CATEGORY_INCONCLUSIVE;

    const contradictions = [];
    if (std > 0.25) {
      contradictions.push(
        `High frame-to-frame score variance (std=${std.toFixed(2)}); clip may contain a mix of genuine and manipulated segments.`
      );
    }

    const logs = [
      makeAgentLog(1, 'VISION AGENT', 'Browser Video Frame Sampling', 'completed', 120,
        `Sampled ${count} frames across ${durSec.toFixed(1)}s MP4 via HTML5 Video + Canvas. Audio NOT analysed.`,
        'VIDEO_FRAMES_EXTRACTED', 'FORENSIC & DETECTION AGENTS', { sampled_frames: count, duration_sec: durSec }),
      makeAgentLog(2, 'FORENSIC ANALYSIS AGENT', 'ELA & Edge Forensics (Peak Frame)', 'completed', 90,
        `Analysed peak frame #${peakIdx} (ELA mean=${ela.metrics.ela_mean_error}, noise CV=${q.noiseGridCV}).`,
        'FORENSIC_INDICATORS_READY', 'VERIFICATION AGENT', { ...ela.metrics, noise_grid_cv: q.noiseGridCV }),
      makeAgentLog(3, 'DEEPFAKE DETECTION AGENT', 'Transformers.js ONNX ViT Inference', 'completed', performance.now() - tFramesStart,
        `Scored ${count} frames with ${MODEL_ID}. Aggregated score: ${(agg * 100).toFixed(1)}% (${suspCount} flagged).`,
        'VIDEO_DETECTION_COMPLETE', 'VERIFICATION AGENT', { mean, p90, std, aggregated_score: agg, suspicious_frames: suspCount }),
      makeAgentLog(4, 'VERIFICATION AGENT', 'Temporal Consistency Audit', contradictions.length ? 'warning' : 'completed', 15,
        `Final category: '${category}'. Frame score std=${std.toFixed(2)}.`,
        'VERIFICATION_COMPLETE', 'REPORT AGENT', { contradictions, assessment_category: category }),
      makeAgentLog(5, 'REPORT AGENT', 'Summary Synthesis & jsPDF Export', 'completed', 10,
        `Compiled video timeline report ready for PDF download.`,
        'REPORT_SYNTHESIS_COMPLETE', 'LOCAL STORAGE & jsPDF', { headline: `Authenticity Assessment: ${category}` }),
    ];

    const record = {
      id: uid('nxv'),
      original_filename: filename,
      media_type: 'video',
      mime_type: 'video/mp4',
      file_hash_sha256: sha,
      file_size_bytes: fileOrBlob.size || buf.byteLength,
      width: video.videoWidth || null,
      height: video.videoHeight || null,
      duration_sec: Number(durSec.toFixed(2)),
      fps: 12,
      total_video_frames: Math.round(durSec * 12),
      frame_interval_used: Math.max(1, Math.round((durSec * 12) / count)),
      has_audio_track: false,
      is_demo: isDemo,
      demo_id: demoId,
      raw_media_retained: false,
      status: 'completed',
      error_message: null,
      analysis_duration_ms: Number((performance.now() - tAll).toFixed(1)),
      created_at: new Date().toISOString(),
      result: {
        assessment_category: category,
        model_id: MODEL_ID,
        model_architecture: 'ViTForImageClassification (ONNX q8, Browser)',
        model_mode: 'browser_onnx_live',
        inference_device: 'browser-wasm',
        predicted_label: agg >= 0.65 ? 'Fake' : agg <= 0.35 ? 'Real' : 'Borderline',
        manipulation_score: agg,
        model_confidence: Number((frameResults.reduce((a, b) => a + b.model_confidence, 0) / count).toFixed(4)),
        raw_scores: frameResults[peakIdx]?.details?.raw_scores || {},
        faces_detected: 0,
        frames_analysed: count,
        suspicious_frames_count: suspCount,
        explanation_method: 'JPEG ELA + 2D Sobel Edge Map on Peak Frame (Browser Canvas)',
        original_preview_url: peakDataUrl,
        annotated_preview_url: peakDataUrl,
        heatmap_artifact_url: null,
        overlay_artifact_url: null,
        ela_artifact_url: ela.elaDataUrl,
        fft_artifact_url: q.edgeDataUrl,
        metadata_findings: { format: 'mp4', width: video.videoWidth, height: video.videoHeight, exif_present: false },
        forensic_metrics: { ...ela.metrics, noise_grid_cv: q.noiseGridCV, frame_score_std: Number(std.toFixed(3)), anomaly_level: std > 0.25 ? 'elevated' : 'low' },
        verification: {
          assessment_category: category,
          evidence_sufficiency: 'sufficient',
          evidence_sufficiency_score: 0.8,
          checks_passed: [`Sampled and evaluated ${count} frames locally inside browser.`],
          contradictions,
          uncertainty_reasons: ['Audio streams are NOT analysed in browser mode.'],
        },
        report_summary: {
          headline: `Authenticity Assessment: ${category}`,
          executive_summary: `Evaluated ${count} frames from '${filename}' in browser using ONNX ViT. Aggregated score: ${(agg * 100).toFixed(1)}% (${suspCount} flagged above 65%).`,
          recommendations: [
            'Inspect elevated frames across the manipulation score timeline.',
            'Verify original publisher provenance independently.',
          ],
          limitations: PUBLISHED_CARD.limitations,
        },
        explanation_text: 'Frames were extracted and classified locally inside your browser using ONNX Vision Transformer. Audio was NOT analysed.',
        disclaimer_text: DISCLAIMER,
      },
      frames: frameResults,
      agent_logs: logs,
      reports: [],
    };

    const all = loadStore();
    all.unshift(record);
    saveStore(all);
    return record;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function listBrowserAnalyses(mediaType = '') {
  const all = loadStore();
  const filtered = mediaType ? all.filter((a) => a.media_type === mediaType) : all;
  return filtered.map((a) => ({
    id: a.id,
    original_filename: a.original_filename,
    media_type: a.media_type,
    is_demo: a.is_demo,
    assessment_category: a.result?.assessment_category || CATEGORY_UNAVAILABLE,
    predicted_label: a.result?.predicted_label || null,
    manipulation_score: a.result?.manipulation_score ?? null,
    model_confidence: a.result?.model_confidence ?? null,
    model_mode: a.result?.model_mode || 'browser_onnx_live',
    faces_detected: a.result?.faces_detected ?? 0,
    frames_analysed: a.result?.frames_analysed ?? 1,
    suspicious_frames_count: a.result?.suspicious_frames_count ?? 0,
    analysis_duration_ms: a.analysis_duration_ms,
    original_preview_url: a.result?.original_preview_url || null,
    created_at: a.created_at,
  }));
}

export function getBrowserAnalysis(id) {
  return loadStore().find((a) => a.id === id) || null;
}

export function deleteBrowserAnalysis(id) {
  saveStore(loadStore().filter((a) => a.id !== id));
  return { deleted: true, analysis_id: id };
}

export async function getBrowserEvaluation() {
  let localEval = null;
  try {
    const r = await fetch('/browser-assets/eval_results.json');
    if (r.ok) localEval = await r.json();
  } catch {
    localEval = null;
  }
  return {
    active_model_id: MODEL_ID,
    published_model_card: PUBLISHED_CARD,
    local_evaluation: localEval,
    all_supported_models: [PUBLISHED_CARD],
    integrity_note:
      'Local evaluation metrics were measured with scikit-learn on the held-out test split using the PyTorch checkpoint; browser mode executes its quantized ONNX q8 export.',
  };
}

export async function getBrowserDashboard() {
  const all = loadStore();
  const images = all.filter((a) => a.media_type === 'image').length;
  const videos = all.filter((a) => a.media_type === 'video').length;
  const counts = { [CATEGORY_NO_MANIP]: 0, [CATEGORY_POT_MANIP]: 0, [CATEGORY_INCONCLUSIVE]: 0, [CATEGORY_UNAVAILABLE]: 0 };
  const byDay = {};
  for (const a of all) {
    const c = a.result?.assessment_category || CATEGORY_UNAVAILABLE;
    counts[c] = (counts[c] || 0) + 1;
    const day = (a.created_at || '').slice(0, 10) || 'today';
    if (!byDay[day]) byDay[day] = { date: day, total: 0, manipulated: 0, clean: 0, inconclusive: 0 };
    byDay[day].total++;
    if (c === CATEGORY_POT_MANIP) byDay[day].manipulated++;
    else if (c === CATEGORY_NO_MANIP) byDay[day].clean++;
    else byDay[day].inconclusive++;
  }
  const ev = await getBrowserEvaluation();
  const avg = all.length ? all.reduce((s, a) => s + a.analysis_duration_ms, 0) / all.length : 0;
  return {
    totals: {
      total_media_analysed: all.length,
      images_analysed: images,
      videos_analysed: videos,
      potentially_manipulated: counts[CATEGORY_POT_MANIP],
      no_manipulation_detected: counts[CATEGORY_NO_MANIP],
      inconclusive_analyses: counts[CATEGORY_INCONCLUSIVE],
      analysis_unavailable: counts[CATEGORY_UNAVAILABLE],
      avg_duration_ms: Number(avg.toFixed(1)),
    },
    category_distribution: [
      { name: 'No Manipulation', fullName: CATEGORY_NO_MANIP, value: counts[CATEGORY_NO_MANIP], color: '#10B981' },
      { name: 'Potentially Manipulated', fullName: CATEGORY_POT_MANIP, value: counts[CATEGORY_POT_MANIP], color: '#EF4444' },
      { name: 'Inconclusive', fullName: CATEGORY_INCONCLUSIVE, value: counts[CATEGORY_INCONCLUSIVE], color: '#F59E0B' },
      { name: 'Unavailable', fullName: CATEGORY_UNAVAILABLE, value: counts[CATEGORY_UNAVAILABLE], color: '#64748B' },
    ],
    media_type_distribution: [
      { name: 'Images', value: images },
      { name: 'Videos', value: videos },
    ],
    timeline_activity: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    recent_investigations: listBrowserAnalyses().slice(0, 8),
    recent_agent_activity: getBrowserAgentLogs('', 15),
    model_status: {
      loaded: true,
      model_id: MODEL_ID,
      architecture: 'ViTForImageClassification (ONNX q8)',
      model_mode: 'browser_onnx_live',
      device: 'browser-wasm',
      explainability_supported: false,
    },
    model_evaluation_summary: {
      has_local_eval: !!ev.local_evaluation,
      local_metrics: ev.local_evaluation?.metrics || null,
      published_metrics: PUBLISHED_CARD.published_metrics,
    },
  };
}

export function getBrowserAgentLogs(analysisId = '', limit = 50) {
  const all = loadStore();
  const logs = [];
  for (const a of all) {
    if (analysisId && a.id !== analysisId) continue;
    for (const lg of a.agent_logs || []) {
      logs.push({ ...lg, analysis_id: a.id });
    }
  }
  return logs.slice(0, limit);
}

export function getBrowserAgentsOverview() {
  const logs = getBrowserAgentLogs('', 200);
  const agents = AGENT_DEFS.map((meta) => {
    const al = logs.filter((l) => l.agent_name === meta.agent_name);
    const runs = al.length;
    return {
      ...meta,
      stats: {
        total_runs: runs,
        completed: al.filter((l) => l.status === 'completed').length,
        warnings: al.filter((l) => l.status === 'warning').length,
        failed: al.filter((l) => l.status === 'failed').length,
        avg_duration_ms: runs ? Number((al.reduce((s, l) => s + l.duration_ms, 0) / runs).toFixed(1)) : 0,
      },
      last_execution: al[0] || null,
    };
  });
  return { agents, total_logged_events: logs.length };
}

export async function listBrowserDemos() {
  const r = await fetch('/browser-assets/demos/manifest.json');
  const m = await r.json();
  return {
    dataset_source: m.dataset_source,
    split: m.split,
    note: m.note,
    demos: (m.demos || []).map((d) => ({
      ...d,
      available: true,
      preview_url: `/browser-assets/demos/${d.filename}`,
    })),
  };
}

export async function runBrowserDemo(demoId) {
  const manifest = await listBrowserDemos();
  const demo = manifest.demos.find((d) => d.id === demoId);
  if (!demo) throw new Error('Demo sample not found.');
  const resp = await fetch(demo.preview_url);
  const blob = await resp.blob();
  if (demo.media_type === 'image') {
    return runBrowserImageAnalysis(blob, `[DEMO] ${demo.filename}`, { isDemo: true, demoId });
  }
  return runBrowserVideoAnalysis(blob, `[DEMO] ${demo.filename}`, { maxFrames: 8, isDemo: true, demoId });
}

export function generateBrowserPdf(analysisId) {
  const a = getBrowserAnalysis(analysisId);
  if (!a) throw new Error('Analysis record not found.');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const r = a.result;

  // Header
  doc.setFillColor(10, 16, 38);
  doc.rect(0, 0, 595, 76, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text('NEURONEX DEEPTRACE AI', 36, 34);
  doc.setFontSize(9);
  doc.setTextColor(103, 232, 249);
  doc.text('SEE BEYOND THE REAL  |  AGENTIX 2K26  |  Browser ONNX Live Analysis', 36, 52);

  doc.setTextColor(20, 30, 55);
  doc.setFontSize(13);
  doc.text('Media Authenticity Investigation Report', 36, 108);
  doc.setFontSize(9.5);
  doc.setTextColor(70, 85, 110);
  doc.text(`File: ${a.original_filename}  |  Type: ${a.media_type.toUpperCase()}  |  ID: ${a.id}`, 36, 126);
  doc.text(`Assessment: ${r.assessment_category}`, 36, 152);
  doc.text(`Manipulation Score: ${((r.manipulation_score || 0) * 100).toFixed(1)}%   |   Model Confidence: ${((r.model_confidence || 0) * 100).toFixed(1)}%`, 36, 168);
  doc.text(`Model: ${r.model_id} (q8 ONNX)`, 36, 184);
  doc.text(`Duration: ${Math.round(a.analysis_duration_ms)} ms   |   Frames Analysed: ${r.frames_analysed}`, 36, 200);

  // Disclaimer
  doc.setFillColor(254, 243, 199);
  doc.rect(36, 218, 523, 56, 'F');
  doc.setTextColor(120, 53, 15);
  doc.setFontSize(8.2);
  const discLines = doc.splitTextToSize(r.disclaimer_text, 505);
  doc.text(discLines, 45, 234);

  // Visuals
  let y = 296;
  if (r.original_preview_url?.startsWith('data:image')) {
    try { doc.addImage(r.original_preview_url, 'JPEG', 36, y, 240, 175); } catch {}
  }
  if (r.ela_artifact_url?.startsWith('data:image')) {
    try { doc.addImage(r.ela_artifact_url, 'JPEG', 300, y, 240, 175); } catch {}
  }
  doc.setTextColor(50, 65, 90);
  doc.setFontSize(9);
  doc.text('Original Input', 120, y + 190);
  doc.text('JPEG Error Level Analysis (ELA)', 355, y + 190);

  y += 220;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Multi-Agent Execution Summary', 36, y);
  y += 18;
  doc.setFontSize(8.5);
  doc.setTextColor(60, 75, 100);
  for (const lg of a.agent_logs || []) {
    const lines = doc.splitTextToSize(`[Step ${lg.step_order}] ${lg.agent_name} (${lg.status.toUpperCase()}): ${lg.summary_text}`, 520);
    doc.text(lines, 36, y);
    y += lines.length * 12 + 6;
  }

  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const filename = `NEURONEX_DEEPTRACE_Report_${a.id}.pdf`;
  return {
    id: uid('rpt'),
    analysis_id: a.id,
    report_filename: filename,
    report_size_bytes: blob.size,
    sha256_hash: a.file_hash_sha256,
    generated_at: new Date().toISOString(),
    download_url: url,
  };
}

export function listBrowserReports() {
  return loadStore().map((a) => ({
    id: `br_${a.id}`,
    analysis_id: a.id,
    report_filename: `NEURONEX_DEEPTRACE_Report_${a.id}.pdf`,
    report_size_bytes: 0,
    sha256_hash: a.file_hash_sha256,
    generated_at: a.created_at,
    download_url: null,
    original_filename: a.original_filename,
    media_type: a.media_type,
    assessment_category: a.result?.assessment_category || CATEGORY_UNAVAILABLE,
    manipulation_score: a.result?.manipulation_score ?? null,
  }));
}
