import { useEffect, useRef } from 'react';
import { WORLDS } from '../worlds';
import { WORLD_FX, fxDpr, particleBudget, type Quality } from './worldFx';
import { drawWarp, fxState, makeStars, type Star } from './fxState';
import { drawWeather, hexToRgb, makeGlow, makeGrain, spawn, type P } from './weather';

/**
 * One 2D canvas over the cinematic stage that gives every world its own
 * weather: embers in GAME, data rain in WEB, film dust and light leaks in
 * VIDEO, sound waves in AUDIO, bokeh in CHARACTER, wireframe voxels in 3D —
 * plus hyperspace streaks while the camera flies and a glowing portal ring
 * as a world opens. Canvas 2D only (no WebGL), DPR-capped, paused when the
 * tab is hidden, and never mounted for reduced motion.
 */

const PALETTES = WORLDS.map((w) => WORLD_FX[w.key].palette.map(hexToRgb));

export default function FxCanvas({ quality }: { quality: Quality }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || quality === 'off') return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const g = ctx;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      dpr = fxDpr(quality, window.devicePixelRatio || 1);
      w = canvas.clientWidth || window.innerWidth;
      h = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const stars: Star[] = makeStars(quality === 'low' ? 90 : 220);
    const dust: P[] = Array.from({ length: quality === 'low' ? 24 : 60 }, () => spawn('filmdust', w, h, true));
    const glows = PALETTES.map((p) => p.map(makeGlow));
    const goldGlow = makeGlow('255, 205, 120');
    const grain = quality === 'high' ? makeGrain() : null;
    let parts: P[] = [];
    let partWorld = -2;
    let worldAlpha = 0;
    let shownWorld = -1;
    let raf = 0;
    let last = performance.now();
    let time = 0;

    const ensure = (wi: number) => {
      if (wi === partWorld) return;
      partWorld = wi;
      if (wi < 0) {
        parts = [];
        return;
      }
      const fx = WORLD_FX[WORLDS[wi].key];
      parts = Array.from({ length: particleBudget(fx, quality) }, () => spawn(fx.particles, w, h, true));
    };

    const drawWorld = (wi: number, alpha: number, dt: number) => {
      const fx = WORLD_FX[WORLDS[wi].key];
      const pal = PALETTES[wi];
      const sprites = glows[wi];
      g.save();
      g.globalCompositeOperation = 'lighter';
      drawWeather(g, fx.particles, parts, { w, h, dt, time, alpha, quality, pal, sprites });
      g.restore();
      if (grain && fx.particles === 'filmdust') {
        g.save();
        g.globalAlpha = alpha;
        const ox = Math.random() * 160;
        const oy = Math.random() * 160;
        const pat = g.createPattern(grain, 'repeat');
        if (pat) {
          g.translate(-ox, -oy);
          g.fillStyle = pat;
          g.fillRect(ox, oy, w + 160, h + 160);
        }
        g.restore();
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      g.clearRect(0, 0, w, h);
      const s = fxState;

      // 1. open-space gold dust (hero + flights)
      const spaceA = (1 - s.reveal) * (0.55 + s.hero * 0.45);
      if (spaceA > 0.02) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (const p of dust) {
          p.t += dt;
          p.x += (p.vx - s.dirX * s.warp * 160) * dt;
          p.y += (p.vy - 4 - s.dirY * s.warp * 160) * dt;
          if (p.x < -10) p.x = w + 10;
          if (p.x > w + 10) p.x = -10;
          if (p.y < -10) p.y = h + 10;
          if (p.y > h + 10) p.y = -10;
          const sz = p.s * 5;
          g.globalAlpha = spaceA * p.a * (0.5 + 0.5 * Math.sin(p.t * 1.3));
          g.drawImage(goldGlow, p.x - sz / 2, p.y - sz / 2, sz, sz);
        }
        g.restore();
      }

      // 2. hyperspace streaks while the camera moves fast
      if (s.warp > 0.02) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        const tint = s.world >= 0 ? PALETTES[s.world][1] : '255, 226, 170';
        drawWarp(g, stars, w, h, w / 2 + s.dirX * w * 0.12, h / 2 + s.dirY * h * 0.12, s.warp, dt, tint, Math.min(1, s.warp * 1.6) * (1 - s.reveal * 0.8));
        g.restore();
      }

      // 3. the world's own weather, cross-faded on entry/exit
      const target = s.world;
      if (target !== shownWorld) {
        worldAlpha = Math.max(0, worldAlpha - dt * 3);
        if (worldAlpha <= 0.001) {
          shownWorld = target;
          ensure(target);
        }
      } else {
        worldAlpha = Math.min(1, worldAlpha + dt * 2);
      }
      if (shownWorld >= 0 && parts.length) {
        const a = worldAlpha * Math.min(1, s.reveal * 1.4);
        if (a > 0.01) drawWorld(shownWorld, a, dt);
      }

      // 4. portal ring at the edge of the opening world
      if (s.world >= 0 && s.reveal > 0.002 && s.reveal < 0.995 && s.portalR > 0) {
        const pal = PALETTES[s.world];
        const cx = w / 2;
        const cy = h / 2;
        const ring = 1 - Math.abs(s.reveal * 2 - 1) * 0.6;
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 4; k += 1) {
          g.strokeStyle = `rgba(${k === 0 ? '255, 255, 255' : pal[k % 3]}, ${(ring * (k === 0 ? 0.95 : 0.4 / k)).toFixed(3)})`;
          g.lineWidth = k === 0 ? 2.5 : 6 + k * 10;
          g.beginPath();
          g.arc(cx, cy, s.portalR + k * 2, 0, Math.PI * 2);
          g.stroke();
        }
        // energy shards flung off the rim
        for (let k = 0; k < 28; k += 1) {
          const ang = (k / 28) * Math.PI * 2 + time * 0.8;
          const r0 = s.portalR + 6;
          const len = 18 + ((k * 37) % 40) * ring;
          g.strokeStyle = `rgba(${pal[k % 3]}, ${(ring * 0.7).toFixed(3)})`;
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          g.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len));
          g.stroke();
        }
        g.restore();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [quality]);

  if (quality === 'off') return null;
  return <canvas ref={ref} className="fx-canvas" aria-hidden="true" data-quality={quality} />;
}
