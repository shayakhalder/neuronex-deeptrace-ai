import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';

const SESSION_KEY = 'nx_intro_seen_v1';

export default function IntroSplash() {
  const [visible, setVisible] = useState(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      return sessionStorage.getItem(SESSION_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [phase, setPhase] = useState(0);

  const finish = () => {
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const t1 = setTimeout(() => setPhase(1), 550);
    const t2 = setTimeout(() => setPhase(2), 1250);
    const t3 = setTimeout(finish, 2050);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="intro-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.12, filter: 'blur(8px)' }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#02050f] overflow-hidden select-none"
        >
          {/* Ambient radial glow */}
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1.35, opacity: 0.55 }}
            transition={{ duration: 1.8, ease: 'easeOut' }}
            className="absolute w-[560px] h-[560px] rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(0,229,255,0.22) 0%, rgba(124,92,255,0.16) 40%, transparent 72%)',
            }}
          />

          {/* Expanding concentric sonar rings */}
          {[0, 1, 2].map((idx) => (
            <motion.div
              key={idx}
              initial={{ scale: 0.35, opacity: 0 }}
              animate={{ scale: [0.35, 1.85], opacity: [0.65, 0] }}
              transition={{
                duration: 1.75,
                delay: idx * 0.28,
                ease: 'easeOut',
              }}
              className="absolute w-52 h-52 rounded-full border border-cyanx/40 pointer-events-none"
            />
          ))}

          {/* Rotating dashed tech ring */}
          <motion.div
            initial={{ scale: 0.6, opacity: 0, rotate: -40 }}
            animate={{ scale: 1, opacity: 1, rotate: 80 }}
            transition={{ duration: 1.9, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex items-center justify-center"
          >
            <div className="w-32 h-32 rounded-full border border-dashed border-cyanx/45 absolute" />
            <div className="w-24 h-24 rounded-full border border-violetx/50 absolute" />

            {/* Central emblem */}
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-electric via-violetx to-cyanx flex items-center justify-center shadow-[0_0_50px_rgba(0,229,255,0.55)] overflow-hidden"
            >
              <ShieldCheck className="w-8 h-8 text-white relative z-10" />
              <motion.div
                initial={{ y: '-110%' }}
                animate={{ y: '180%' }}
                transition={{ duration: 0.9, delay: 0.2, repeat: 1, ease: 'easeInOut' }}
                className="absolute inset-x-0 h-2 bg-white/80 blur-[2px]"
              />
            </motion.div>
          </motion.div>

          {/* Brand typography reveal */}
          <div className="mt-9 text-center relative z-10 px-4">
            <motion.div
              initial={{ opacity: 0, y: 14, letterSpacing: '0.36em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.2em' }}
              transition={{ duration: 0.65, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="font-display text-2xl sm:text-4xl font-bold text-white"
            >
              NEURONEX <span className="text-cyanx">DEEPTRACE AI</span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.58 }}
              className="mt-2 font-mono text-xs tracking-[0.26em] text-cyanx/85"
            >
              SEE BEYOND THE REAL.
            </motion.div>

            {/* Boot progress bar */}
            <div className="mt-7 w-56 sm:w-64 h-1 rounded-full bg-white/10 overflow-hidden mx-auto">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.75, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full bg-gradient-to-r from-electric via-violetx to-cyanx shadow-[0_0_12px_rgba(0,229,255,0.8)]"
              />
            </div>

            <motion.div
              key={phase}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-3 font-mono text-[10px] tracking-[0.18em] text-slate-400"
            >
              {phase === 0
                ? 'INITIALIZING NEURAL INTERFACE...'
                : phase === 1
                  ? 'LOADING FORENSIC SUBSYSTEMS...'
                  : 'READY • AGENTIX 2K26'}
            </motion.div>
          </div>

          <button
            type="button"
            onClick={finish}
            className="absolute bottom-7 right-7 px-3.5 py-1.5 rounded-full text-[11px] font-mono text-slate-400 hover:text-white border border-white/10 hover:border-cyanx/40 bg-white/[0.03] transition-colors"
          >
            SKIP →
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
