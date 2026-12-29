import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Microscope, ArrowRight, FileSearch } from 'lucide-react';
import { api, formatPct } from '../api/client';
import ComparisonSlider from '../components/ComparisonSlider';
import ResultBadge from '../components/ResultBadge';

export default function ForensicWorkspacePage() {
  const [list, setList] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [layer, setLayer] = useState('ela');

  useEffect(() => {
    api.listAnalyses().then((items) => {
      setList(items);
      if (items.length > 0) setSelectedId(items[0].id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    api.getAnalysis(selectedId).then(setDetail).catch(() => {});
  }, [selectedId]);

  const res = detail?.result;
  const meta = res?.metadata_findings || {};
  const metrics = res?.forensic_metrics || {};
  const exif = meta.exif_fields || {};

  const layerOptions = [
    { key: 'ela', label: 'Error Level Analysis (ELA)', src: res?.ela_artifact_url },
    { key: 'fft', label: '2D FFT Frequency Spectrum', src: res?.fft_artifact_url },
    { key: 'overlay', label: 'Grad-CAM Attention Overlay', src: res?.overlay_artifact_url },
    { key: 'heatmap', label: 'Raw Attention Heatmap', src: res?.heatmap_artifact_url },
    { key: 'annotated', label: 'YuNet Face Landmarks', src: res?.annotated_preview_url },
  ];
  const currentLayer = layerOptions.find((l) => l.key === layer) || layerOptions[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="lab-label mb-1">SIGNAL, SPECTRAL &amp; METADATA INSPECTION</div>
          <h1 className="font-display text-3xl font-bold text-white">AI Forensic Workspace</h1>
          <p className="text-sm text-slate-400 mt-1">
            Inspect pixel compression residuals, 2D FFT spectral distributions, EXIF provenance tags, and ViT patch attention maps side by side.
          </p>
        </div>

        {list.length > 0 && (
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="bg-navy-900 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white max-w-xs"
          >
            {list.map((it) => (
              <option key={it.id} value={it.id}>
                {it.original_filename} ({formatPct(it.manipulation_score)})
              </option>
            ))}
          </select>
        )}
      </div>

      {!detail ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-3">
          <FileSearch className="w-10 h-10 text-cyanx/60 mx-auto" />
          <div className="font-display text-lg font-semibold text-white">No Forensic Case Loaded</div>
          <p className="text-sm text-slate-400">
            Run an image or video analysis to unlock ELA, 2D FFT, EXIF, and Grad-CAM workspace inspection.
          </p>
          <Link to="/image-lab" className="btn-primary !text-xs inline-flex mt-2">
            Open Image Detection Lab
          </Link>
        </div>
      ) : (
        <>
          <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Microscope className="w-5 h-5 text-cyanx" />
              <div>
                <div className="font-display font-semibold text-white">{detail.original_filename}</div>
                <div className="text-xs font-mono text-slate-400">
                  SHA-256: {detail.file_hash_sha256.slice(0, 24)}... • {detail.width}×{detail.height}px
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <ResultBadge category={res?.assessment_category} size="sm" />
              <Link to={`/results/${detail.id}`} className="text-xs text-cyanx hover:underline inline-flex items-center gap-1">
                Full Report <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="glass-card rounded-2xl p-5 lg:col-span-8 space-y-4">
              <div className="flex flex-wrap gap-2">
                {layerOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setLayer(opt.key)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-mono transition-all ${
                      layer === opt.key
                        ? 'bg-cyanx/20 text-cyanx border border-cyanx/45'
                        : 'bg-white/5 text-slate-400 border border-white/10 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <ComparisonSlider
                leftSrc={res?.original_preview_url}
                rightSrc={currentLayer.src}
                leftLabel="Original Reference"
                rightLabel={currentLayer.label}
              />
            </div>

            <div className="space-y-5 lg:col-span-4">
              <div className="glass-card rounded-2xl p-5 space-y-2.5">
                <div className="lab-label">COMPUTED SIGNAL METRICS</div>
                {[
                  ['ELA Mean Error', metrics.ela_mean_error],
                  ['ELA Std Deviation', metrics.ela_std_error],
                  ['ELA P95 Error', metrics.ela_p95_error],
                  ['ELA High-Error Ratio', metrics.ela_high_error_ratio !== undefined ? formatPct(metrics.ela_high_error_ratio, 2) : 'N/A'],
                  ['FFT High Freq Energy', metrics.fft_high_freq_energy],
                  ['FFT High/Low Ratio', metrics.fft_high_to_low_ratio],
                  ['Noise Grid Mean Var', metrics.noise_grid_mean_var],
                  ['Noise Grid CV', metrics.noise_grid_cv],
                  ['Face/BG Noise Ratio', metrics.face_to_background_noise_ratio ?? 'N/A'],
                  ['Sharpness (Laplacian)', metrics.image_blur_score ?? 'N/A'],
                  ['Anomaly Level', String(metrics.anomaly_level || 'N/A').toUpperCase()],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs border-b border-white/5 pb-1.5 last:border-0">
                    <span className="text-slate-400">{k}</span>
                    <span className="font-mono text-white">{v ?? '—'}</span>
                  </div>
                ))}
              </div>

              <div className="glass-card rounded-2xl p-5 space-y-2.5">
                <div className="lab-label">EXIF &amp; CONTAINER METADATA</div>
                {Object.keys(exif).length > 0 ? (
                  Object.entries(exif).map(([k, v]) => (
                    <div key={k} className="text-xs border-b border-white/5 pb-1.5 last:border-0">
                      <div className="text-slate-400 font-mono text-[10px]">{k}</div>
                      <div className="text-slate-200 break-all">{String(v)}</div>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-slate-400">
                    No EXIF metadata tags were present in this media file. Absence of EXIF is common across social media downloads and AI exports.
                  </div>
                )}
                {(meta.software_or_ai_flags || []).length > 0 && (
                  <div className="mt-2 p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-xs text-amber-200">
                    <strong>Software Flag:</strong> {meta.software_or_ai_flags.join(', ')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
