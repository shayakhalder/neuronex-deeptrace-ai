import React from 'react';
import { Shield, Cpu, Lock, Users, Award, Sparkles } from 'lucide-react';

export default function AboutPage() {
  return (
    <div className="space-y-6">
      <div className="glass-card rounded-3xl p-8 border border-cyanx/25">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyanx/10 border border-cyanx/30 text-cyanx font-mono text-[11px] mb-4">
          <Sparkles className="w-3.5 h-3.5" /> AGENTIX 2K26 EXHIBITION PROJECT
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          NEURONEX <span className="gradient-text">DEEPTRACE AI</span>
        </h1>
        <div className="font-mono text-xs tracking-[0.18em] text-cyanx mt-2">
          SEE BEYOND THE REAL.
        </div>
        <p className="text-sm text-slate-300 leading-relaxed mt-4 max-w-3xl">
          Built by <strong>Team NeuroNex</strong> from the <strong>Department of Artificial Intelligence and Data Science</strong> for <strong>AGENTIX 2K26</strong>, NEURONEX DEEPTRACE AI is a scientifically grounded media authenticity intelligence platform combining deep learning classification, computer vision face localization, frequency/compression forensics, explainable AI (Grad-CAM), and a genuine five-agent orchestration architecture.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-5">
        <div className="glass-card rounded-2xl p-5 space-y-2">
          <Users className="w-5 h-5 text-cyanx" />
          <h2 className="font-display text-lg font-semibold text-white">Team &amp; Department</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            <strong>Team:</strong> NeuroNex<br />
            <strong>Department:</strong> Artificial Intelligence &amp; Data Science<br />
            <strong>Event:</strong> AGENTIX 2K26
          </p>
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-2">
          <Award className="w-5 h-5 text-violet-300" />
          <h2 className="font-display text-lg font-semibold text-white">Scientific Integrity</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Zero fabricated results. Zero fake agent activity. Model confidence is never misrepresented as ground-truth probability. Published model-card metrics and locally executed scikit-learn evaluations are strictly separated.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-2">
          <Lock className="w-5 h-5 text-emerald-300" />
          <h2 className="font-display text-lg font-semibold text-white">Security &amp; Privacy</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Magic-byte format verification, decompression bomb caps, size/duration limits, isolated temporary storage, automatic raw file deletion post-inference, and zero third-party media transmission.
          </p>
        </div>
      </div>

      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="w-5 h-5 text-cyanx" />
          <h2 className="font-display text-xl font-semibold text-white">Technology Stack</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {[
            { title: 'Frontend', items: ['React + Vite', 'Tailwind CSS', 'Framer Motion', 'Recharts', 'Lucide Icons'] },
            { title: 'Backend & DB', items: ['Python 3.12', 'FastAPI + Uvicorn', 'SQLAlchemy + SQLite', 'ReportLab PDF Engine', 'PyAV H.264 Probing'] },
            { title: 'AI & Vision', items: ['PyTorch (CPU/CUDA)', 'Hugging Face Transformers', 'Vision Transformer (ViT-Base)', 'OpenCV YuNet DNN', 'ViT Grad-CAM & Attention'] },
            { title: 'Data Science & Forensics', items: ['Scikit-learn Evaluation', 'JPEG Error Level Analysis', '2D FFT Spectral Energy', 'Laplacian Noise Consistency', 'EXIF Metadata Inspection'] },
          ].map((grp) => (
            <div key={grp.title} className="rounded-xl p-4 bg-white/[0.03] border border-white/10 space-y-2">
              <div className="font-mono text-[11px] uppercase text-cyanx">{grp.title}</div>
              <ul className="space-y-1 text-slate-300">
                {grp.items.map((it) => <li key={it}>• {it}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl p-5 bg-amber-500/10 border border-amber-400/30 flex items-start gap-3 text-xs text-amber-200 leading-relaxed">
        <Shield className="w-5 h-5 shrink-0 mt-0.5 text-amber-300" />
        <div>
          <strong>Ethical AI &amp; Scope Notice:</strong> Deepfake detection systems are probabilistic tools that can yield both false positives and false negatives, especially under compression, low lighting, or novel generative architectures. NEURONEX DEEPTRACE AI analyses visual imagery only (no audio analysis is performed) and should always support — never replace — human journalistic, legal, or forensic review.
        </div>
      </div>
    </div>
  );
}
