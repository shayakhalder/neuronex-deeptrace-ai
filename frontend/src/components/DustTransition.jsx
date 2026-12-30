import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const PALETTE = [
  [0, 229, 255],    // electric cyan
  [125, 249, 255],  // neon ice cyan
  [59, 130, 246],   // electric blue
  [139, 92, 246],   // vivid violet
  [196, 181, 253],  // bright lavender
  [248, 250, 252],  // bright ember white
];

/**
 * Fullscreen viral Instagram/Thanos-style cosmic dust disintegration transition
 * that sweeps visibly across the viewport whenever switching between labs/pages.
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

    // Dense swirling ember/dust field released in a diagonal disintegration wave
    const count = Math.min(620, Math.max(360, Math.floor((width * height) / 2100)));
    const particles = Array.from({ length: count }, () => {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const normDiag = (x / width) * 0.72 + (y / height) * 0.28; // top-left -> bottom-right wave
      const releaseAt = normDiag * 0.42 + Math.random() * 0.16; // seconds
      const life = 0.5 + Math.random() * 0.55;
      const col = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      const big = Math.random() < 0.3;
      const shape = Math.random() < 0.45 ? 'flake' : 'dot';
      return {
        x0: x,
        y0: y,
        vx: 140 + Math.random() * 300,
        vy: -(55 + Math.random() * 190),
        size: big ? 3.2 + Math.random() * 3.8 : 1.3 + Math.random() * 2.4,
        big,
        shape,
        swirlFreq: 4 + Math.random() * 6.5,
        swirlAmp: 12 + Math.random() * 30,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 6,
        releaseAt,
        life,
        col,
      };
    });

    const totalDur = 1.18;
    const startTs = performance.now();

    const frame = (now) => {
      const elapsed = (now - startTs) / 1000;
      ctx.clearRect(0, 0, width, height);

      if (elapsed >= totalDur) {
        rafRef.current = null;
        return;
      }

      // Dramatic diagonal glowing mist curtain sweeping across viewport
      const waveProg = Math.min(1, elapsed / 0.68);
      const waveX = -width * 0.35 + width * 1.7 * waveProg;
      const mistAlpha = Math.sin(waveProg * Math.PI) * 0.58;
      if (mistAlpha > 0.008) {
        ctx.save();
        const grad = ctx.createLinearGradient(waveX - 280, -80, waveX + 240, 80);
        grad.addColorStop(0, 'rgba(3, 6, 18, 0)');
        grad.addColorStop(0.32, `rgba(10, 20, 52, ${(mistAlpha * 0.85).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(0, 229, 255, ${(mistAlpha * 0.62).toFixed(3)})`);
        grad.addColorStop(0.62, `rgba(124, 92, 255, ${(mistAlpha * 0.5).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(3, 6, 18, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        // Crisp luminous leading edge
        ctx.beginPath();
        ctx.moveTo(waveX + 18, 0);
        ctx.lineTo(waveX - 95, height);
        ctx.strokeStyle = `rgba(165, 243, 252, ${(mistAlpha * 0.72).toFixed(3)})`;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // Draw dense curling dust flakes & glowing embers
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const age = elapsed - pt.releaseAt;
        if (age < 0 || age > pt.life) continue;

        const u = age / pt.life; // 0 -> 1
        const ease = 1 - Math.pow(1 - u, 2.2);
        const px = pt.x0 + pt.vx * ease * pt.life * 1.3;
        const py =
          pt.y0 +
          pt.vy * ease * pt.life * 1.18 +
          Math.sin(age * pt.swirlFreq + pt.phase) * pt.swirlAmp * u;

        const fadeIn = Math.min(1, u / 0.12);
        const fadeOut = Math.pow(1 - u, 1.25);
        const alpha = fadeIn * fadeOut;
        if (alpha <= 0.01) continue;

        const r = pt.size * (1 - 0.5 * u);
        const [cr, cg, cb] = pt.col;

        // Bright halo for large dust embers
        if (pt.big && r > 0.9) {
          ctx.beginPath();
          ctx.arc(px, py, r * 3.1, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${(alpha * 0.28).toFixed(3)})`;
          ctx.fill();
        }

        if (pt.shape === 'flake') {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(pt.rot + pt.vrot * age);
          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${(alpha * 0.95).toFixed(3)})`;
          const s = Math.max(1.1, r * 1.35);
          ctx.fillRect(-s * 0.5, -s * 0.38, s, s * 0.76);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.8, r), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${(alpha * 0.98).toFixed(3)})`;
          ctx.fill();
        }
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
