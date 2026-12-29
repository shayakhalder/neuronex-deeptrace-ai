import React, { useState } from 'react';
import {
  Eye,
  SearchCheck,
  Brain,
  Scale,
  FileOutput,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { formatDuration } from '../api/client';

const ICON_MAP = {
  'VISION AGENT': Eye,
  'FORENSIC ANALYSIS AGENT': SearchCheck,
  'DEEPFAKE DETECTION AGENT': Brain,
  'VERIFICATION AGENT': Scale,
  'REPORT AGENT': FileOutput,
};

export default function AgentPipelineViz({ logs = [] }) {
  const [expandedId, setExpandedId] = useState(null);

  if (!logs.length) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-slate-400">
        No agent execution records available yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {logs.map((lg) => {
        const Icon = ICON_MAP[lg.agent_name] || Brain;
        const isOpen = expandedId === lg.id;
        const badgeStyle =
          lg.status === 'completed'
            ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30'
            : lg.status === 'warning'
              ? 'text-amber-300 bg-amber-500/15 border-amber-400/35'
              : 'text-rose-300 bg-rose-500/15 border-rose-400/35';
        const StatusIcon =
          lg.status === 'completed' ? CheckCircle2 : lg.status === 'warning' ? AlertTriangle : XCircle;

        return (
          <div key={lg.id} className="glass-card rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setExpandedId(isOpen ? null : lg.id)}
              className="w-full p-4 flex items-start sm:items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-electric/25 to-violetx/20 border border-cyanx/25 flex items-center justify-center text-cyanx shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-cyanx">STEP {lg.step_order}</span>
                    <span className="font-display font-semibold text-sm text-white">{lg.agent_name}</span>
                    <span className="text-[11px] text-slate-400 hidden sm:inline">• {lg.agent_role}</span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{lg.summary_text}</p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="hidden sm:inline font-mono text-[11px] text-slate-400">
                  {formatDuration(lg.duration_ms)}
                </span>
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono uppercase border ${badgeStyle}`}>
                  <StatusIcon className="w-3 h-3" />
                  {lg.status}
                </span>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {isOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-white/10 bg-obsidian/60 space-y-3">
                <div className="flex flex-wrap gap-4 text-[11px] font-mono text-slate-400">
                  <span>Msg ID: <strong className="text-cyanx">{lg.message_envelope?.message_id || '—'}</strong></span>
                  <span>Type: <strong className="text-slate-200">{lg.message_envelope?.message_type || '—'}</strong></span>
                  <span>Recipient: <strong className="text-slate-200">{lg.message_envelope?.recipient || '—'}</strong></span>
                </div>
                <pre className="p-3 rounded-lg bg-black/60 border border-white/10 text-[11px] font-mono text-cyan-200/90 overflow-x-auto max-h-64">
                  {JSON.stringify(lg.message_envelope?.payload || lg.output_summary, null, 2)}
                </pre>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
