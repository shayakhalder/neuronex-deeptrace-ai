import { api, formatDuration, formatPct } from '../api/client';

const GEMINI_STORAGE_KEY = 'neuronex_gemini_cfg_v1';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fastest & Free Tier)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Smartest & Free Tier)' },
];

export function getGeminiSettings() {
  try {
    const raw = localStorage.getItem(GEMINI_STORAGE_KEY);
    if (!raw) return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
    const parsed = JSON.parse(raw);
    const savedModel = typeof parsed?.model === 'string' ? parsed.model.trim() : '';
    const validIds = GEMINI_MODELS.map((m) => m.id);
    return {
      apiKey: typeof parsed?.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: validIds.includes(savedModel) ? savedModel : DEFAULT_GEMINI_MODEL,
    };
  } catch {
    return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
  }
}

export function saveGeminiSettings({ apiKey, model }) {
  try {
    const cleanKey = String(apiKey || '').trim();
    const cleanModel = String(model || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    if (!cleanKey) {
      localStorage.removeItem(GEMINI_STORAGE_KEY);
      return { apiKey: '', model: cleanModel };
    }
    const payload = { apiKey: cleanKey, model: cleanModel };
    localStorage.setItem(GEMINI_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
  }
}

export function clearGeminiSettings() {
  try {
    localStorage.removeItem(GEMINI_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getContextSuggestions(pathname = '/') {
  if (pathname.startsWith('/results/')) {
    return [
      'Explain this scan result',
      'Is confidence the same as real probability?',
      'What are the limitations of this result?',
      'How can I download the PDF report?',
    ];
  }
  if (pathname === '/document-lab') {
    return [
      'How does fake document detection work?',
      'What is %%EOF incremental update check?',
      'Does it check official government databases?',
      'What are ELA red hotspot boxes?',
    ];
  }
  if (pathname === '/video-lab') {
    return [
      'How does video deepfake detection work?',
      'Do you analyze audio or voice?',
      'Why does the timeline show mixed scores?',
      'Which video formats are supported?',
    ];
  }
  if (pathname === '/evaluation') {
    return [
      'What is the model accuracy and F1-score?',
      'Why did you switch away from prithivMLmods?',
      'Which dataset was used to test the model?',
      'What is a confusion matrix?',
    ];
  }
  if (pathname === '/agents') {
    return [
      'Explain all 5 AI agents',
      'What does the Verification Agent do?',
      'How are the 6 document agents different?',
      'Are the agent logs real?',
    ];
  }
  return [
    'Explain my latest scan',
    'How does NEURONEX detect deepfakes?',
    'What is the model accuracy?',
    'How do I spot a fake document or PDF?',
  ];
}

function getPageLabel(pathname = '/') {
  if (pathname === '/') return 'Landing Page (Overview)';
  if (pathname === '/dashboard') return 'AI Dashboard';
  if (pathname === '/image-lab') return 'Image Detection Lab';
  if (pathname === '/video-lab') return 'Video Detection Lab';
  if (pathname === '/document-lab') return '6-Agent Document Verification Lab';
  if (pathname === '/forensic-workspace') return 'Forensic Workspace';
  if (pathname === '/agents') return 'Agent Activity Centre';
  if (pathname === '/reports') return 'Report Centre';
  if (pathname === '/evaluation') return 'Model Evaluation';
  if (pathname === '/about') return 'About NeuroNex';
  if (pathname.startsWith('/results/')) return `Analysis Results (${pathname.split('/').pop()})`;
  return pathname;
}

async function gatherLiveContext(pathname = '/') {
  const ctx = {
    pathname,
    pageLabel: getPageLabel(pathname),
    analyses: [],
    currentAnalysis: null,
    evaluation: null,
    isBrowserAI: true,
  };

  try {
    const health = await api.health();
    ctx.isBrowserAI = health?.status === 'browser_ai';
  } catch {
    ctx.isBrowserAI = true;
  }

  try {
    const listRes = await api.listAnalyses('');
    ctx.analyses = Array.isArray(listRes?.analyses)
      ? listRes.analyses
      : Array.isArray(listRes)
        ? listRes
        : [];
  } catch {
    ctx.analyses = [];
  }

  if (pathname.startsWith('/results/')) {
    const id = pathname.replace('/results/', '').split('/')[0];
    if (id) {
      try {
        ctx.currentAnalysis = await api.getAnalysis(id);
      } catch {
        ctx.currentAnalysis = ctx.analyses.find((a) => a.id === id) || null;
      }
    }
  }

  try {
    ctx.evaluation = await api.evaluation();
  } catch {
    ctx.evaluation = null;
  }

  return ctx;
}

function summarizeAnalysisForPrompt(record) {
  if (!record) return 'None';
  const r = record.result || {};
  const flags = Array.isArray(r.contradictions_or_warnings)
    ? r.contradictions_or_warnings.slice(0, 3).join(' | ')
    : '';
  return [
    `ID: ${record.id}`,
    `File: ${record.original_filename}`,
    `Type: ${record.media_type}`,
    `Assessment: ${r.assessment_category || 'N/A'}`,
    `Manipulation Score: ${r.manipulation_score != null ? formatPct(r.manipulation_score) : 'N/A'}`,
    `Model Confidence: ${r.model_confidence != null ? formatPct(r.model_confidence) : 'N/A'}`,
    `Faces Detected: ${r.faces_detected ?? 'N/A'}`,
    `Frames Analysed: ${r.frames_analysed ?? 'N/A'}`,
    `Suspicious Frames: ${r.suspicious_frames ?? 'N/A'}`,
    `Duration: ${formatDuration(record.analysis_duration_ms)}`,
    `Model: ${r.model_id || 'N/A'}`,
    flags ? `Notes/Warnings: ${flags}` : '',
  ]
    .filter(Boolean)
    .join('; ');
}

function buildSystemPrompt(ctx) {
  const evalMetrics = ctx.evaluation?.metrics || {};
  const evalSummary = evalMetrics.accuracy != null
    ? `Accuracy ${formatPct(evalMetrics.accuracy)}, Precision ${formatPct(evalMetrics.precision, 2)}, Recall ${formatPct(evalMetrics.recall)}, F1 ${formatPct(evalMetrics.f1_score, 2)}, ROC-AUC ${evalMetrics.roc_auc ?? 'N/A'}, Dataset: ${ctx.evaluation?.dataset || 'JamieWithofs/Deepfake-and-real-images (held-out test split, N=100)'}, Model: ${ctx.evaluation?.model_id || 'dima806/deepfake_vs_real_image_detection'}.`
    : 'Default model: dima806/deepfake_vs_real_image_detection (ViT-Base, held-out test split N=100: Accuracy 99.0%, Precision 98.04%, Recall 100%, F1 99.01%, ROC-AUC 1.0).';

  const latest = ctx.currentAnalysis || ctx.analyses[0] || null;
  return `You are the official AI assistant inside **NEURONEX DEEPTRACE AI** ("SEE BEYOND THE REAL."), built by Team NeuroNex (Dept. of AI & Data Science) for AGENTIX 2K26.

Answer the user's doubts clearly, warmly, accurately, and concisely like Gemini AI. Use clean formatting (short paragraphs, bullet points, bold key terms). Do not invent facts or benchmark numbers.

STRICT SCIENTIFIC HONESTY RULES:
1. Always remind users (when relevant) that AI detection is probabilistic and cannot guarantee authenticity.
2. Model softmax confidence is NOT the calibrated real-world probability that a media file is fake.
3. Audio/voice analysis is NOT implemented — visual-stream analysis only.
4. The Document Verification Lab checks file structure (%%EOF), metadata, ELA hotspots, Sobel sharpness, noise, and copy-move cloning — it does NOT verify documents against official government, bank, or university registries.
5. Valid result categories: "No manipulation detected by the model", "Potentially manipulated", "Inconclusive", "Analysis unavailable".

PLATFORM ARCHITECTURE:
- Mode right now: ${ctx.isBrowserAI ? 'Browser ONNX AI on Vercel ($0 serverless, model onnx-community/deepfake_vs_real_image_detection-ONNX q4 55MB)' : 'Local Python FastAPI + PyTorch ViT backend'}.
- 5 Media Agents: (1) Vision Agent (OpenCV YuNet DNN face detection + video frame sampling), (2) Forensic Analysis Agent (EXIF, ELA, 2D FFT, noise residuals), (3) Deepfake Detection Agent (ViT inference + Grad-CAM in Python backend), (4) Verification Agent (cross-checks outputs, catches contradictions like mixed video timelines), (5) Report Agent (structured report + PDF export).
- 6 Document Verification Agents (in /document-lab): Intake & Structure Agent (magic bytes, pdfjs-dist, %%EOF revision count), Metadata & Timeline Agent (EXIF/PDF dates, editor software), ELA & Compression Agent (localized red hotspot boxes), Sharpness & Edge Agent (Sobel gradient anomalies), Copy-Move Clone Agent (2D-gradient patch matching), Verification & Report Agent (weighted Risk Index + jsPDF export).
- Privacy & Security: extension allowlist, magic-byte checks, size/dimension caps, auto-deletion of raw uploads in backend, browser ONNX runs locally in the user's own device.
- Real Evaluation: ${evalSummary}
  Note: prithivMLmods/Deep-Fake-Detector-v2-Model was tested earlier and dropped because its id2label mapping was empirically inverted (ROC-AUC 0.062).

USER CONTEXT RIGHT NOW:
- Current page: ${ctx.pageLabel} (${ctx.pathname})
- Total analyses in history: ${ctx.analyses.length}
- Active/Latest scan: ${summarizeAnalysisForPrompt(latest)}`;
}

async function callGeminiLive(question, history, ctx, settings) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    settings.model || DEFAULT_GEMINI_MODEL
  )}:generateContent`;

  const recentHistory = (history || [])
    .slice(-8)
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));

  const payload = {
    system_instruction: {
      parts: [{ text: buildSystemPrompt(ctx) }],
    },
    contents: [
      ...recentHistory,
      { role: 'user', parts: [{ text: question }] },
    ],
    generationConfig: {
      temperature: 0.45,
      maxOutputTokens: 900,
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': settings.apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let errText = `Gemini API returned HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error?.message) errText = data.error.message;
    } catch {
      // ignore
    }
    throw new Error(errText);
  }

  const data = await res.json();
  const reply =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';

  if (!reply) {
    throw new Error('Gemini returned an empty response.');
  }

  return reply;
}

function buildScanExplanation(record, isCurrent) {
  if (!record) {
    return {
      text: `You haven't run any scan yet in this session.\n\nTry uploading a photo or running one of the **AGENTIX 2K26 Demo Scenarios** on the Landing Page — then ask me **"Explain my latest scan"** and I'll break down the exact score, confidence, and agent checks for you!`,
      actions: [
        { label: 'Open Image Lab', to: '/image-lab' },
        { label: 'Open Video Lab', to: '/video-lab' },
      ],
      followUps: ['How does NEURONEX detect deepfakes?', 'What is the model accuracy?'],
    };
  }

  const r = record.result || {};
  const label = isCurrent ? 'this active scan' : 'your latest scan';
  const scoreTxt = r.manipulation_score != null ? formatPct(r.manipulation_score) : 'N/A';
  const confTxt = r.model_confidence != null ? formatPct(r.model_confidence) : 'N/A';
  const lines = [
    `Here's a plain-English breakdown of **${label}** (\`${record.original_filename}\`):`,
    '',
    `- **Overall Assessment:** **${r.assessment_category || 'N/A'}**`,
    `- **Media Type:** ${String(record.media_type || 'unknown').toUpperCase()}  |  **Duration:** ${formatDuration(record.analysis_duration_ms)}`,
    `- **Manipulation Score:** **${scoreTxt}**  |  **Model Confidence:** **${confTxt}**`,
    `- **Faces Detected:** ${r.faces_detected ?? 'N/A'}  |  **Frames Analysed:** ${r.frames_analysed ?? 'N/A'}  |  **Suspicious Frames:** ${r.suspicious_frames ?? 'N/A'}`,
  ];

  if (r.assessment_category === 'Potentially manipulated') {
    lines.push(
      '',
      `**What this means:** The Vision Transformer detected visual patterns that resemble manipulated or AI-generated samples from its training data. However, **model confidence (${confTxt}) is NOT a guarantee** — heavy compression, filters, or unusual lighting can also raise scores.`
    );
  } else if (r.assessment_category === 'No manipulation detected by the model') {
    lines.push(
      '',
      `**What this means:** The model did not find strong manipulation indicators in the analysed visual frames. Still, no AI detector can guarantee 100% authenticity against unseen generators.`
    );
  } else if (r.assessment_category === 'Inconclusive') {
    lines.push(
      '',
      `**What this means:** The Verification Agent found insufficient or conflicting evidence (for example, low resolution, blur, missing faces, or mixed signals). Treat this carefully rather than forcing a guess.`
    );
  }

  if (record.media_type === 'video') {
    lines.push('', `**Note on video:** Audio/voice is **not** analysed — only extracted visual frames are scored.`);
  }

  if (Array.isArray(r.contradictions_or_warnings) && r.contradictions_or_warnings.length > 0) {
    lines.push('', `**Verification Agent notes:**`, ...r.contradictions_or_warnings.slice(0, 3).map((w) => `- ${w}`));
  }

  return {
    text: lines.join('\n'),
    actions: [
      { label: 'View Full Results', to: `/results/${record.id}` },
      { label: 'Open Report Centre', to: '/reports' },
    ],
    followUps: ['Is confidence the same as real probability?', 'What are the limitations?'],
  };
}

function buildKnowledgeReply(question, ctx) {
  const q = question.toLowerCase().trim();
  const evalMetrics = ctx.evaluation?.metrics || {};
  const acc = evalMetrics.accuracy != null ? formatPct(evalMetrics.accuracy) : '99.0%';
  const prec = evalMetrics.precision != null ? formatPct(evalMetrics.precision, 2) : '98.04%';
  const rec = evalMetrics.recall != null ? formatPct(evalMetrics.recall) : '100.0%';
  const f1 = evalMetrics.f1_score != null ? formatPct(evalMetrics.f1_score, 2) : '99.01%';
  const auc = evalMetrics.roc_auc != null ? String(evalMetrics.roc_auc) : '1.0';
  const evalModel = ctx.evaluation?.model_id || 'dima806/deepfake_vs_real_image_detection';

  const has = (...terms) => terms.some((t) => q.includes(t));

  // 1. Greetings
  if (/^(hi|hello|hey|hii|helo|namaste|yo|good\s*(morning|afternoon|evening))\b/.test(q) && q.length < 36) {
    return {
      text: `Hey! I'm your **NEURONEX AI Assistant**.\n\nI can help you with:\n- Explaining **your scan results** & why something got flagged\n- How the **5 media agents** & **6 document verification agents** work\n- **Model accuracy, Grad-CAM, ELA, FFT & limitations**\n- Running locally, presenting at **AGENTIX 2K26**, or spotting deepfakes in real life\n\n*Tip: Want full open-ended Gemini AI answers too? Click the **Settings (gear)** icon at the top to optionally connect your own free Google AI Studio key.*`,
      actions: [
        { label: 'Image Lab', to: '/image-lab' },
        { label: 'Document Lab', to: '/document-lab' },
      ],
      followUps: getContextSuggestions(ctx.pathname).slice(0, 3),
    };
  }

  // 2. Thanks / bye
  if (/\b(thanks|thank you|thx|awesome|great|cool|nice)\b/.test(q) && q.length < 40) {
    return {
      text: `You're welcome! Happy to help you crush **AGENTIX 2K26**. Ask me anytime if you have another doubt about a scan, agent, or deepfake concept.`,
      actions: [],
      followUps: ['How do I explain this project to judges?', 'Explain my latest scan'],
    };
  }

  // 3. Identity / Gemini question
  if (has('are you gemini', 'who are you', 'what are you', 'gemini api', 'api key', 'how does this chat')) {
    return {
      text: `Right now I'm running as the **NeuroNex Knowledge Agent** — a fast, zero-cost, offline-ready assistant built directly into your app that reads your **live scan history, evaluation metrics, and current page**.\n\nFor **live Gemini AI** (open-ended questions beyond deepfake forensics):\n1. Click the **Settings gear** icon in the chat header.\n2. Get a free API key from **aistudio.google.com/apikey**.\n3. Paste it into the box — it is saved **only in your own browser** (\`localStorage\`) and never committed to GitHub or any server.\n\nI always label clearly whether a reply came from the built-in **Knowledge Agent** or **Gemini AI Live** — zero fake claims.`,
      actions: [],
      followUps: ['Explain my latest scan', 'How does NEURONEX detect deepfakes?'],
    };
  }

  // 4. Current / latest scan / count
  if (
    has(
      'latest scan',
      'last scan',
      'this scan',
      'this result',
      'explain result',
      'explain my',
      'my result',
      'why was it flagged',
      'why flagged',
      'how many scans',
      'scan history'
    )
  ) {
    if (has('how many scans', 'scan history')) {
      const total = ctx.analyses.length;
      const imgs = ctx.analyses.filter((a) => a.media_type === 'image').length;
      const vids = ctx.analyses.filter((a) => a.media_type === 'video').length;
      const flagged = ctx.analyses.filter((a) => a.result?.assessment_category === 'Potentially manipulated').length;
      return {
        text: `Here is your current session history:\n\n- **Total media scans:** ${total}\n- **Images:** ${imgs}  |  **Videos:** ${vids}\n- **Potentially manipulated:** ${flagged}\n\n${total > 0 ? `Your most recent scan is **\`${ctx.analyses[0].original_filename}\`** (${ctx.analyses[0].result?.assessment_category || 'N/A'}).` : 'Run any demo or upload a file to populate real metrics.'}`,
        actions: [{ label: 'Open AI Dashboard', to: '/dashboard' }],
        followUps: ['Explain my latest scan', 'Open report centre'],
      };
    }
    const target = ctx.currentAnalysis || ctx.analyses[0] || null;
    return buildScanExplanation(target, Boolean(ctx.currentAnalysis));
  }

  // 5. Confidence vs Probability / false positive / limitations
  if (
    has(
      'confidence',
      'probability',
      '100%',
      'false positive',
      'false negative',
      'guarantee',
      'limitation',
      'accurate is it really',
      'can it be wrong',
      'trust the score'
    )
  ) {
    return {
      text: `Great scientific question! **No, model confidence is NOT the same as true real-world probability.**\n\n- A **Vision Transformer (ViT)** outputs raw *logits*, passed through **softmax** to sum to 100%. That number only reflects how strongly the input resembles its training classes (\`Real\` vs \`Fake\`).\n- **Overconfidence risk:** Social media compression, beauty filters, heavy cropping, or lighting extremes can occasionally trigger **false positives**.\n- **Unseen generators:** New diffusion/video generators not seen in training can cause **false negatives**.\n- That's why NEURONEX uses **4 honest categories**:\n  1. \`No manipulation detected by the model\`\n  2. \`Potentially manipulated\`\n  3. \`Inconclusive\`\n  4. \`Analysis unavailable\`\n\nAlways pair the score with metadata, source verification, and human judgment.`,
      actions: [{ label: 'View Model Evaluation', to: '/evaluation' }],
      followUps: ['What is the model accuracy?', 'Do you analyze audio?'],
    };
  }

  // 6. Audio / voice
  if (has('audio', 'voice', 'sound', 'speech', 'lip sync', 'lipsync', 'clone voice')) {
    return {
      text: `**Honest answer: No — audio/voice deepfake analysis is NOT implemented yet.**\n\nNEURONEX DEEPTRACE AI currently performs **visual-stream analysis only** (RGB images and extracted video frames).\n\nIf you mention this to AGENTIX judges, it's actually a strength: it shows **scientific integrity** instead of claiming capabilities you don't run. Audio spoofing (e.g., spectrogram CNN / wav2vec2) is a great item to list under *Future Scope*.`,
      actions: [{ label: 'Open Video Lab', to: '/video-lab' }],
      followUps: ['How does video deepfake detection work?', 'Explain all 5 AI agents'],
    };
  }

  // 7. Document Verification Lab / PDF / %%EOF / government registry
  if (
    has(
      'document',
      'pdf',
      'certificate',
      'invoice',
      'marksheet',
      'aadhaar',
      'passport',
      'id card',
      '%%eof',
      'eof',
      'copy-move',
      'copy move',
      'clone',
      'government',
      'registry',
      'official database',
      'fake doc'
    )
  ) {
    return {
      text: `The **AI Document Verification Lab** (\`/document-lab\`) uses **6 specialized forensic agents** to inspect PDF, JPG, JPEG, and PNG documents right inside your browser:\n\n1. **Intake & Structure Agent** — Validates magic bytes, renders PDF page 1 via \`pdfjs-dist\`, extracts text/fonts, and counts binary \`%%EOF\` markers (multiple markers can hint at incremental post-save edits).\n2. **Metadata & Timeline Agent** — Flags editing tools (e.g. Photoshop/Canva/GIMP) and suspicious date mismatches.\n3. **ELA & Compression Agent** — Re-encodes and highlights localized compression anomalies with **red hotspot boxes**.\n4. **Sharpness & Edge Agent** — Checks Sobel gradient variance for pasted text or mismatched sharpness.\n5. **Copy-Move Clone Agent** — Detects duplicated textured patches (2D-gradient filtered to avoid blank/border false alarms).\n6. **Verification & Report Agent** — Combines signals into a weighted **Risk Index (0–100)** and exports a PDF report.\n\n**Important limitation:** It **cannot** verify documents against official government, university, or bank registries — it checks *digital tampering clues*, not legal authenticity.`,
      actions: [{ label: 'Open Document Lab', to: '/document-lab' }],
      followUps: ['What are ELA red hotspot boxes?', 'How do I check if my image is fake?'],
    };
  }

  // 8. Model evaluation / accuracy / prithivMLmods / confusion matrix
  if (
    has(
      'accuracy',
      'precision',
      'recall',
      'f1',
      'roc',
      'auc',
      'confusion matrix',
      'benchmark',
      'metric',
      'dataset',
      'prithiv',
      'inverted',
      'dima806',
      'evaluation',
      'test split'
    )
  ) {
    return {
      text: `Here are the **real held-out test metrics** measured in this project (never fabricated):\n\n- **Model:** \`${evalModel}\` (\`ViTForImageClassification\`, Apache-2.0)\n- **Dataset:** \`JamieWithofs/Deepfake-and-real-images\` (held-out **test** split, N=100: 50 Real / 50 Fake)\n- **Accuracy:** **${acc}**\n- **Precision:** **${prec}**  |  **Recall:** **${rec}**\n- **F1-Score:** **${f1}**  |  **ROC-AUC:** **${auc}**\n- **Confusion Matrix:** \`[[49, 1], [0, 50]]\` (1 real image flagged, 0 fake images missed)\n\n**Engineering highlight for judges:** We also evaluated \`prithivMLmods/Deep-Fake-Detector-v2-Model\` and discovered its \`id2label\` mapping was **inverted** (ROC-AUC \`0.062\`, i.e., \`0.938\` inverted), so we switched our default backbone to \`dima806\`.`,
      actions: [{ label: 'Open Model Evaluation', to: '/evaluation' }],
      followUps: ['Is confidence the same as real probability?', 'Explain all 5 AI agents'],
    };
  }

  // 9. Explainability / Grad-CAM / ELA / FFT / Sobel
  if (has('grad-cam', 'gradcam', 'heatmap', 'ela', 'error level', 'fft', 'sobel', 'spectral', 'hotspot', 'attention', 'explainability')) {
    return {
      text: `NEURONEX combines **model explainability** with **classical image forensics**:\n\n- **Grad-CAM (Python Backend):** Computes gradients of the ViT prediction over the \`14×14\` image patch tokens to highlight which facial regions most influenced the model's decision. *(Note: highlighted regions show model attention — NOT definitive proof of manipulation.)*\n- **Error Level Analysis (ELA):** Re-saves the image at a known JPEG quality and computes the pixel difference. Freshly pasted text or edits often glow brighter (red hotspot boxes in Document Lab) because their compression history differs.\n- **2D FFT Spectral Analysis:** Inspects frequency distributions — some synthetic/GAN images leave subtle periodic high-frequency artifacts.\n- **Sobel / Noise Residuals:** Measures local edge sharpness and sensor-noise consistency across regions.`,
      actions: [{ label: 'Open Forensic Workspace', to: '/forensic-workspace' }],
      followUps: ['How does NEURONEX detect deepfakes?', 'What is the model accuracy?'],
    };
  }

  // 10. 5 Agents / orchestration
  if (has('agent', 'orchestrat', 'verification agent', 'vision agent', 'forensic agent', 'detection agent', 'report agent', 'multi-agent', 'logs')) {
    return {
      text: `NEURONEX uses **real programmatic multi-agent orchestration** (not fake animations!):\n\n1. **VISION AGENT** — OpenCV YuNet DNN face localization (5-point landmarks), video frame sampling, sharpness checks.\n2. **FORENSIC ANALYSIS AGENT** — Metadata/EXIF inspection, JPEG ELA, 2D FFT, and noise residuals.\n3. **DEEPFAKE DETECTION AGENT** — Runs the Vision Transformer (\`ViT-Base\`) and records confidence, device, and limitations.\n4. **VERIFICATION AGENT** — Cross-checks upstream outputs, detects contradictions (like mixed real+fake frames in Demo 3 video), and blocks overconfident claims when evidence is weak.\n5. **REPORT AGENT** — Compiles the structured assessment, limitations, recommendations, and downloadable PDF.\n\nEvery agent step writes a structured log entry that you can inspect live in the **Agent Activity Centre**.`,
      actions: [{ label: 'Inspect Agent Activity', to: '/agents' }],
      followUps: ['How are the 6 document agents different?', 'Explain my latest scan'],
    };
  }

  // 11. Video lab / timeline
  if (has('video', 'mp4', 'frame', 'timeline', 'mixed')) {
    return {
      text: `**Video Detection Lab** (\`/video-lab\`) analyses **MP4** videos frame-by-frame:\n\n1. Extracts frames at a configurable sampling interval (up to a safe frame cap so processing stays fast).\n2. Detects faces and runs deepfake scoring on each eligible frame.\n3. Builds a **frame-by-frame timeline chart** so you can spot *exact timestamps* where manipulation scores spike (for example, Demo 3 switches from real frames at \`0.0–1.5s\` to deepfake frames at \`2.0–3.5s\`).\n4. The **Verification Agent** flags high variance across frames.\n\n**Remember:** Audio tracks are **not** analysed — visual frames only.`,
      actions: [{ label: 'Open Video Lab', to: '/video-lab' }],
      followUps: ['Do you analyze audio?', 'Explain my latest scan'],
    };
  }

  // 12. How NEURONEX works / dual mode / browser ONNX / Vercel
  if (has('how does neuronex', 'how it works', 'detect deepfake', 'onnx', 'browser ai', 'vercel', 'architecture', 'tech stack', 'pipeline')) {
    return {
      text: `**NEURONEX DEEPTRACE AI** uses a smart **Dual-Mode AI Architecture**:\n\n- **Always-Online Vercel Mode (Active Free $0/mo):** Runs a real quantized **Vision Transformer ONNX model** (\`onnx-community/deepfake_vs_real_image_detection-ONNX\`, \`q4\`, ~55 MB) **directly inside your browser** via \`@huggingface/transformers\` + Canvas ELA/Sobel forensics + HTML5 video sampling + \`jsPDF\` reports.\n- **Local Python FastAPI Mode:** When your local Python backend is running, the frontend automatically connects for **PyTorch ViT + Grad-CAM + OpenCV YuNet DNN + SQLite + ReportLab PDF**.\n\nSupported media: **JPG, JPEG, PNG, MP4** (plus **PDF/images** in Document Lab).`,
      actions: [
        { label: 'Image Detection Lab', to: '/image-lab' },
        { label: 'About NeuroNex', to: '/about' },
      ],
      followUps: ['How to run locally?', 'What is the model accuracy?'],
    };
  }

  // 13. Privacy / Security
  if (has('privacy', 'secure', 'security', 'safe', 'upload stored', 'delete', 'magic byte', 'hack', 'data leak')) {
    return {
      text: `Security & privacy are built into NEURONEX:\n\n- **In Vercel Browser AI mode:** Your files are processed **locally inside your own browser tab** — images, videos, and documents are **not uploaded to any external server**.\n- **In Local FastAPI mode:** Strict extension allowlist, **magic-byte format validation** (blocks renamed executables), file-size & dimension caps, path-traversal guards, and **automatic deletion of raw temp uploads** after analysis.\n- **API keys (optional):** If you connect Gemini AI Live in this chat, your key is stored only in your own browser \`localStorage\`.`,
      actions: [],
      followUps: ['How does NEURONEX detect deepfakes?', 'Can I export a PDF report?'],
    };
  }

  // 14. PDF reports
  if (has('report', 'export', 'download', 'pdf report', 'print')) {
    return {
      text: `Yes! Every completed scan can generate a **downloadable PDF report**:\n\n- In **Browser AI mode** (Vercel), reports are generated instantly using **\`jsPDF\`** with the assessment, score, ELA visual comparison, disclaimer, and agent summary.\n- In **Local Python mode**, reports are generated using **ReportLab** and saved in the Report Centre.\n\nOpen any scan result or visit the **Report Centre** to export.`,
      actions: [{ label: 'Open Report Centre', to: '/reports' }],
      followUps: ['Explain my latest scan'],
    };
  }

  // 15. Local setup / run locally / PowerShell
  if (has('run local', 'localhost', 'windows', 'powershell', 'uvicorn', 'setup', 'install', 'backend', 'offline')) {
    return {
      text: `To run the full **Python FastAPI + PyTorch backend** locally on Windows:\n\n1. Open PowerShell in the project folder (\`neuronex-deeptrace\`).\n2. Activate & start backend:\n   \`.\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000\`\n   *(If you're already inside \`backend\\\`, use \`..\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000\`.)*\n3. Start frontend in a second terminal inside \`frontend\\\`:\n   \`npm run dev\`\n\nOn Vercel, **you don't need to run anything** — the Browser ONNX AI handles scans automatically 24/7.`,
      actions: [],
      followUps: ['How does NEURONEX detect deepfakes?'],
    };
  }

  // 16. Presentation / Judges / Real-life use cases / About team
  if (has('judge', 'presentation', 'pitch', 'agentix', 'real life', 'real-life', 'use case', 'team', 'neuronex', 'who built', 'about')) {
    return {
      text: `**NEURONEX DEEPTRACE AI** was built by **Team NeuroNex** (Dept. of AI & Data Science) for **AGENTIX 2K26**.\n\n**Strongest real-life uses:**\n- **Journalism & fact-checking** — Quick first-pass triage on viral photos/videos.\n- **Campus & HR document screening** — Spotting edited certificates, marksheets, or invoices.\n- **Fraud awareness & cyber safety** — Flagging suspicious manipulated media before sharing.\n- **Research education** — Teaching multi-agent orchestration, Grad-CAM, and honest AI uncertainty.\n\n**Best talking points for judges:**\n1. Real pretrained ViT + real held-out eval (**${acc}** acc, **${f1}** F1).\n2. Caught an **inverted label bug** in \`prithivMLmods\` empirically!\n3. Runs **real 5-agent media** + **6-agent document** pipelines with honest disclaimers.`,
      actions: [{ label: 'About NeuroNex', to: '/about' }],
      followUps: ['What is the model accuracy?', 'Explain all 5 AI agents'],
    };
  }

  // 17. General deepfake education (GAN, diffusion, spot manually)
  if (has('what is a deepfake', 'deepfake mean', 'gan', 'diffusion', 'spot a deepfake', 'spot fake', 'manual', 'identify fake')) {
    return {
      text: `A **deepfake** is media (image, video, or audio) synthetically generated or altered using deep learning — commonly **GANs** (Generative Adversarial Networks), **Diffusion models**, or **face-swap autoencoders**.\n\n**Quick clues to spot them manually:**\n- **Eyes & teeth:** Asymmetric reflections, unnatural blinking, or slightly warped teeth.\n- **Edges & lighting:** Mismatched shadows around the jawline, ears, hairline, or collar.\n- **Hands & backgrounds:** Extra fingers, bent straight lines, or garbled text.\n- **Metadata & context:** Reverse-image search, check original source, and run a forensic check in NEURONEX for second-opinion signals.`,
      actions: [
        { label: 'Test an Image', to: '/image-lab' },
        { label: 'Verify a Document', to: '/document-lab' },
      ],
      followUps: ['How does NEURONEX detect deepfakes?', 'Is confidence the same as real probability?'],
    };
  }

  // 18. Animations question
  if (has('animation', 'dust', 'splash', 'portal', 'intro', 'transition')) {
    return {
      text: `NEURONEX includes 3 visual transitions:\n\n1. **IntroSplash** — Plays on initial page open or refresh.\n2. **DetectionPortal** — Plays when clicking **START DETECTION** or **New Scan**.\n3. **Cosmic Dust Transition** — Plays whenever you switch between labs or pages.\n\nIf you don't see the latest visuals yet, try a hard refresh (**\`Ctrl + Shift + R\`** on Windows or **\`Cmd + Shift + R\`** on Mac) to bypass the browser cache.`,
      actions: [{ label: 'Try Image Lab', to: '/image-lab' }],
      followUps: ['How does NEURONEX detect deepfakes?'],
    };
  }

  // Fallback — helpful, honest, and points to Gemini AI Live option
  return {
    text: `I want to give you an honest answer instead of guessing! As the built-in **NeuroNex Knowledge Agent**, I specialize in **deepfakes, your scan results, our 5+6 AI agents, model metrics, document forensics, security, and AGENTIX 2K26**.\n\nFor open-ended questions like *"${question.slice(0, 80)}${question.length > 80 ? '…' : ''}"*, you can click the **Settings (gear)** icon at the top of this chat to connect your own free **Google Gemini API key** — then I'll answer anything live using Gemini AI!\n\nOr pick a topic below:`,
    actions: [
      { label: 'Image Lab', to: '/image-lab' },
      { label: 'Document Lab', to: '/document-lab' },
    ],
    followUps: [
      'Explain my latest scan',
      'What is the model accuracy?',
      'How does fake document detection work?',
    ],
  };
}

export async function askChatAgent({ question, history = [], pathname = '/' }) {
  const cleanQ = String(question || '').trim();
  if (!cleanQ) {
    return {
      text: 'Ask me anything about deepfakes, your scan results, document forensics, or how NEURONEX works!',
      mode: 'knowledge_agent',
      modelLabel: 'NeuroNex Knowledge Agent',
      actions: [],
      followUps: getContextSuggestions(pathname),
    };
  }

  const ctx = await gatherLiveContext(pathname);
  const geminiCfg = getGeminiSettings();

  if (geminiCfg.apiKey) {
    try {
      const reply = await callGeminiLive(cleanQ, history, ctx, geminiCfg);
      return {
        text: reply,
        mode: 'gemini_live',
        modelLabel: geminiCfg.model,
        actions: [],
        followUps: getContextSuggestions(pathname).slice(0, 2),
      };
    } catch (err) {
      const fallback = buildKnowledgeReply(cleanQ, ctx);
      return {
        text: `*(Gemini AI Live couldn't reach the API: ${err.message}. Showing built-in Knowledge Agent answer below — check your key in Settings if needed.)*\n\n${fallback.text}`,
        mode: 'knowledge_agent',
        modelLabel: 'Knowledge Agent (Fallback)',
        actions: fallback.actions,
        followUps: fallback.followUps,
        error: err.message,
      };
    }
  }

  const kb = buildKnowledgeReply(cleanQ, ctx);
  return {
    text: kb.text,
    mode: 'knowledge_agent',
    modelLabel: 'NeuroNex Knowledge Agent',
    actions: kb.actions,
    followUps: kb.followUps,
  };
}
