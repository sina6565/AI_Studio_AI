import React, { useEffect, useRef } from 'react';

interface Star { x: number; y: number; z: number; tw: number }

/**
 * Three-layer starfield on one 2D canvas. Layers drift with the pointer
 * (parallax); `warpRef.current` (0 → 1) stretches every star into a streak
 * toward the centre for the planet dive. Pauses when the tab is hidden or the
 * canvas is off-screen; a single still frame when motion is off.
 */
export const Starfield: React.FC<{
  tier: 'off' | 'lite' | 'full';
  pointer?: React.MutableRefObject<{ x: number; y: number }>;
  warpRef?: React.MutableRefObject<number>;
  tint?: string;
  className?: string;
}> = ({ tier, pointer, warpRef, tint = '#ffe7b0', className }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, tier === 'full' ? 1.5 : 1);
    const count = tier === 'full' ? 420 : 200;
    let w = 0; let h = 0;
    let stars: Star[] = [];
    const seed = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: count }, (_, i) => ({ x: seed(i + 1) * w, y: seed(i + 101) * h, z: 0.15 + seed(i + 201) * 0.85, tw: seed(i + 301) * Math.PI * 2 }));
    };
    resize();
    let raf = 0; let last = performance.now(); let visible = true; let px = 0; let py = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const warp = warpRef?.current ?? 0;
      const tx = (pointer?.current.x ?? 0); const ty = (pointer?.current.y ?? 0);
      px += (tx - px) * 0.06; py += (ty - py) * 0.06;
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2; const cy = h / 2;
      ctx.fillStyle = tint; ctx.strokeStyle = tint;
      for (const s of stars) {
        if (tier !== 'off') {
          s.x -= dt * 6 * s.z;
          if (warp > 0) {
            const dx = s.x - cx; const dy = s.y - cy;
            s.x += dx * dt * warp * 3.2 * s.z; s.y += dy * dt * warp * 3.2 * s.z;
          }
          if (s.x < -20 || s.x > w + 20 || s.y < -20 || s.y > h + 20) {
            s.x = warp > 0 ? cx + (Math.random() - 0.5) * w * 0.3 : w + 10;
            s.y = warp > 0 ? cy + (Math.random() - 0.5) * h * 0.3 : Math.random() * h;
          }
        }
        const ox = -px * 24 * s.z; const oy = -py * 16 * s.z;
        const a = 0.35 + 0.65 * s.z * (0.75 + 0.25 * Math.sin(now / 900 + s.tw));
        ctx.globalAlpha = Math.min(1, a);
        if (warp > 0.05) {
          const dx = s.x - cx; const dy = s.y - cy; const len = warp * 0.18 * s.z;
          ctx.lineWidth = 0.6 + s.z;
          ctx.beginPath(); ctx.moveTo(s.x + ox, s.y + oy); ctx.lineTo(s.x + ox - dx * len, s.y + oy - dy * len); ctx.stroke();
        } else {
          const r = 0.35 + s.z * 1.1;
          ctx.fillRect(s.x + ox - r / 2, s.y + oy - r / 2, r, r);
        }
      }
      ctx.globalAlpha = 1;
      if (tier !== 'off' && visible) raf = requestAnimationFrame(draw);
    };
    const start = () => { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(draw); };
    const onVis = () => { visible = document.visibilityState === 'visible'; if (visible) start(); };
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting && document.visibilityState === 'visible'; if (visible) start(); }) : undefined;
    io?.observe(canvas);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', resize);
    start();
    return () => { cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('resize', resize); };
  }, [tier, pointer, warpRef, tint]);
  return <canvas ref={ref} className={`cs-stars ${className ?? ''}`} aria-hidden="true" />;
};

export default Starfield;
