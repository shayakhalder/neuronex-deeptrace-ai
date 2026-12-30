import React, { useRef, useState } from 'react';
import {
  FileCheck2,
  UploadCloud,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Info,
  Download,
  Loader2,
  Play,
  FileText,
  X,
} from 'lucide-react';
import { analyzeDocument, exportDocumentReportPdf } from '../ai/documentEngine';
import ComparisonSlider from '../components/ComparisonSlider';
import ResultBadge from '../components/ResultBadge';
import AgentPipelineViz from '../components/AgentPipelineViz';
import { formatBytes, formatDuration } from '../api/client';

const AGENT_STAGES = [
  'AGENT 1 — DOCUMENT INTAKE: Validating PDF/image binary structure',
  'AGENT 2 — FORENSIC COMPRESSION: Computing JPEG ELA & 8×8 hotspot grid',
  'AGENT 3 — LAYOUT & CLONE: Checking Sobel edges, noise CV & copy-move patches',
  'AGENT 4 — METADATA & TEXT: Auditing software tags, dates & PDF fonts',
  'AGENT 5 — AI VISUAL VERIFICATION: Running contextual ONNX ViT screening',
  'AGENT 6 — DOCUMENT AUDITOR: Fusing evidence & generating verdict',
];

const DOC_DEMOS = [
  {
    id: 'doc-clean',
    badge: 'CLEAN PDF CONTROL',
    title: 'DEMO A — Unmodified Certificate PDF',
    desc: 'Single-revision ReportLab PDF certificate with clean metadata, matching dates, and uniform layout.',
    url: '/browser-assets/demos/doc_demo_clean.pdf',
    filename: 'doc_demo_clean.pdf',
    mime: 'application/pdf',
  },
  {
    id: 'doc-tampered',
    badge: 'SPLICED TEST SAMPLE',
    title: 'DEMO B — Tampered Invoice (Controlled Test)',
    desc: 'Controlled test invoice with altered red total ($9,475), pasted APPROVED stamp, mismatched noise/ELA, and Photoshop EXIF tag.',
    url: '/browser-assets/demos/doc_demo_tampered.jpg',
    filename: 'doc_demo_tampered.jpg',
    mime: 'image/jpeg',
  },
];

export default function DocumentLabPage() {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [runViT, setRunViT] = useState(true);
  const [running, setRunning] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [layer, setLayer] = useState('anomaly_overlay');

  const pickFile = (cand) => {
    setError('');
    if (!cand) {
      setFile(null);
      return;
    }
    const ext = cand.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
      setError(`Unsupported format '.${ext}'. Allowed: PDF, JPG, JPEG, PNG.`);
      return;
    }
    if (cand.size > 20 * 1024 * 1024) {
      setError('Document exceeds 20 MB browser analysis limit.');
      return;
    }
    setFile(cand);
  };

  const runPipeline = async (blob, name) => {
    setError('');
    setResult(null);
    setRunning(true);
    setStageIdx(0);
    const timer = setInterval(() => {
      setStageIdx((s) => Math.min(AGENT_STAGES.length - 1, s + 1));
    }, 650);
    try {
      const res = await analyzeDocument(blob, name, { runViT });
      setResult(res);
      setLayer('anomaly_overlay');
    } catch (err) {
      setError(err.message || 'Document verification failed.');
    } finally {
      clearInterval(timer);
      setRunning(false);
    }
  };

  const handleAnalyzeUpload = async () => {
    if (!file) return;
    await runPipeline(file, file.name);
  };

  const handleRunDemo = async (demo) => {
    try {
      const resp = await fetch(demo.url);
      if (!resp.ok) throw new Error('Demo document asset not found.');
      const blob = await resp.blob();
      await runPipeline(new File([blob], demo.filename, { type: demo.mime }), `[DEMO] ${demo.filename}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const riskColor =
    !result ? 'text-white'
      : result.risk_score >= 45 ? 'text-rose-400'
      : result.risk_score >= 20 ? 'text-amber-300'
      : 'text-emerald-300';

  const layerMap = result ? {
    anomaly_overlay: { src: result.images.anomaly_overlay, label: 'ELA Anomaly Hotspots' },
    ela_map: { src: result.images.ela_map, label: 'JPEG ELA Map (15×)' },
    edge_map: { src: result.images.edge_map, label: '2D Sobel Edge Map' },
  } : {};

  return (
    <div className="space-y-6">
      <div>
        <div className="lab-label mb-1">6-AGENT FORENSIC DOCUMENT INTELLIGENCE</div>
        <h1 className="font-display text-3xl font-bold text-white flex items-center gap-3">
          <FileCheck2 className="w-8 h-8 text-cyanx" />
          AI Document Verification Lab
        </h1>
        <p className="text-sm text-slate-400 mt-1 max-w-3xl">
          Upload a <strong className="text-slate-200">PDF, JPG, JPEG, or PNG</strong> document (certificates, invoices, letters, contracts, ID scans). Six specialized agents inspect binary PDF revisions, software/date metadata, localized JPEG ELA hotspots, 2D Sobel sharpness, noise divergence, and copy-move patch cloning — entirely inside your browser with full privacy.
        </p>
      </div>

      {/* Upload / Scanning Card */}
      {running ? (
        <div className="glass-card rounded-2xl p-6 relative overflow-hidden border border-cyanx/35 space-y-4">
          <div className="scan-beam" />
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-cyanx animate-spin" />
            <div className="font-display text-lg font-semibold text-white">Running 6-Agent Document Forensic Audit</div>
          </div>
          <div className="space-y-2">
            {AGENT_STAGES.map((st, idx) => (
              <div
                key={st}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                  idx < stageIdx
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                    : idx === stageIdx
                      ? 'bg-cyanx/10 border-cyanx/45 text-cyanx'
                      : 'bg-white/[0.02] border-white/10 text-slate-500'
                }`}
              >
                {idx < stageIdx ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : idx === stageIdx ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <span className="w-4 h-4 rounded-full border border-slate-600 shrink-0" />}
                <span>{st}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files?.[0]); }}
            className={`rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
              dragging
                ? 'border-cyanx bg-cyanx/10'
                : file
                  ? 'border-emerald-400/50 bg-emerald-500/[0.04]'
                  : 'border-white/20 bg-navy-900/40 hover:border-cyanx/50 hover:bg-navy-900/70'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            {file ? (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                  <FileText className="w-7 h-7" />
                </div>
                <div className="text-left min-w-0 max-w-md">
                  <div className="text-sm font-semibold text-white truncate">{file.name}</div>
                  <div className="text-xs font-mono text-slate-400 mt-0.5">{formatBytes(file.size)} • Ready for 6-agent audit</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); pickFile(null); }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-electric/25 to-cyanx/20 border border-cyanx/30 flex items-center justify-center text-cyanx mb-4">
                  <UploadCloud className="w-7 h-7" />
                </div>
                <div className="font-display text-lg font-semibold text-white">Drop PDF or document image here</div>
                <div className="text-xs font-mono text-slate-400 mt-1.5">Allowed: PDF, JPG, JPEG, PNG • Max 20 MB • Processed 100% locally in your browser</div>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={runViT}
                onChange={(e) => setRunViT(e.target.checked)}
                className="accent-cyan-400 w-4 h-4 rounded"
              />
              Include contextual ONNX ViT visual check (Agent 5 — first run downloads 55 MB once)
            </label>
            <button
              type="button"
              onClick={handleAnalyzeUpload}
              disabled={!file || running}
              className="btn-primary disabled:opacity-50"
            >
              <FileCheck2 className="w-4 h-4" />
              VERIFY DOCUMENT
            </button>
          </div>
        </div>
      )}

      {/* Built-in Demo Documents */}
      {!running && (
        <div className="space-y-3">
          <div className="lab-label">BUILT-IN CONTROLLED DOCUMENT TESTS</div>
          <div className="grid md:grid-cols-2 gap-4">
            {DOC_DEMOS.map((d) => (
              <div key={d.id} className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-3">
                <div>
                  <span className="inline-block px-2 py-0.5 rounded bg-cyanx/10 border border-cyanx/25 text-[10px] font-mono text-cyanx mb-2">
                    {d.badge}
                  </span>
                  <div className="font-display font-semibold text-base text-white">{d.title}</div>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{d.desc}</p>
                </div>
                <div className="flex items-center gap-2.5 pt-1">
                  <button type="button" onClick={() => handleRunDemo(d)} className="btn-primary !py-2 !px-4 !text-xs">
                    <Play className="w-3.5 h-3.5" /> Run 6-Agent Audit
                  </button>
                  <a href={d.url} target="_blank" rel="noreferrer" className="btn-secondary !py-2 !px-3.5 !text-xs">
                    View Sample
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full Verification Results */}
      {result && (
        <div className="space-y-6 pt-2">
          {/* Verdict Banner */}
          <div className="glass-card rounded-2xl p-6 border border-cyanx/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="lab-label">DOCUMENT VERIFICATION VERDICT</div>
                <ResultBadge category={result.assessment} size="lg" />
                <div className="text-xs font-mono text-slate-400">
                  {result.filename} • {result.format.toUpperCase()} • {result.page_count} page(s) • {result.width}×{result.height}px • {formatDuration(result.duration_ms)}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="text-right font-mono">
                  <div className="text-[11px] text-slate-400">FORENSIC RISK INDEX</div>
                  <div className={`text-4xl font-bold ${riskColor}`}>{result.risk_score}<span className="text-lg text-slate-500">/100</span></div>
                </div>
                <button
                  type="button"
                  onClick={() => exportDocumentReportPdf(result)}
                  className="btn-secondary !py-2 !px-4 !text-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF Report
                </button>
              </div>
            </div>

            <div className="rounded-xl p-3.5 bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>{result.disclaimer}</span>
            </div>
          </div>

          {/* Visual Inspection Slider + Detected Factors */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="glass-card rounded-2xl p-5 lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="lab-label">FORENSIC LAYER INSPECTION</div>
                  <h2 className="font-display text-lg font-semibold text-white">Document Comparison Slider</h2>
                </div>
                <div className="flex gap-1.5">
                  {[
                    { key: 'anomaly_overlay', label: 'Hotspots' },
                    { key: 'ela_map', label: 'ELA Map' },
                    { key: 'edge_map', label: 'Edges' },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setLayer(t.key)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-mono ${
                        layer === t.key ? 'bg-cyanx/20 text-cyanx border border-cyanx/40' : 'bg-white/5 text-slate-400 border border-white/10'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <ComparisonSlider
                leftSrc={result.images.original}
                rightSrc={layerMap[layer]?.src}
                leftLabel="Original Document"
                rightLabel={layerMap[layer]?.label}
              />
            </div>

            <div className="space-y-5 lg:col-span-5">
              {/* Evidence Breakdown */}
              <div className="glass-card rounded-2xl p-5 space-y-3">
                <div className="lab-label">DETECTED SIGNALS ({result.evidence_items.length})</div>
                {result.evidence_items.length === 0 ? (
                  <div className="text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    No strong tampering signals triggered across structure, metadata, ELA, noise, or copy-move checks.
                  </div>
                ) : (
                  result.evidence_items.map((ev, i) => (
                    <div
                      key={i}
                      className={`rounded-xl p-3 border text-xs ${
                        ev.severity === 'high'
                          ? 'bg-rose-500/10 border-rose-400/35 text-rose-200'
                          : ev.severity === 'medium'
                            ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="font-semibold flex items-center justify-between gap-2">
                        <span>{ev.factor}</span>
                        <span className="font-mono text-[10px] uppercase opacity-80">{ev.severity}</span>
                      </div>
                      <div className="mt-1 opacity-90">{ev.detail}</div>
                    </div>
                  ))
                )}
              </div>

              {/* Technical Telemetry */}
              <div className="glass-card rounded-2xl p-5 space-y-2">
                <div className="lab-label">TECHNICAL INDICATORS</div>
                {[
                  ['ELA Mean / Grid Std', `${result.metrics.ela_mean_error} / ${result.metrics.ela_grid_std}`],
                  ['ELA Hotspot Cells', `${result.metrics.hotspot_cells_count} / 64`],
                  ['Noise Grid CV', result.metrics.noise_grid_cv],
                  ['Edge Sharpness', result.metrics.sharpness_laplacian],
                  ['Copy-Move Pairs', result.metrics.duplicate_textured_patches],
                  ['PDF %%EOF Revisions', result.pdf_structure?.eof_count ?? 'N/A'],
                  ['Date Mismatch (days)', result.date_mismatch_days ?? 'N/A'],
                  ['Contextual ViT Score', result.vit_check?.available ? `${(result.vit_check.fake_score * 100).toFixed(1)}%` : 'Skipped / N/A'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs border-b border-white/5 pb-1.5 last:border-0">
                    <span className="text-slate-400">{k}</span>
                    <span className="font-mono text-white">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Metadata & PDF Text */}
          <div className="grid lg:grid-cols-2 gap-5">
            <div className="glass-card rounded-2xl p-5 space-y-2.5">
              <div className="lab-label">EXTRACTED METADATA</div>
              {Object.keys(result.metadata_fields).length > 0 ? (
                Object.entries(result.metadata_fields).map(([k, v]) => (
                  <div key={k} className="text-xs border-b border-white/5 pb-1.5 last:border-0">
                    <span className="font-mono text-[10px] text-cyanx block">{k}</span>
                    <span className="text-slate-200 break-all">{String(v)}</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-slate-400">No EXIF or PDF Info metadata tags found.</div>
              )}
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-2.5">
              <div className="lab-label">RECOMMENDED NEXT STEPS</div>
              {result.recommendations.map((rec) => (
                <div key={rec} className="text-xs text-slate-300 flex items-start gap-2">
                  <Info className="w-4 h-4 text-cyanx shrink-0 mt-0.5" />
                  <span>{rec}</span>
                </div>
              ))}
              {result.pdf_text && (
                <div className="mt-3 pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1">
                  <div className="font-mono text-[10px] text-slate-300">
                    PDF TEXT LAYER: {result.pdf_text.text_length} chars • {result.pdf_text.fonts_count} font(s)
                  </div>
                  <div className="italic line-clamp-3">{result.pdf_text.sample_text || 'No selectable text found (rasterized image PDF).'}</div>
                </div>
              )}
            </div>
          </div>

          {/* 6-Agent Trace */}
          <div className="space-y-3">
            <div>
              <div className="lab-label">PROGRAMMATIC AUDIT LOG</div>
              <h2 className="font-display text-xl font-semibold text-white">Six-Agent Document Verification Trace</h2>
            </div>
            <AgentPipelineViz logs={result.agent_logs} />
          </div>
        </div>
      )}
    </div>
  );
}
