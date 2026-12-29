import React, { useEffect, useState } from 'react';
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
import { AlertTriangle, CheckCircle2, Database, Cpu } from 'lucide-react';
import { api, formatPct } from '../api/client';
import MetricCard from '../components/MetricCard';

export default function EvaluationPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.evaluation()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="py-20 text-center text-sm font-mono text-slate-400">Loading evaluation metrics...</div>;
  }

  const local = data?.local_evaluation;
  const card = data?.published_model_card;
  const cm = local?.confusion_matrix;

  return (
    <div className="space-y-6">
      <div>
        <div className="lab-label mb-1">SCIENTIFIC BENCHMARKING &amp; CONCEPT DRIFT</div>
        <h1 className="font-display text-3xl font-bold text-white">Model Evaluation &amp; Performance</h1>
        <p className="text-sm text-slate-400 mt-1">
          {data?.integrity_note}
        </p>
      </div>

      {/* Real Local Evaluation Section */}
      <div className="glass-card rounded-2xl p-6 space-y-5 border border-cyanx/25">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="lab-label">REAL LOCAL TEST-SPLIT EXECUTION</div>
            <h2 className="font-display text-xl font-bold text-white mt-1">
              {local ? `${local.model_id}` : 'No Local Evaluation Run Found'}
            </h2>
            {local && (
              <p className="text-xs text-slate-400 mt-1 font-mono">
                Dataset: {local.dataset.id} ({local.dataset.split} split) • N={local.dataset.samples_evaluated} ({local.dataset.samples_real} Real, {local.dataset.samples_fake} Fake) • Threshold={local.dataset.decision_threshold}
              </p>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-mono text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" /> MEASURED WITH SCIKIT-LEARN
          </span>
        </div>

        {local ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <MetricCard label="Accuracy" value={formatPct(local.metrics.accuracy)} accent="cyan" />
              <MetricCard label="Precision" value={formatPct(local.metrics.precision)} accent="blue" />
              <MetricCard label="Recall" value={formatPct(local.metrics.recall)} accent="violet" />
              <MetricCard label="F1-Score" value={formatPct(local.metrics.f1_score)} accent="emerald" />
              <MetricCard label="ROC-AUC" value={local.metrics.roc_auc.toFixed(4)} accent="amber" />
            </div>

            <div className="grid lg:grid-cols-2 gap-5">
              {/* Confusion Matrix */}
              <div className="rounded-2xl p-5 bg-navy-900/60 border border-white/10">
                <div className="lab-label mb-3">CONFUSION MATRIX (ACTUAL VS PREDICTED)</div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono">
                  <div />
                  <div className="text-slate-400 py-2">Pred: Real</div>
                  <div className="text-slate-400 py-2">Pred: Fake</div>

                  <div className="text-slate-400 flex items-center justify-end pr-2">Actual: Real</div>
                  <div className="rounded-xl p-5 bg-emerald-500/15 border border-emerald-400/35">
                    <div className="text-2xl font-bold text-emerald-300">{cm.tn}</div>
                    <div className="text-[10px] text-slate-400 mt-1">True Negative</div>
                  </div>
                  <div className="rounded-xl p-5 bg-rose-500/15 border border-rose-400/30">
                    <div className="text-2xl font-bold text-rose-300">{cm.fp}</div>
                    <div className="text-[10px] text-slate-400 mt-1">False Positive</div>
                  </div>

                  <div className="text-slate-400 flex items-center justify-end pr-2">Actual: Fake</div>
                  <div className="rounded-xl p-5 bg-amber-500/15 border border-amber-400/30">
                    <div className="text-2xl font-bold text-amber-300">{cm.fn}</div>
                    <div className="text-[10px] text-slate-400 mt-1">False Negative</div>
                  </div>
                  <div className="rounded-xl p-5 bg-cyanx/15 border border-cyanx/40">
                    <div className="text-2xl font-bold text-cyanx">{cm.tp}</div>
                    <div className="text-[10px] text-slate-400 mt-1">True Positive</div>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-4 text-[11px] font-mono text-slate-400">
                  <span>Mean CPU Latency: <strong className="text-white">{local.latency_stats_ms.mean} ms</strong></span>
                  <span>P95: <strong className="text-white">{local.latency_stats_ms.p95} ms</strong></span>
                </div>
              </div>

              {/* ROC Curve */}
              <div className="rounded-2xl p-5 bg-navy-900/60 border border-white/10">
                <div className="lab-label mb-3">ROC CURVE (AUC = {local.metrics.roc_auc.toFixed(4)})</div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={local.roc_curve}>
                      <defs>
                        <linearGradient id="rocFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00E5FF" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#00E5FF" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="fpr" type="number" domain={[0, 1]} stroke="#64748B" fontSize={11} label={{ value: 'False Positive Rate', position: 'insideBottom', offset: -2, fill: '#94A3B8', fontSize: 10 }} />
                      <YAxis dataKey="tpr" type="number" domain={[0, 1]} stroke="#64748B" fontSize={11} label={{ value: 'TPR', angle: -90, position: 'insideLeft', fill: '#94A3B8', fontSize: 10 }} />
                      <Tooltip contentStyle={{ background: '#081026', border: '1px solid rgba(0,229,255,0.3)', borderRadius: 10, fontSize: 12 }} />
                      <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#64748B" strokeDasharray="4 4" />
                      <Area type="monotone" dataKey="tpr" name="True Positive Rate" stroke="#00E5FF" fill="url(#rocFill)" strokeWidth={2.4} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="rounded-xl p-3.5 bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{local.caveat}</span>
            </div>
          </>
        ) : (
          <div className="text-sm text-slate-400 py-6">
            Run <code className="font-mono text-cyanx">python backend/scripts/evaluate_model.py</code> to compute real metrics on the held-out test split.
          </div>
        )}
      </div>

      {/* Published Upstream Model Card */}
      {card && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="lab-label">UPSTREAM PUBLISHED MODEL CARD (REFERENCE ONLY)</div>
              <h2 className="font-display text-xl font-bold text-white mt-1">{card.model_id}</h2>
              <p className="text-xs text-slate-400 mt-1">
                Architecture: {card.architecture} • Base: {card.base_model} • Support: {card.published_test_support.toLocaleString()} samples
              </p>
            </div>
            <a href={card.published_source} target="_blank" rel="noreferrer" className="btn-secondary !py-2 !px-4 !text-xs">
              Hugging Face Card
            </a>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['Published Accuracy', formatPct(card.published_metrics.accuracy, 2)],
              ['Macro Precision', formatPct(card.published_metrics.macro_precision, 2)],
              ['Macro Recall', formatPct(card.published_metrics.macro_recall, 2)],
              ['Macro F1-Score', formatPct(card.published_metrics.macro_f1, 2)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl p-4 bg-white/[0.03] border border-white/10">
                <div className="text-[10px] font-mono uppercase text-slate-400">{k}</div>
                <div className="font-display text-2xl font-bold text-white mt-1">{v}</div>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-2">
            <div className="lab-label">DOCUMENTED LIMITATIONS &amp; CONCEPT DRIFT</div>
            {card.limitations.map((lim) => (
              <div key={lim} className="text-xs text-slate-300 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>{lim}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Architecture Notes */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-5 flex items-start gap-3">
          <Database className="w-5 h-5 text-cyanx shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 leading-relaxed">
            <div className="font-display font-semibold text-white text-sm mb-1">Dataset Split Integrity</div>
            Train (140,002), validation (39,428), and test (10,905) splits remain strictly separated. Local evaluation reads exclusively from the held-out <code className="font-mono text-cyanx">test</code> split.
          </div>
        </div>
        <div className="glass-card rounded-2xl p-5 flex items-start gap-3">
          <Cpu className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 leading-relaxed">
            <div className="font-display font-semibold text-white text-sm mb-1">Modular Model Switching</div>
            Swap checkpoints anytime via <code className="font-mono text-cyanx">DEEPFAKE_MODEL_ID</code> or <code className="font-mono text-cyanx">MODEL_LOCAL_DIR</code> in <code className="font-mono text-cyanx">.env</code> — supporting custom fine-tuned Hugging Face ViT checkpoints.
          </div>
        </div>
      </div>
    </div>
  );
}
