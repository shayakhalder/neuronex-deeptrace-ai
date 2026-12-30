import React, { createContext, useCallback, useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ScanEye } from 'lucide-react';

const PortalContext = createContext({
  enterLab: (_to = '/image-lab') => {},
});

export function useDetectionPortal() {
  return useContext(PortalContext);
}

const STEPS = [
  'LOCKING NEURAL APERTURE...',
  'CALIBRATING VISION TRANSFORMER...',
  'ENTERING DETECTION LAB',
];

export function PortalProvider({ children }) {
  const navigate = useNavigate();
  const [active, setActive] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  const enterLab = useCallback(
    (to = '/image-lab') => {
      if (active) return;
      try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          navigate(to);
          return;
        }
      } catch {
        // continue with animation
      }

      setStepIdx(0);
      setActive(true);

      setTimeout(() => setStepIdx(1), 320);
      setTimeout(() => {
        setStepIdx(2);
        navigate(to);
      }, 680);
      setTimeout(() => {
        setActive(false);
      }, 1150);
    },
    [active, navigate]
  );

  return (
    <PortalContext.Provider value={{ enterLab }}>
      {children}
      <AnimatePresence>
        {active && (
          <motion.div
            key="detection-portal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.45, filter: 'blur(6px)' }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-[#020614]/95 backdrop-blur-md overflow-hidden pointer-events-none select-none"
          >
            {/* Radial depth glow */}
            <motion.div
              initial={{ scale: 0.25, opacity: 0.2 }}
              animate={{ scale: 2.2, opacity: 0.85 }}
              transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
              className="absolute w-96 h-96 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(0,229,255,0.28) 0%, rgba(124,92,255,0.22) 38%, transparent 70%)',
              }}
            />

            {/* Zoom-through tunnel rings ("diving into the lab") */}
            {[0, 1, 2, 3, 4].map((i) => (
              <motion.div
                key={i}
                initial={{ scale: 0.15, opacity: 0 }}
                animate={{ scale: 3.4, opacity: [0, 0.9, 0] }}
                transition={{
                  duration: 0.9,
                  delay: i * 0.11,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={`absolute w-64 h-64 rounded-full border-2 ${
                  i % 2 === 0 ? 'border-cyanx/65' : 'border-violetx/55'
                }`}
                style={{
                  boxShadow:
                    i % 2 === 0
                      ? '0 0 24px rgba(0,229,255,0.35)'
                      : '0 0 24px rgba(124,92,255,0.32)',
                }}
              />
            ))}

            {/* Rotating target reticle */}
            <motion.div
              initial={{ scale: 0.45, rotate: -90, opacity: 0 }}
              animate={{ scale: [0.45, 1.05, 1.8], rotate: 120, opacity: [0, 1, 0] }}
              transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
              className="absolute w-52 h-52 rounded-full border border-dashed border-cyanx/75"
            />

            {/* Corner crosshair ticks */}
            <motion.div
              initial={{ scale: 1.6, opacity: 0 }}
              animate={{ scale: [1.6, 0.95, 1.15], opacity: [0, 1, 0] }}
              transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
              className="absolute w-40 h-40"
            >
              <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-cyanx" />
              <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-cyanx" />
              <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-violetx" />
              <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-violetx" />
            </motion.div>

            {/* Horizontal laser sweep */}
            <motion.div
              initial={{ y: '-45vh', opacity: 0 }}
              animate={{ y: '45vh', opacity: [0, 1, 1, 0] }}
              transition={{ duration: 0.85, ease: 'easeInOut' }}
              className="absolute inset-x-0 h-[3px] bg-gradient-to-r from-transparent via-cyanx to-transparent shadow-[0_0_24px_#00E5FF]"
            />

            {/* Center icon & telemetry readout */}
            <motion.div
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: [0.7, 1.05, 1.25], opacity: [0, 1, 0.85] }}
              transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex flex-col items-center gap-3 text-center px-4"
            >
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-electric via-violetx to-cyanx flex items-center justify-center shadow-[0_0_45px_rgba(0,229,255,0.6)]">
                <ScanEye className="w-8 h-8 text-white" />
              </div>
              <div className="font-display text-lg sm:text-xl font-bold tracking-[0.2em] text-white">
                DEEPTRACE <span className="text-cyanx">PORTAL</span>
              </div>
              <motion.div
                key={stepIdx}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="font-mono text-[11px] tracking-[0.18em] text-cyanx"
              >
                {STEPS[stepIdx]}
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </PortalContext.Provider>
  );
}
