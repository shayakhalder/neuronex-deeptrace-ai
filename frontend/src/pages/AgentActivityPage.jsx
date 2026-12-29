import React, { useEffect, useState } from 'react';
import { Eye, SearchCheck, Brain, Scale, FileOutput, RefreshCw } from 'lucide-react';
import { api, formatDuration } from '../api/client';
import AgentPipelineViz from '../components/AgentPipelineViz';

const ICON_MAP = {
  'VISION AGENT': Eye,
  'FORENSIC ANALYSIS AGENT': SearchCheck,
  'DEEPFAKE DETECTION AGENT': Brain,
  'VERIFICATION AGENT': Scale,
  'REPORT AGENT': FileOutput,
};

export default function AgentActivityPage() {
  const [overview, setOverview] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.all([api.agentsOverview(), api.agentLogs('', 30)])
      .then(([ov, lg]) => {
        setOverview(ov);
        setLogs(lg);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="lab-label mb-1">PROGRAMMATIC ORCHESTRATION &amp; MESSAGE BUS</div>
          <h1 className="font-display text-3xl font-bold text-white">Agent Activity Centre</h1>
          <p className="text-sm text-slate-400 mt-1">
            Real execution states, latencies, and structured MessageEnvelopes logged in SQLite across all five NeuroNex agents.
          </p>
        </div>
        <button onClick={load} className="btn-secondary !py-2 !px-4 !text-xs self-start">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Telemetry
        </button>
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm font-mono text-slate-400">Loading agent telemetry...</div>
      ) : (
        <>
          {/* Agent Cards */}
          <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4">
            {(overview?.agents || []).map((a) => {
              const Icon = ICON_MAP[a.agent_name] || Brain;
              return (
                <div key={a.agent_name} className="glass-card rounded-2xl p-4 flex flex-col space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-electric/25 to-violetx/25 border border-cyanx/25 flex items-center justify-center text-cyanx">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">AGENT 0{a.step_order}</span>
                  </div>
                  <div>
                    <div className="font-display font-semibold text-sm text-white">{a.agent_name}</div>
                    <div className="text-[11px] text-cyanx/85 mt-0.5">{a.agent_role}</div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed flex-1">{a.description}</p>
                  <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2 text-[10px] font-mono">
                    <div>
                      <span className="text-slate-500 block">RUNS</span>
                      <span className="text-white text-sm font-semibold">{a.stats.total_runs}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">AVG TIME</span>
                      <span className="text-cyanx text-sm font-semibold">{formatDuration(a.stats.avg_duration_ms)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">WARNINGS</span>
                      <span className="text-amber-300">{a.stats.warnings}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">FAILED</span>
                      <span className="text-rose-300">{a.stats.failed}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Execution Logs */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="lab-label">STRUCTURED INTER-AGENT MESSAGES</div>
                <h2 className="font-display text-xl font-semibold text-white">
                  Recent Execution Trace ({overview?.total_logged_events || 0} total events)
                </h2>
              </div>
            </div>
            <AgentPipelineViz logs={logs} />
          </div>
        </>
      )}
    </div>
  );
}
