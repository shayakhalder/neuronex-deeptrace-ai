import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Image as ImageIcon,
  Video,
  Microscope,
  Cpu,
  FileText,
  BarChart3,
  Info,
  ShieldCheck,
  Menu,
  X,
  Home,
  FileCheck2,
} from 'lucide-react';
import { api } from '../api/client';
import { useDetectionPortal } from './DetectionPortal';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: Home, end: true },
  { to: '/dashboard', label: 'AI Dashboard', icon: LayoutDashboard },
  { to: '/image-lab', label: 'Image Detection Lab', icon: ImageIcon },
  { to: '/video-lab', label: 'Video Detection Lab', icon: Video },
  { to: '/document-lab', label: 'Document Verifier', icon: FileCheck2 },
  { to: '/forensic-workspace', label: 'Forensic Workspace', icon: Microscope },
  { to: '/agents', label: 'Agent Activity', icon: Cpu },
  { to: '/reports', label: 'Report Centre', icon: FileText },
  { to: '/evaluation', label: 'Model Evaluation', icon: BarChart3 },
  { to: '/about', label: 'About NeuroNex', icon: Info },
];

export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const { enterLab } = useDetectionPortal();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let alive = true;
    api.health()
      .then((d) => alive && setHealth(d))
      .catch(() => alive && setHealth({ status: 'offline' }));
    return () => {
      alive = false;
    };
  }, []);

  const modelLive = health?.model?.loaded;
  const isBrowserAI = health?.status === 'browser_ai';

  if (isLanding) {
    return (
      <div className="min-h-screen flex flex-col">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-obsidian/70 backdrop-blur-xl">
          <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-electric via-violetx to-cyanx flex items-center justify-center shadow-lg shadow-electric/30">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <div className="leading-tight">
                <div className="font-display font-bold tracking-wide text-sm text-white">
                  NEURONEX <span className="text-cyanx">DEEPTRACE AI</span>
                </div>
                <div className="font-mono text-[10px] tracking-[0.16em] text-slate-400">
                  SEE BEYOND THE REAL.
                </div>
              </div>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {[
                { to: '/dashboard', label: 'Dashboard' },
                { to: '/image-lab', label: 'Image Lab' },
                { to: '/video-lab', label: 'Video Lab' },
                { to: '/document-lab', label: 'Documents' },
                { to: '/agents', label: 'Agents' },
                { to: '/evaluation', label: 'Evaluation' },
              ].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="px-3.5 py-2 rounded-lg text-sm text-slate-300 hover:text-cyanx hover:bg-white/5 transition-colors"
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-3">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-white/5 border border-white/10 text-slate-300">
                <span className={`w-1.5 h-1.5 rounded-full ${modelLive ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {isBrowserAI ? 'BROWSER AI READY' : modelLive ? 'ViT ENGINE READY' : health?.status === 'offline' ? 'API OFFLINE' : 'CHECKING MODEL'}
              </span>
              <button type="button" onClick={() => enterLab('/image-lab')} className="btn-primary !py-2 !px-4 !text-xs">
                START DETECTION
              </button>
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-navy-950/95 backdrop-blur-xl border-r border-white/10 flex flex-col transition-transform duration-300 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-electric via-violetx to-cyanx flex items-center justify-center shadow-lg shadow-electric/25">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <div className="leading-tight">
              <div className="font-display font-bold text-xs tracking-wide text-white">
                NEURONEX <span className="text-cyanx">DEEPTRACE</span>
              </div>
              <div className="font-mono text-[9px] tracking-[0.14em] text-slate-400">
                AGENTIX 2K26
              </div>
            </div>
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-electric/25 to-violetx/15 text-cyanx border border-cyanx/30 shadow-inner'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="rounded-xl p-3 bg-white/[0.03] border border-white/10">
            <div className="flex items-center justify-between text-[11px] font-mono mb-1">
              <span className="text-slate-400">ENGINE</span>
              <span className={modelLive ? 'text-emerald-400' : 'text-amber-400'}>
                {isBrowserAI ? 'BROWSER AI' : modelLive ? 'LIVE' : 'OFFLINE'}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 truncate font-mono" title={health?.model?.model_id}>
              {health?.model?.model_id ? health.model.model_id.split('/').pop() : 'deepfake_vs_real_vit'}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              {isBrowserAI ? 'ONNX q4 (55 MB) • In browser' : `Device: ${health?.model?.device?.toUpperCase() || 'CPU'} • Visual only`}
            </div>
          </div>
          <div className="text-[10px] text-slate-500 text-center font-mono">
            Team NeuroNex • Dept. of AI & DS
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 flex items-center justify-between border-b border-white/10 bg-obsidian/70 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-white/10"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block">
              <span className="font-mono text-[11px] tracking-[0.14em] text-slate-400">
                MEDIA AUTHENTICITY INTELLIGENCE LAB
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono bg-cyanx/10 border border-cyanx/25 text-cyanx">
              <span className={`w-1.5 h-1.5 rounded-full ${modelLive ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              {isBrowserAI ? 'Browser ONNX AI Active ($0 Serverless)' : modelLive ? 'Pretrained ViT Active' : 'Model Loading / Unavailable'}
            </span>
            <button type="button" onClick={() => enterLab('/image-lab')} className="btn-primary !py-2 !px-3.5 !text-xs">
              New Scan
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
