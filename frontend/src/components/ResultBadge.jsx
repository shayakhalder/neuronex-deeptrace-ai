import React from 'react';
import { ShieldCheck, AlertTriangle, HelpCircle, Ban } from 'lucide-react';

export default function ResultBadge({ category, size = 'md' }) {
  const c = category || 'Analysis unavailable';
  let classes = 'bg-slate-500/15 text-slate-300 border-slate-500/30';
  let Icon = Ban;

  if (c === 'No manipulation detected by the model') {
    classes = 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35';
    Icon = ShieldCheck;
  } else if (c === 'Potentially manipulated') {
    classes = 'bg-rose-500/15 text-rose-300 border-rose-400/40';
    Icon = AlertTriangle;
  } else if (c === 'Inconclusive') {
    classes = 'bg-amber-500/15 text-amber-300 border-amber-400/40';
    Icon = HelpCircle;
  }

  const pad = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : size === 'lg' ? 'px-4 py-2 text-sm font-semibold' : 'px-3 py-1.5 text-xs';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${classes} ${pad}`}>
      <Icon className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{c}</span>
    </span>
  );
}
