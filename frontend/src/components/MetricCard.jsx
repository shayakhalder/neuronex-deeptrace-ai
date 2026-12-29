import React from 'react';

export default function MetricCard({ label, value, subtext, icon: Icon, accent = 'cyan' }) {
  const accentMap = {
    cyan: 'text-cyanx bg-cyanx/10 border-cyanx/25',
    violet: 'text-violet-300 bg-violet-500/15 border-violet-400/25',
    emerald: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/25',
    rose: 'text-rose-300 bg-rose-500/15 border-rose-400/25',
    amber: 'text-amber-300 bg-amber-500/15 border-amber-400/25',
    blue: 'text-blue-300 bg-blue-500/15 border-blue-400/25',
  };

  return (
    <div className="glass-card rounded-2xl p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[11px] font-mono uppercase tracking-wide leading-tight text-slate-400">
          {label}
        </div>
        <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
          {value}
        </div>
        {subtext && <div className="mt-1.5 text-xs text-slate-400">{subtext}</div>}
      </div>
      {Icon && (
        <div className={`p-2 rounded-xl border shrink-0 ${accentMap[accent] || accentMap.cyan}`}>
          <Icon className="w-4 h-4" />
        </div>
      )}
    </div>
  );
}
