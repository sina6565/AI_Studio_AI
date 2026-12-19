import { useEffect, useRef, useState } from 'react';
import { fxDpr, pickQuality, type Quality } from '../fx/worldFx';
import { drawWeather, hexToRgb, makeGlow, spawn, type P } from '../fx/weather';
import type { SectionIdentity } from './sections';

/**
 * The section's own weather, drawn quietly behind the page: the same particle
 * systems as the cinematic landing (embers, data rain, film dust, sound
 * waves, bokeh, voxels) at a fraction of the density. Canvas 2D, DPR-capped,
 * paused while the tab is hidden, never mounted for reduced motion, and a
 * no-op where canvas is unavailable (tests, very old browsers).
 */
export function deviceQuality(): Quality {
  if (typeof window === 'undefined') return 'off';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean }; webdriver?: boolean };
  let reduced = false;
  try {
    reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    reduced = false;
  }
  return pickQuality({
    reducedMotion: reduced,
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    saveData: nav.connection?.saveData,
  });
}

export default function AmbientFx({ identity, intensity = 0.55 }: { identity: SectionIdentity; intensity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [quality] = useState<Quality>(deviceQuality);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || quality === 'off') return undefined;
    let g: CanvasRenderingContext2D | null = null;
    try {
      g = canvas.getContext('2d');
    } catch {
      g = null;
    }
    if (!g) return undefined;
    const ctx = g;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = fxDpr(quality, window.devicePixelRatio || 1);
      w = canvas.clientWidth || window.innerWidth;
      h = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const pal = identity.palette.map(hexToRgb);
    const sprites = pal.map(makeGlow);
    const n = Math.max(8, Math.round(identity.count * (quality === 'low' ? 0.4 : 0.75)));
    const parts: P[] = Array.from({ length: n }, () => spawn(identity.particles, w, h, true));
    let raf = 0;
    let last = performance.now();
    let time = 0;
    let fade = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      fade = Math.min(1, fade + dt * 0.8);
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawWeather(ctx, identity.particles, parts, { w, h, dt, time, alpha: intensity * fade, quality, pal, sprites });
      ctx.restore();
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [identity, intensity, quality]);

  if (quality === 'off') return null;
  return <canvas ref={ref} className="cs-ambient" aria-hidden="true" data-weather={identity.particles} />;
}
