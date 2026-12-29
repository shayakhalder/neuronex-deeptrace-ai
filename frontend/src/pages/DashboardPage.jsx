import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import {
  Files,
  Image as ImageIcon,
  Video,
  AlertTriangle,
  HelpCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { api, formatDateTime, formatDuration, formatPct } from '../api/client';
import MetricCard from '../components/MetricCard';
import ResultBadge from '../components/ResultBadge';

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    api.dashboardStats()
      .then((d) => setData(d))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return <div className="py-20 text-center text-sm font-mono text-slate-400">Loading live SQLite analytics...</div>;
  }

  if (error || !data) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <div className="text-rose-300 text-sm mb-4">Failed to load dashboard: {error}</div>
        <button onClick={load} className="btn-secondary !text-xs">Retry</button>
      </div>
    );
  }

  const t = data.totals;
  const nonZeroCats = data.category_distribution.filter((c) => c.value > 0);
  const localMetrics = data.model_evaluation_summary?.local_metrics;
  const pubMetrics = data.model_evaluation_summary?.published_metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="lab-label mb-1">REAL-TIME DATABASE TELEMETRY</div>
          <h1 className="font-display text-3xl font-bold text-white">AI Dashboard</h1>
          <p className="text-sm text-slate-400 mt-1">
            All metrics and charts are computed strictly from recorded SQLite analyses — zero invented statistics.
          </p>
        </div>
        <button onClick={load} className="btn-secondary !py-2 !px-4 !text-xs self-start">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard label="Total Analysed" value={t.total_media_analysed} subtext={`Avg time: ${formatDuration(t.avg_duration_ms)}`} icon={Files} accent="cyan" />
        <MetricCard label="Images" value={t.images_analysed} subtext="JPG / JPEG / PNG" icon={ImageIcon} accent="blue" />
        <MetricCard label="Videos" value={t.videos_analysed} subtext="MP4 frame-sampled" icon={Video} accent="violet" />
        <MetricCard label="Potentially Manip." value={t.potentially_manipulated} subtext="Above threshold" icon={AlertTriangle} accent="rose" />
        <MetricCard label="Inconclusive" value={t.inconclusive_analyses} subtext="Uncertainty / review" icon={HelpCircle} accent="amber" />
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="glass-card rounded-2xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="lab-label">TEMPORAL THROUGHPUT</div>
              <h2 className="font-display text-lg font-semibold text-white">Daily Detection Activity</h2>
            </div>
          </div>
          {data.timeline_activity.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.timeline_activity}>
                  <defs>
                    <linearGradient id="nxCyan" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#00E5FF" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#00E5FF" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="nxRose" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EF4444" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ background: '#081026', border: '1px solid rgba(0,229,255,0.25)', borderRadius: 12, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="total" name="Total Scans" stroke="#00E5FF" fill="url(#nxCyan)" strokeWidth={2} />
                  <Area type="monotone" dataKey="manipulated" name="Potentially Manipulated" stroke="#EF4444" fill="url(#nxRose)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              No analyses recorded yet. Run an image, video, or demo scan to populate live telemetry.
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="lab-label">ASSESSMENT SPLIT</div>
          <h2 className="font-display text-lg font-semibold text-white mb-4">Category Distribution</h2>
          {nonZeroCats.length > 0 ? (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={nonZeroCats} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={3}>
                      {nonZeroCats.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#081026', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 10, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {data.category_distribution.map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-300">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                      {c.name}
                    </span>
                    <span className="font-mono text-white">{c.value}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500 text-center">
              Run your first analysis to view category distribution.
            </div>
          )}
        </div>
      </div>

      {/* Model Performance & Media Split Row */}
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="glass-card rounded-2xl p-5">
          <div className="lab-label">MODALITY SPLIT</div>
          <h2 className="font-display text-lg font-semibold text-white mb-4">Images vs Videos</h2>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.media_type_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="name" stroke="#64748B" fontSize={12} />
                <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={{ background: '#081026', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 10, fontSize: 12 }} />
                <Bar dataKey="value" radius={[8, 8, 0, 0]} fill="#7C5CFF" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5 lg:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="lab-label">MODEL PERFORMANCE SNAPSHOT</div>
                <h2 className="font-display text-lg font-semibold text-white">
                  {data.model_status?.model_id}
                </h2>
              </div>
              <Link to="/evaluation" className="text-xs text-cyanx hover:underline inline-flex items-center gap-1">
                Full Evaluation <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 mt-4">
              <div className="rounded-xl p-4 bg-white/[0.03] border border-white/10">
                <div className="text-[11px] font-mono text-cyanx mb-2">
                  LOCAL HELD-OUT TEST RUN
                </div>
                {localMetrics ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div><span className="text-slate-400">Accuracy:</span> <strong className="text-white font-mono">{formatPct(localMetrics.accuracy)}</strong></div>
                    <div><span className="text-slate-400">F1-Score:</span> <strong className="text-white font-mono">{formatPct(localMetrics.f1_score)}</strong></div>
                    <div><span className="text-slate-400">Precision:</span> <strong className="text-white font-mono">{formatPct(localMetrics.precision)}</strong></div>
                    <div><span className="text-slate-400">ROC-AUC:</span> <strong className="text-white font-mono">{localMetrics.roc_auc?.toFixed(3)}</strong></div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">Not executed yet. Run scripts/evaluate_model.py.</div>
                )}
              </div>
              <div className="rounded-xl p-4 bg-white/[0.03] border border-white/10">
                <div className="text-[11px] font-mono text-violet-300 mb-2">
                  UPSTREAM PUBLISHED MODEL CARD
                </div>
                {pubMetrics ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div><span className="text-slate-400">Accuracy:</span> <strong className="text-white font-mono">{formatPct(pubMetrics.accuracy)}</strong></div>
                    <div><span className="text-slate-400">Macro F1:</span> <strong className="text-white font-mono">{formatPct(pubMetrics.macro_f1)}</strong></div>
                    <div><span className="text-slate-400">Precision:</span> <strong className="text-white font-mono">{formatPct(pubMetrics.macro_precision)}</strong></div>
                    <div><span className="text-slate-400">Recall:</span> <strong className="text-white font-mono">{formatPct(pubMetrics.macro_recall)}</strong></div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No published card registered for this model ID.</div>
                )}
              </div>
            </div>
          </div>
          <div className="mt-4 text-[11px] text-slate-500">
            Published model-card benchmarks and local evaluation runs are tracked separately for scientific transparency.
          </div>
        </div>
      </div>

      {/* Recent Investigations Table */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="lab-label">DETECTION HISTORY</div>
            <h2 className="font-display text-lg font-semibold text-white">Recent Investigations</h2>
          </div>
          <Link to="/reports" className="text-xs text-cyanx hover:underline inline-flex items-center gap-1">
            Report Centre <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {data.recent_investigations.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 font-mono uppercase text-[10px]">
                  <th className="py-2.5 pr-4">File</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Assessment</th>
                  <th className="py-2.5 pr-4">Fake Score</th>
                  <th className="py-2.5 pr-4">Faces / Frames</th>
                  <th className="py-2.5 pr-4">Duration</th>
                  <th className="py-2.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.recent_investigations.map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 pr-4">
                      <Link to={`/results/${item.id}`} className="font-medium text-cyanx hover:underline">
                        {item.original_filename}
                      </Link>
                    </td>
                    <td className="py-3 pr-4 font-mono uppercase text-slate-300">{item.media_type}</td>
                    <td className="py-3 pr-4"><ResultBadge category={item.assessment_category} size="sm" /></td>
                    <td className="py-3 pr-4 font-mono text-white">{formatPct(item.manipulation_score)}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{item.faces_detected} / {item.frames_analysed}</td>
                    <td className="py-3 pr-4 font-mono text-slate-400">{formatDuration(item.analysis_duration_ms)}</td>
                    <td className="py-3 text-slate-400">{formatDateTime(item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-slate-500">
            No investigations yet. <Link to="/image-lab" className="text-cyanx underline">Start your first detection scan</Link>.
          </div>
        )}
      </div>

      {/* Recent Agent Activity */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="lab-label">MULTI-AGENT TELEMETRY</div>
            <h2 className="font-display text-lg font-semibold text-white">Recent Agent Executions</h2>
          </div>
          <Link to="/agents" className="text-xs text-cyanx hover:underline inline-flex items-center gap-1">
            Agent Activity Centre <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {data.recent_agent_activity.length > 0 ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.recent_agent_activity.slice(0, 6).map((lg) => (
              <div key={lg.id} className="rounded-xl p-3.5 bg-white/[0.02] border border-white/10">
                <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                  <span className="text-cyanx">{lg.agent_name}</span>
                  <span className="text-slate-400">{formatDuration(lg.duration_ms)}</span>
                </div>
                <p className="text-xs text-slate-300 line-clamp-2">{lg.summary_text}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-slate-500 py-4">No agent events logged yet.</div>
        )}
      </div>
    </div>
  );
}
