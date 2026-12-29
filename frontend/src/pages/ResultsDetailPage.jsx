import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  ArrowLeft,
  Download,
  FileText,
  AlertTriangle,
  Info,
  Loader2,
  CheckCircle2,
  VolumeX,
} from 'lucide-react';
import { api, formatBytes, formatDateTime, formatDuration, formatPct } from '../api/client';
import ResultBadge from '../components/ResultBadge';
import ComparisonSlider from '../components/ComparisonSlider';
import AgentPipelineViz from '../components/AgentPipelineViz';

export default function ResultsDetailPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [compareMode, setCompareMode] = useState('overlay');
  const [genLoading, setGenLoading] = useState(false);
  const [reportUrl, setReportUrl] = useState(null);

  useEffect(() => {
    setLoading(true);
    setError('');
    api.getAnalysis(id)
      .then((d) => {
        setData(d);
        if (!d.result?.overlay_artifact_url && d.result?.ela_artifact_url) {
          setCompareMode('ela');
        }
        if (d.reports?.length) setReportUrl(d.reports[0].download_url);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleGeneratePdf = async () => {
    setGenLoading(true);
    try {
      const rep = await api.generateReport(id);
      setReportUrl(rep.download_url);
      if (rep.download_url?.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = rep.download_url;
        a.download = rep.report_filename || `NEURONEX_DEEPTRACE_Report_${id}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(rep.download_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      alert(`Failed to generate report: ${err.message}`);
    } finally {
      setGenLoading(false);
    }
  };

  if (loading) {
    return <div className="py-24 text-center text-sm font-mono text-slate-400">Loading investigation {id}...</div>;
  }

  if (error || !data) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <div className="text-rose-300 text-sm mb-4">{error || 'Analysis not found.'}</div>
        <Link to="/dashboard" className="btn-secondary !text-xs">Back to Dashboard</Link>
      </div>
    );
  }

  const res = data.result;
  const meta = res?.metadata_findings || {};
  const metrics = res?.forensic_metrics || {};
  const verification = res?.verification || {};
  const repSum = res?.report_summary || {};

  const rightImgMap = {
    overlay: { src: res?.overlay_artifact_url, label: 'Grad-CAM Overlay' },
    heatmap: { src: res?.heatmap_artifact_url, label: 'Attention Heatmap' },
    annotated: { src: res?.annotated_preview_url, label: 'YuNet Face Landmarks' },
    ela: { src: res?.ela_artifact_url, label: 'JPEG ELA Map' },
    fft: { src: res?.fft_artifact_url, label: '2D FFT Spectrum' },
  };
  const selectedRight = rightImgMap[compareMode] || rightImgMap.overlay;

  const timelineData = (data.frames || []).map((f) => ({
    frame: `F${f.frame_index}`,
    time: `${f.timestamp_sec}s`,
    score: f.manipulation_score !== null ? Number((f.manipulation_score * 100).toFixed(1)) : 0,
    suspicious: f.is_suspicious,
  }));

  return (
    <div className="space-y-6">
      {/* Top bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyanx mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white break-all">
              {data.original_filename}
            </h1>
            {data.is_demo && (
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono bg-violetx/20 text-violet-300 border border-violetx/40">
                AGENTIX DEMO
              </span>
            )}
          </div>
          <div className="text-xs font-mono text-slate-400 mt-1">
            ID: {data.id} • {data.media_type.toUpperCase()} • {data.width}×{data.height}px • {formatBytes(data.file_size_bytes)} • {formatDateTime(data.created_at)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {reportUrl && (
            <a href={reportUrl} target="_blank" rel="noreferrer" className="btn-secondary !py-2.5 !px-4 !text-xs">
              <Download className="w-3.5 h-3.5" /> Download PDF
            </a>
          )}
          <button onClick={handleGeneratePdf} disabled={genLoading} className="btn-primary !py-2.5 !px-4 !text-xs">
            {genLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            {reportUrl ? 'Regenerate PDF' : 'Generate PDF Report'}
          </button>
        </div>
      </div>

      {/* Assessment Banner */}
      <div className="glass-card rounded-2xl p-6 border border-cyanx/25 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="lab-label">OVERALL ASSESSMENT</div>
            <ResultBadge category={res?.assessment_category} size="lg" />
          </div>
          <div className="text-right font-mono">
            <div className="text-[11px] text-slate-400">MANIPULATION CLASS SCORE</div>
            <div className="text-3xl font-bold text-white">{formatPct(res?.manipulation_score)}</div>
            <div className="text-[10px] text-amber-300/90">Softmax score ≠ true fake probability</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-2">
          {[
            { k: 'Predicted Label', v: res?.predicted_label || 'N/A' },
            { k: 'Model Confidence', v: formatPct(res?.model_confidence) },
            { k: 'Faces Detected', v: String(res?.faces_detected ?? 0) },
            { k: 'Frames Analysed', v: String(res?.frames_analysed ?? 1) },
            { k: 'Suspicious Frames', v: String(res?.suspicious_frames_count ?? 0) },
            { k: 'Duration', v: formatDuration(data.analysis_duration_ms) },
          ].map((s) => (
            <div key={s.k} className="rounded-xl p-3 bg-white/[0.03] border border-white/10">
              <div className="text-[10px] font-mono uppercase text-slate-400">{s.k}</div>
              <div className="text-sm font-semibold text-white mt-0.5 font-mono">{s.v}</div>
            </div>
          ))}
        </div>

        {/* Probabilistic Disclaimer */}
        <div className="rounded-xl p-3.5 bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
          <span>{res?.disclaimer_text}</span>
        </div>

        {data.media_type === 'video' && (
          <div className="rounded-xl p-3 bg-slate-800/70 border border-white/10 text-xs text-slate-300 flex items-center gap-2">
            <VolumeX className="w-4 h-4 text-cyanx shrink-0" />
            <span>
              <strong>Audio notice:</strong>{' '}
              {data.has_audio_track
                ? 'This video contains an audio stream. Audio deepfake detection is NOT implemented and audio was NOT analysed.'
                : 'No audio track detected. Visual frame analysis only.'}
            </span>
          </div>
        )}
      </div>

      {/* Visual Comparison & Explainability */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="glass-card rounded-2xl p-5 lg:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="lab-label">VISUAL EXPLAINABILITY</div>
              <h2 className="font-display text-lg font-semibold text-white">Interactive Layer Comparison</h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'overlay', label: 'Grad-CAM' },
                { key: 'heatmap', label: 'Heatmap' },
                { key: 'annotated', label: 'Faces' },
                { key: 'ela', label: 'ELA' },
                { key: 'fft', label: '2D FFT' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setCompareMode(t.key)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-mono transition-colors ${
                    compareMode === t.key
                      ? 'bg-cyanx/20 text-cyanx border border-cyanx/40'
                      : 'bg-white/5 text-slate-400 border border-white/10 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <ComparisonSlider
            leftSrc={res?.original_preview_url}
            rightSrc={selectedRight.src}
            leftLabel="Original"
            rightLabel={selectedRight.label}
          />

          <div className="rounded-xl p-3 bg-white/[0.02] border border-white/10 text-xs text-slate-300 flex items-start gap-2">
            <Info className="w-4 h-4 text-cyanx shrink-0 mt-0.5" />
            <div>
              <strong className="text-white">Method:</strong> {res?.explanation_method || 'N/A'}.{' '}
              {res?.explanation_text}
            </div>
          </div>
        </div>

        {/* Metadata & Raw Scores */}
        <div className="space-y-5 lg:col-span-4">
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="lab-label">MODEL OUTPUT DETAILS</div>
            <div className="text-xs font-mono text-slate-300 break-all">{res?.model_id}</div>
            <div className="text-[11px] text-slate-400">
              Mode: <span className="text-cyanx font-mono">{res?.model_mode}</span> • Device: <span className="font-mono">{res?.inference_device?.toUpperCase()}</span>
            </div>
            {res?.raw_scores && Object.keys(res.raw_scores).length > 0 && (
              <div className="space-y-2 pt-2">
                {Object.entries(res.raw_scores).map(([lbl, val]) => (
                  <div key={lbl}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300">{lbl}</span>
                      <span className="font-mono text-white">{formatPct(val, 2)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-electric to-cyanx"
                        style={{ width: `${Math.max(1, val * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="lab-label">TECHNICAL FORENSIC INDICATORS</div>
            {[
              ['EXIF Metadata', meta.exif_present ? 'Present' : 'Absent / Stripped'],
              ['Camera Make/Model', meta.camera_make_model_present ? 'Found' : 'Not found'],
              ['Forensic Anomaly', String(metrics.anomaly_level || 'N/A').toUpperCase()],
              ['ELA Mean / P95', `${metrics.ela_mean_error ?? 'N/A'} / ${metrics.ela_p95_error ?? 'N/A'}`],
              ['FFT High/Low Ratio', metrics.fft_high_to_low_ratio ?? 'N/A'],
              ['Noise Grid CV', metrics.noise_grid_cv ?? 'N/A'],
              ['Evidence Sufficiency', `${verification.evidence_sufficiency || 'N/A'} (${verification.evidence_sufficiency_score ?? '—'})`],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-xs border-b border-white/5 pb-1.5 last:border-0">
                <span className="text-slate-400">{k}</span>
                <span className="font-mono text-slate-200">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Video Frame-by-Frame Timeline */}
      {data.media_type === 'video' && timelineData.length > 0 && (
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="lab-label">FRAME-BY-FRAME ANALYSIS</div>
              <h2 className="font-display text-lg font-semibold text-white">Manipulation Score Timeline</h2>
            </div>
            <div className="text-xs font-mono text-slate-400">
              {data.fps} fps • {data.duration_sec}s • interval={data.frame_interval_used}
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineData}>
                <defs>
                  <linearGradient id="frameGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7C5CFF" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#00E5FF" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#64748B" fontSize={11} unit="%" />
                <Tooltip contentStyle={{ background: '#081026', border: '1px solid rgba(0,229,255,0.3)', borderRadius: 10, fontSize: 12 }} />
                <ReferenceLine y={65} stroke="#EF4444" strokeDasharray="5 5" label={{ value: '65% Flag Threshold', fill: '#FCA5A5', fontSize: 10 }} />
                <Area type="monotone" dataKey="score" name="Fake Score %" stroke="#00E5FF" fill="url(#frameGrad)" strokeWidth={2.2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {data.frames.map((f) => (
              <div
                key={f.frame_index}
                className={`rounded-xl overflow-hidden border ${
                  f.is_suspicious ? 'border-rose-400/50 bg-rose-500/5' : 'border-white/10 bg-navy-900/50'
                }`}
              >
                <div className="aspect-video bg-black relative">
                  {f.frame_artifact_url && (
                    <img src={f.frame_artifact_url} alt={`Frame ${f.frame_index}`} className="w-full h-full object-cover" />
                  )}
                  <span className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[9px] font-mono ${f.is_suspicious ? 'bg-rose-600 text-white' : 'bg-emerald-600/90 text-white'}`}>
                    {formatPct(f.manipulation_score, 0)}
                  </span>
                </div>
                <div className="p-2 text-[10px] font-mono flex justify-between text-slate-300">
                  <span>F{f.frame_index} ({f.timestamp_sec}s)</span>
                  <span>{f.faces_detected}f</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Executive Summary & Verification Audit */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="lab-label">VERIFICATION AGENT AUDIT</div>
          <h3 className="font-display text-lg font-semibold text-white">Checks, Contradictions &amp; Uncertainty</h3>
          {(verification.checks_passed || []).map((c) => (
            <div key={c} className="text-xs text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{c}</span>
            </div>
          ))}
          {(verification.contradictions || []).map((c) => (
            <div key={c} className="text-xs text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span><strong>Contradiction:</strong> {c}</span>
            </div>
          ))}
          {(verification.uncertainty_reasons || []).map((c) => (
            <div key={c} className="text-xs text-amber-300 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{c}</span>
            </div>
          ))}
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="lab-label">REPORT AGENT SYNTHESIS</div>
          <h3 className="font-display text-lg font-semibold text-white">Summary &amp; Recommendations</h3>
          <p className="text-xs text-slate-300 leading-relaxed">{repSum.executive_summary}</p>
          <ul className="space-y-1.5 pt-2">
            {(repSum.recommendations || []).map((r) => (
              <li key={r} className="text-xs text-slate-300 flex items-start gap-2">
                <span className="text-cyanx">•</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Multi-Agent Trace */}
      <div className="space-y-3">
        <div>
          <div className="lab-label">PROGRAMMATIC EXECUTION LOG</div>
          <h2 className="font-display text-xl font-semibold text-white">Five-Agent Collaboration Trace</h2>
        </div>
        <AgentPipelineViz logs={data.agent_logs} />
      </div>
    </div>
  );
}
