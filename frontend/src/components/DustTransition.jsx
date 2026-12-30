import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const PALETTE = [
  [0, 229, 255],    // cyanx
  [103, 232, 249],  // bright cyan
  [59, 130, 246],   // electric blue
  [139, 92, 246],   // violetx
  [167, 139, 250],  // soft violet
  [226, 232, 240],  // luminous ember white
];

/**
 * Fullscreen viral Instagram/Thanos-style cosmic dust disintegration transition
 * that sweeps across the viewport whenever the user switches between labs/pages.
 */
export default function DustTransition() {
  const location = useLocation();
  const canvasRef = useRef(null);
  const prevPathRef = useRef(location.pathname);
  const rafRef = useRef(null);

  useEffect(() => {
    const prev = prevPathRef.current;
    if (prev === location.pathname) return;
    prevPathRef.current = location.pathname;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Spawn luminous dust particles across the viewport with diagonal wave release times
    const count = Math.min(260, Math.max(150, Math.floor((width * height) / 4800)));
    const particles = Array.from({ length: count }, () => {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const normDiag = (x / width) * 0.72 + (y / height) * 0.28; // top-left -> bottom-right wave
      const releaseAt = normDiag * 0.34 + Math.random() * 0.14; // seconds
      const life = 0.45 + Math.random() * 0.48;
      const col = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      const big = Math.random() < 0.22;
      return {
        x0: x,
        y0: y,
        x,
        y,
        vx: 110 + Math.random() * 240,
        vy: -(45 + Math.random() * 145),
        size: big ? 2.6 + Math.random() * 2.8 : 1.0 + Math.random() * 1.9,
        big,
        swirlFreq: 4 + Math.random() * 6,
        swirlAmp: 8 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        releaseAt,
        life,
        col,
      };
    });

    const totalDur = 0.96;
    const startTs = performance.now();

    const frame = (now) => {
      const elapsed = (now - startTs) / 1000;
      ctx.clearRect(0, 0, width, height);

      if (elapsed >= totalDur) {
        rafRef.current = null;
        return;
      }

      // Soft sweeping disintegration mist wave (gives unmistakable depth)
      const waveProg = Math.min(1, elapsed / 0.58);
      const waveX = -width * 0.25 + width * 1.55 * waveProg;
      const mistAlpha = Math.sin(waveProg * Math.PI) * 0.22;
      if (mistAlpha > 0.005) {
        const grad = ctx.createLinearGradient(waveX - 240, 0, waveX + 200, 0);
        grad.addColorStop(0, 'rgba(3, 6, 18, 0)');
        grad.addColorStop(0.45, `rgba(10, 20, 48, ${mistAlpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(0, 229, 255, ${(mistAlpha * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(3, 6, 18, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Draw curling glowing dust specks
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const age = elapsed - pt.releaseAt;
        if (age < 0 || age > pt.life) continue;

        const u = age / pt.life; // 0 -> 1
        const ease = 1 - Math.pow(1 - u, 2.2);
        const px = pt.x0 + pt.vx * ease * pt.life * 1.25;
        const py =
          pt.y0 +
          pt.vy * ease * pt.life * 1.15 +
          Math.sin(age * pt.swirlFreq + pt.phase) * pt.swirlAmp * u;

        const fadeIn = Math.min(1, u / 0.16);
        const fadeOut = Math.pow(1 - u, 1.35);
        const alpha = fadeIn * fadeOut * 0.92;
        if (alpha <= 0.01) continue;

        const r = pt.size * (1 - 0.55 * u);
        const [cr, cg, cb] = pt.col;

        // Soft halo on larger embers (fast fake-glow without slow shadowBlur)
        if (pt.big && r > 0.8) {
          ctx.beginPath();
          ctx.arc(px, py, r * 2.8, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${(alpha * 0.22).toFixed(3)})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.6, r), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      rafRef.current = requestAnimationFrame(frame);
    };

    rafRef.current = requestAnimationFrame(frame);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      ctx.clearRect(0, 0, width, height);
    };
  }, [location.pathname]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[95] pointer-events-none select-none"
    />
  );
}
