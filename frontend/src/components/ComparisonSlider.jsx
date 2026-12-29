import React, { useState } from 'react';
import { MoveHorizontal } from 'lucide-react';

export default function ComparisonSlider({
  leftSrc,
  rightSrc,
  leftLabel = 'Original',
  rightLabel = 'Grad-CAM Overlay',
}) {
  const [pos, setPos] = useState(50);

  if (!leftSrc && !rightSrc) {
    return (
      <div className="rounded-xl border border-white/10 bg-navy-900/50 p-10 text-center text-sm text-slate-400">
        Visual comparison unavailable for this analysis.
      </div>
    );
  }

  if (!rightSrc) {
    return (
      <div className="rounded-xl overflow-hidden border border-white/10 bg-black">
        <img src={leftSrc} alt={leftLabel} className="w-full max-h-[460px] object-contain mx-auto" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative rounded-2xl overflow-hidden border border-cyanx/25 bg-black select-none h-[360px] sm:h-[420px]">
        {/* Right (processed) full background */}
        <img
          src={rightSrc}
          alt={rightLabel}
          className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        />
        {/* Left (original) clipped */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        >
          <img
            src={leftSrc}
            alt={leftLabel}
            className="w-full h-full object-contain"
          />
        </div>

        {/* Divider line + handle */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-cyanx shadow-[0_0_12px_#00E5FF] pointer-events-none"
          style={{ left: `${pos}%` }}
        >
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-obsidian/90 border border-cyanx text-cyanx flex items-center justify-center shadow-lg">
            <MoveHorizontal className="w-4 h-4" />
          </div>
        </div>

        {/* Corner Labels */}
        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-obsidian/80 border border-white/15 text-[11px] font-mono text-white">
          {leftLabel}
        </span>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-obsidian/80 border border-cyanx/40 text-[11px] font-mono text-cyanx">
          {rightLabel}
        </span>

        {/* Invisible range overlay for smooth drag & keyboard accessibility */}
        <input
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="Comparison slider"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
        />
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 px-1">
        <span>Drag slider to compare {leftLabel} vs {rightLabel}</span>
        <span>Split: {pos}%</span>
      </div>
    </div>
  );
}
