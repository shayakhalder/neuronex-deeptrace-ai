import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Brain,
  Eye,
  SearchCheck,
  Scale,
  FileOutput,
  ShieldAlert,
  Play,
  Sparkles,
  Lock,
  Loader2,
} from 'lucide-react';
import NeuralCanvas from '../components/NeuralCanvas';
import { useDetectionPortal } from '../components/DetectionPortal';
import { api } from '../api/client';

const AGENTS = [
  {
    step: '01',
    name: 'VISION AGENT',
    icon: Eye,
    desc: 'OpenCV YuNet DNN face localization with 5-point landmarks, video frame sampling, and sharpness checks.',
  },
  {
    step: '02',
    name: 'FORENSIC AGENT',
    icon: SearchCheck,
    desc: 'EXIF metadata inspection, JPEG Error Level Analysis (ELA), 2D FFT spectral distribution, and noise residual checks.',
  },
  {
    step: '03',
    name: 'DETECTION AGENT',
    icon: Brain,
    desc: 'Modular Hugging Face Vision Transformer inference paired with real ViT Grad-CAM visual explainability.',
  },
  {
    step: '04',
    name: 'VERIFICATION AGENT',
    icon: Scale,
    desc: 'Cross-checks upstream outputs, surfaces contradictions, checks evidence sufficiency, and prevents overclaiming.',
  },
  {
    step: '05',
    name: 'REPORT AGENT',
    icon: FileOutput,
    desc: 'Compiles readable authenticity assessments, documented limitations, recommendations, and downloadable PDFs.',
  },
];

export default function LandingPage() {
  const [demos, setDemos] = useState([]);
  const [runningDemo, setRunningDemo] = useState(null);
  const [demoError, setDemoError] = useState('');
  const navigate = useNavigate();
  const { enterLab } = useDetectionPortal();

  useEffect(() => {
    api.listDemos().then((d) => setDemos(d.demos || [])).catch(() => {});
  }, []);

  const launchDemo = async (demoId) => {
    setDemoError('');
    setRunningDemo(demoId);
    try {
      const res = await api.runDemo(demoId);
      navigate(`/results/${res.id}`);
    } catch (err) {
      setDemoError(err.message);
    } finally {
      setRunningDemo(null);
    }
  };

  return (
    <div className="relative overflow-hidden">
      {/* Hero Section */}
      <section className="relative min-h-[82vh] flex items-center">
        <NeuralCanvas className="absolute inset-0 w-full h-full opacity-75" />
        <div className="relative z-10 max-w-7xl mx-auto px-5 py-20 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyanx/10 border border-cyanx/30 text-cyanx font-mono text-[11px] tracking-[0.14em]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AGENTIX 2K26 • DEPT. OF AI &amp; DATA SCIENCE
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.05 }}
              className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.06] text-white"
            >
              CAN YOU TRUST{' '}
              <span className="gradient-text">WHAT YOU SEE?</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.12 }}
              className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl"
            >
              Meet <strong className="text-white">NEURONEX DEEPTRACE AI</strong> — an intelligent
              media analysis platform designed to identify potential deepfake manipulation using
              artificial intelligence and computer vision.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.18 }}
              className="flex flex-wrap items-center gap-4 pt-2"
            >
              <button type="button" onClick={() => enterLab('/image-lab')} className="btn-primary !px-7 !py-3.5">
                START DETECTION
                <ArrowRight className="w-4 h-4" />
              </button>
              <Link to="/agents" className="btn-secondary !px-7 !py-3.5">
                EXPLORE TECHNOLOGY
              </Link>
            </motion.div>

            <div className="pt-6 grid grid-cols-3 gap-4 max-w-lg border-t border-white/10">
              <div>
                <div className="font-display text-xl font-bold text-cyanx">ViT-Base</div>
                <div className="text-[11px] text-slate-400 font-mono">REAL PYTORCH MODEL</div>
              </div>
              <div>
                <div className="font-display text-xl font-bold text-violet-300">5 Agents</div>
                <div className="text-[11px] text-slate-400 font-mono">ORCHESTRATED PIPELINE</div>
              </div>
              <div>
                <div className="font-display text-xl font-bold text-emerald-300">Grad-CAM</div>
                <div className="text-[11px] text-slate-400 font-mono">PATCH EXPLAINABILITY</div>
              </div>
            </div>
          </div>

          {/* Right Lab Preview Visual */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.15 }}
            className="lg:col-span-5"
          >
            <div className="glass-card rounded-3xl p-6 relative overflow-hidden border border-cyanx/25">
              <div className="scan-beam" />
              <div className="flex items-center justify-between mb-4">
                <span className="lab-label">NEURONEX FORENSIC PIPELINE</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                  PROBABILISTIC LAB
                </span>
              </div>

              <div className="space-y-2.5">
                {[
                  { label: 'Face Localization', val: 'OpenCV YuNet DNN', tone: 'text-cyanx' },
                  { label: 'Forensic Signals', val: 'EXIF • ELA • 2D FFT • Noise', tone: 'text-blue-300' },
                  { label: 'Classifier Backbone', val: 'deepfake_vs_real (ViT-Base)', tone: 'text-violet-300' },
                  { label: 'Visual Attribution', val: '14x14 Patch Grad-CAM', tone: 'text-cyan-200' },
                  { label: 'Audit & Verification', val: 'Contradiction Guardrail', tone: 'text-amber-300' },
                  { label: 'Privacy Posture', val: 'Zero Raw Upload Retention', tone: 'text-emerald-300' },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs"
                  >
                    <span className="text-slate-400">{row.label}</span>
                    <span className={`font-mono font-medium ${row.tone}`}>{row.val}</span>
                  </div>
                ))}
              </div>

              <div className="mt-5 pt-4 border-t border-white/10 flex items-center gap-2 text-[11px] text-slate-400">
                <Lock className="w-3.5 h-3.5 text-cyanx shrink-0" />
                <span>Visual-stream analysis only. Probabilistic outputs cannot guarantee authenticity.</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 5-Agent Architecture Section */}
      <section className="max-w-7xl mx-auto px-5 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <div className="lab-label mb-2">MULTI-AGENT ARCHITECTURE</div>
            <h2 className="font-display text-3xl font-bold text-white">
              Five Specialized Agents. Real Programmatic Orchestration.
            </h2>
          </div>
          <Link to="/agents" className="text-sm text-cyanx hover:underline inline-flex items-center gap-1">
            Inspect Live Agent Logs <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4">
          {AGENTS.map((a) => {
            const Icon = a.icon;
            return (
              <div key={a.step} className="glass-card-hover rounded-2xl p-5 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-electric/25 to-violetx/20 border border-cyanx/25 flex items-center justify-center text-cyanx">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs text-slate-500">{a.step}</span>
                </div>
                <h3 className="font-display font-semibold text-sm text-white mb-2">{a.name}</h3>
                <p className="text-xs text-slate-400 leading-relaxed flex-1">{a.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* NEW: 6-Agent Document Verification Lab */}
      <section className="max-w-7xl mx-auto px-5 py-6">
        <div className="glass-card rounded-3xl p-6 sm:p-8 border border-cyanx/30 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyanx/10 border border-cyanx/30 text-cyanx font-mono text-[10px] tracking-[0.14em]">
              NEW MODULE • 6 SPECIALIZED AGENTS
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              AI Document Verification Lab
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Verify certificates, invoices, letters, contracts, and scanned IDs (<strong className="text-white">PDF, JPG, JPEG, PNG</strong>). Six agents inspect binary PDF revisions (<code className="font-mono text-cyanx">%%EOF</code>), software &amp; date metadata, localized JPEG ELA hotspots (red boxes), Sobel edge sharpness, noise consistency, and copy-move patch cloning.
            </p>
          </div>
          <button
            type="button"
            onClick={() => enterLab('/document-lab')}
            className="btn-primary !px-7 !py-3.5 shrink-0"
          >
            VERIFY DOCUMENT
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* AGENTIX 2K26 Live Demo Mode */}
      <section className="max-w-7xl mx-auto px-5 py-16">
        <div className="glass-card rounded-3xl p-6 sm:p-10 border border-violetx/25">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
            <div>
              <div className="lab-label mb-2">EXHIBITION DEMONSTRATION MODE</div>
              <h2 className="font-display text-3xl font-bold text-white">
                AGENTIX 2K26 Live Scenarios
              </h2>
              <p className="text-sm text-slate-400 mt-2 max-w-2xl">
                Each scenario runs the full live 5-agent PyTorch inference pipeline on clearly labelled samples drawn from the held-out test split. No detection results are fabricated or cached.
              </p>
            </div>
            <Link to="/evaluation" className="btn-secondary !py-2.5 !px-5 !text-xs shrink-0">
              View Model Evaluation
            </Link>
          </div>

          {demoError && (
            <div className="mb-6 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {demoError}
            </div>
          )}

          <div className="grid md:grid-cols-3 gap-5">
            {demos.length > 0 ? demos.map((d) => (
              <div key={d.id} className="rounded-2xl bg-navy-900/70 border border-white/10 overflow-hidden flex flex-col">
                <div className="aspect-video bg-black relative overflow-hidden">
                  {d.media_type === 'video' ? (
                    <video src={d.preview_url} className="w-full h-full object-cover" muted loop playsInline autoPlay />
                  ) : (
                    <img src={d.preview_url} alt={d.title} className="w-full h-full object-cover" />
                  )}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-obsidian/85 border border-cyanx/40 text-[10px] font-mono text-cyanx">
                    {d.badge}
                  </span>
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <h3 className="font-display font-semibold text-base text-white">{d.title}</h3>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed flex-1">{d.description}</p>
                  <div className="mt-3 text-[11px] font-mono text-slate-500">
                    Dataset Label: <span className="text-slate-300">{d.ground_truth_label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchDemo(d.id)}
                    disabled={!!runningDemo}
                    className="btn-primary mt-4 !py-2.5 !text-xs w-full disabled:opacity-60"
                  >
                    {runningDemo === d.id ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Running Live Inference...
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        Run 5-Agent Analysis
                      </>
                    )}
                  </button>
                </div>
              </div>
            )) : (
              <div className="md:col-span-3 rounded-xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-400">
                Demo scenarios are loading or not yet prepared. Visit{' '}
                <Link to="/image-lab" className="text-cyanx underline">Image Detection Lab</Link> to upload your own media.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 mt-8">
        <div className="max-w-7xl mx-auto px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div>
            <strong className="text-white">NEURONEX DEEPTRACE AI</strong> • Team NeuroNex • Department of Artificial Intelligence &amp; Data Science • AGENTIX 2K26
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            SEE BEYOND THE REAL.
          </div>
        </div>
      </footer>
    </div>
  );
}
