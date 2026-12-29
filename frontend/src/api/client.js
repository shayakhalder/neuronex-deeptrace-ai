import {
  deleteBrowserAnalysis,
  generateBrowserPdf,
  getBrowserAgentLogs,
  getBrowserAgentsOverview,
  getBrowserAnalysis,
  getBrowserDashboard,
  getBrowserEvaluation,
  listBrowserAnalyses,
  listBrowserDemos,
  listBrowserReports,
  runBrowserDemo,
  runBrowserImageAnalysis,
  runBrowserVideoAnalysis,
} from '../ai/browserEngine';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const FORCE_BROWSER_AI = import.meta.env.VITE_BROWSER_AI === 'true';

let modePromise = null;
let resolvedMode = FORCE_BROWSER_AI ? 'browser' : 'unknown'; // 'live' | 'browser'

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const ct = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (data?.detail) message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      } else {
        const text = await res.text().catch(() => '');
        if (text && !text.includes('<!doctype html')) message = text.slice(0, 240);
      }
    } catch {
      // keep default
    }
    throw new Error(message);
  }
  if (!ct.includes('application/json')) {
    throw new Error('Expected JSON response');
  }
  return res.json();
}

async function detectMode() {
  if (FORCE_BROWSER_AI) {
    resolvedMode = 'browser';
    return 'browser';
  }
  if (resolvedMode !== 'unknown') return resolvedMode;
  if (!modePromise) {
    modePromise = (async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2000);
        await fetchJson(`${API_BASE}/api/health`, { signal: ctrl.signal });
        clearTimeout(timer);
        resolvedMode = 'live';
      } catch {
        // No Python server reachable (e.g., deployed free on Vercel) -> real Browser ONNX AI mode!
        resolvedMode = 'browser';
      }
      return resolvedMode;
    })();
  }
  return modePromise;
}

export const api = {
  isBrowserAI: () => resolvedMode === 'browser',

  health: async () => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(`${API_BASE}/api/health`);
    }
    return {
      status: 'browser_ai',
      service: 'NEURONEX DEEPTRACE AI',
      model: {
        loaded: true,
        model_id: 'onnx-community/deepfake_vs_real_image_detection-ONNX',
        architecture: 'ViTForImageClassification (ONNX q8, Browser)',
        model_mode: 'browser_onnx_live',
        device: 'browser-wasm',
        explainability_supported: false,
      },
      privacy: {
        persist_raw_uploads_default: false,
        external_media_transmission: false,
        audio_analysis_supported: false,
      },
    };
  },

  dashboardStats: async () => {
    const mode = await detectMode();
    return mode === 'live' ? fetchJson(`${API_BASE}/api/dashboard/stats`) : getBrowserDashboard();
  },

  listAnalyses: async (mediaType = '') => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(`${API_BASE}/api/analyses${mediaType ? `?media_type=${encodeURIComponent(mediaType)}` : ''}`);
    }
    return listBrowserAnalyses(mediaType);
  },

  getAnalysis: async (id) => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(`${API_BASE}/api/analyses/${encodeURIComponent(id)}`);
    }
    const found = getBrowserAnalysis(id);
    if (!found) throw new Error('Analysis record not found in local browser history.');
    return found;
  },

  deleteAnalysis: async (id) => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(`${API_BASE}/api/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    return deleteBrowserAnalysis(id);
  },

  analyzeImage: async (file) => {
    const mode = await detectMode();
    if (mode === 'live') {
      const fd = new FormData();
      fd.append('file', file);
      return fetchJson(`${API_BASE}/api/analyze/image`, { method: 'POST', body: fd });
    }
    return runBrowserImageAnalysis(file, file.name);
  },

  analyzeVideo: async (file, { frameInterval = 15, maxFrames = 8 } = {}) => {
    const mode = await detectMode();
    if (mode === 'live') {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('frame_interval', String(frameInterval));
      fd.append('max_frames', String(maxFrames));
      return fetchJson(`${API_BASE}/api/analyze/video`, { method: 'POST', body: fd });
    }
    return runBrowserVideoAnalysis(file, file.name, { maxFrames });
  },

  listDemos: async () => {
    const mode = await detectMode();
    return mode === 'live' ? fetchJson(`${API_BASE}/api/demos`) : listBrowserDemos();
  },

  runDemo: async (demoId) => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(`${API_BASE}/api/demos/${encodeURIComponent(demoId)}/run`, { method: 'POST' });
    }
    return runBrowserDemo(demoId);
  },

  agentsOverview: async () => {
    const mode = await detectMode();
    return mode === 'live' ? fetchJson(`${API_BASE}/api/agents/overview`) : getBrowserAgentsOverview();
  },

  agentLogs: async (analysisId = '', limit = 50) => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(
        `${API_BASE}/api/agents/logs?limit=${limit}${analysisId ? `&analysis_id=${encodeURIComponent(analysisId)}` : ''}`
      );
    }
    return getBrowserAgentLogs(analysisId, limit);
  },

  listReports: async () => {
    const mode = await detectMode();
    return mode === 'live' ? fetchJson(`${API_BASE}/api/reports`) : listBrowserReports();
  },

  generateReport: async (analysisId) => {
    const mode = await detectMode();
    if (mode === 'live') {
      return fetchJson(`${API_BASE}/api/reports/${encodeURIComponent(analysisId)}/generate`, { method: 'POST' });
    }
    return generateBrowserPdf(analysisId);
  },

  evaluation: async () => {
    const mode = await detectMode();
    return mode === 'live' ? fetchJson(`${API_BASE}/api/evaluation`) : getBrowserEvaluation();
  },
};

export function formatPct(val, digits = 1) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'N/A';
  return `${(Number(val) * 100).toFixed(digits)}%`;
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms) {
  if (!ms && ms !== 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
