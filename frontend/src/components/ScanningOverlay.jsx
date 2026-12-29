import React, { useEffect, useState } from 'react';
import { Loader2, CheckCircle2 } from 'lucide-react';

const STAGES = [
  'AGENT 1 — VISION AGENT: Localizing faces & quality metrics',
  'AGENT 2 — FORENSIC AGENT: Running EXIF, ELA, FFT & noise checks',
  'AGENT 3 — DETECTION AGENT: Executing ViT inference & Grad-CAM',
  'AGENT 4 — VERIFICATION AGENT: Auditing contradictions & sufficiency',
  'AGENT 5 — REPORT AGENT: Compiling authenticity assessment',
];

export default function ScanningOverlay({ title = 'Running 5-Agent Forensic Analysis', previewUrl = null }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setStep((s) => Math.min(STAGES.length - 1, s + 1));
    }, 1100);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="glass-card rounded-2xl p-6 overflow-hidden relative border border-cyanx/35">
      <div className="scan-beam" />
      <div className="grid md:grid-cols-2 gap-6 items-center relative z-10">
        {previewUrl && (
          <div className="relative rounded-xl overflow-hidden border border-cyanx/30 bg-black aspect-square max-h-72 mx-auto w-full">
            <img src={previewUrl} alt="Scanning target" className="w-full h-full object-contain opacity-80" />
            <div className="scan-beam" />
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-obsidian/85 border border-cyanx/40 text-[10px] font-mono text-cyanx">
              NEURONEX SCAN ACTIVE
            </div>
          </div>
        )}
        <div className={previewUrl ? '' : 'md:col-span-2'}>
          <div className="flex items-center gap-3 mb-4">
            <Loader2 className="w-5 h-5 text-cyanx animate-spin" />
            <div className="font-display font-semibold text-white text-lg">{title}</div>
          </div>
          <div className="space-y-2.5">
            {STAGES.map((label, idx) => (
              <div
                key={label}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                  idx < step
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                    : idx === step
                      ? 'bg-cyanx/10 border-cyanx/45 text-cyanx'
                      : 'bg-white/[0.02] border-white/10 text-slate-500'
                }`}
              >
                {idx < step ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : idx === step ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <span className="w-4 h-4 rounded-full border border-slate-600 shrink-0" />
                )}
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-slate-400">
            Real Vision Transformer inference is running. On serverless Vercel hosting, the very first scan downloads the ~55 MB ONNX model once and caches it permanently in your browser — no images leave your device.
          </p>
        </div>
      </div>
    </div>
  );
}
