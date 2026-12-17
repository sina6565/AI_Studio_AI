import { useEffect, useRef } from 'react';
import { WORLDS } from '../worlds';
import { WORLD_FX, fxDpr, particleBudget, type ParticleKind, type Quality } from './worldFx';
import { drawWarp, fxState, makeStars, type Star } from './fxState';

/**
 * One 2D canvas over the cinematic stage that gives every world its own
 * weather: embers in GAME, data rain in WEB, film dust and light leaks in
 * VIDEO, sound waves in AUDIO, bokeh in CHARACTER, wireframe voxels in 3D —
 * plus hyperspace streaks while the camera flies and a glowing portal ring
 * as a world opens. Canvas 2D only (no WebGL), DPR-capped, paused when the
 * tab is hidden, and never mounted for reduced motion.
 */

interface P { x: number; y: number; vx: number; vy: number; s: number; a: number; t: number; c: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function hexToRgb(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

const PALETTES = WORLDS.map((w) => WORLD_FX[w.key].palette.map(hexToRgb));
const GLYPHS = '01アイウエオカキクケコサシスセソ<>/{}=#$ABCDEF';

function spawn(kind: ParticleKind, w: number, h: number, initial: boolean): P {
  const c = Math.floor(Math.random() * 3);
  switch (kind) {
    case 'embers':
      return { x: rnd(0, w), y: initial ? rnd(0, h) : h + rnd(0, 40), vx: rnd(-12, 12), vy: rnd(-90, -30), s: rnd(0.8, 2.8), a: rnd(0.4, 1), t: rnd(0, 6.28), c };
    case 'datarain':
      return { x: Math.round(rnd(0, w) / 18) * 18, y: initial ? rnd(-h, h) : rnd(-h * 0.5, -20), vx: 0, vy: rnd(140, 380), s: rnd(10, 15), a: rnd(0.35, 0.9), t: rnd(0, 100), c };
    case 'filmdust':
      return { x: rnd(0, w), y: rnd(0, h), vx: rnd(-6, 6), vy: rnd(-6, 6), s: rnd(0.5, 2.2), a: rnd(0.15, 0.7), t: rnd(0, 6.28), c };
    case 'waves':
      return { x: w * 0.68, y: h * 0.5, vx: 0, vy: 0, s: initial ? rnd(0, Math.max(w, h) * 0.7) : 0, a: rnd(0.25, 0.6), t: rnd(0, 6.28), c };
    case 'bokeh':
      return { x: rnd(0, w), y: rnd(0, h), vx: rnd(-8, 8), vy: rnd(-16, -4), s: rnd(6, 34), a: rnd(0.08, 0.32), t: rnd(0, 6.28), c };
    case 'voxels':
    default:
      return { x: rnd(0, w), y: rnd(0, h), vx: rnd(-0.4, 0.4), vy: rnd(-10, -3), s: rnd(8, 26), a: rnd(0.25, 0.7), t: rnd(0, 6.28), c };
  }
}

/** Soft round sprite, rendered once and stamped (far cheaper than shadowBlur). */
function makeGlow(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, `rgba(${rgb}, 1)`);
    grd.addColorStop(0.35, `rgba(${rgb}, .45)`);
    grd.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }
  return c;
}

function makeGrain(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d');
  if (g) {
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 22;
    }
    g.putImageData(img, 0, 0);
  }
  return c;
}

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
      switch (fx.particles) {
        case 'embers': {
          for (const p of parts) {
            p.t += dt * 3;
            p.x += (p.vx + Math.sin(p.t) * 14) * dt;
            p.y += p.vy * dt;
            if (p.y < -20) Object.assign(p, spawn('embers', w, h, false));
            const flick = 0.6 + 0.4 * Math.sin(p.t * 2.3);
            const s = p.s * 7;
            g.globalAlpha = alpha * p.a * flick;
            g.drawImage(sprites[p.c], p.x - s / 2, p.y - s / 2, s, s);
            g.fillStyle = `rgba(255, 240, 200, ${(alpha * p.a * flick).toFixed(3)})`;
            g.fillRect(p.x - p.s * 0.3, p.y - p.s * 0.3, p.s * 0.6, p.s * 0.6);
          }
          // heat haze from the ground
          g.globalAlpha = alpha * 0.35;
          const grd = g.createLinearGradient(0, h, 0, h * 0.55);
          grd.addColorStop(0, `rgba(${pal[0]}, .55)`);
          grd.addColorStop(1, `rgba(${pal[0]}, 0)`);
          g.fillStyle = grd;
          g.fillRect(0, h * 0.55, w, h * 0.45);
          break;
        }
        case 'datarain': {
          g.font = '600 13px "Space Grotesk", monospace';
          g.textAlign = 'center';
          for (const p of parts) {
            p.y += p.vy * dt;
            p.t += dt * 12;
            if (p.y > h + 140) Object.assign(p, spawn('datarain', w, h, false));
            for (let k = 0; k < 7; k += 1) {
              const a = alpha * p.a * (1 - k / 7) * (k === 0 ? 1.4 : 0.8);
              g.fillStyle = k === 0 ? `rgba(230, 251, 255, ${Math.min(1, a).toFixed(3)})` : `rgba(${pal[k % 2]}, ${a.toFixed(3)})`;
              const ch = GLYPHS[(Math.floor(p.t) + k * 7 + Math.floor(p.x)) % GLYPHS.length];
              g.fillText(ch, p.x, p.y - k * p.s * 1.15);
            }
          }
          // neon horizon grid
          g.globalAlpha = alpha * 0.45;
          g.strokeStyle = `rgba(${pal[1]}, .55)`;
          g.lineWidth = 1;
          const hy = h * 0.72;
          const off = (time * 40) % 40;
          for (let y = 0; y < 9; y += 1) {
            const yy = hy + Math.pow((y * 40 + off) / 360, 2) * (h - hy);
            g.beginPath();
            g.moveTo(0, yy);
            g.lineTo(w, yy);
            g.stroke();
          }
          for (let x = -12; x <= 12; x += 1) {
            g.beginPath();
            g.moveTo(w / 2 + x * 30, hy);
            g.lineTo(w / 2 + x * 220, h);
            g.stroke();
          }
          break;
        }
        case 'filmdust': {
          for (const p of parts) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.t += dt;
            if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) Object.assign(p, spawn('filmdust', w, h, true));
            const s = p.s * 6;
            g.globalAlpha = alpha * p.a * (0.6 + 0.4 * Math.sin(p.t * 1.7));
            g.drawImage(sprites[p.c], p.x - s / 2, p.y - s / 2, s, s);
          }
          // projector light leak + gate flicker
          const leak = 0.5 + 0.5 * Math.sin(time * 0.7);
          g.globalAlpha = alpha * (0.22 + leak * 0.18);
          const lg = g.createRadialGradient(w * 1.02, h * 0.15, 0, w * 1.02, h * 0.15, w * 0.55);
          lg.addColorStop(0, `rgba(${pal[1]}, .9)`);
          lg.addColorStop(0.4, `rgba(${pal[0]}, .35)`);
          lg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = lg;
          g.fillRect(0, 0, w, h);
          // film scratches
          g.globalCompositeOperation = 'source-over';
          if (Math.random() < 0.35) {
            g.globalAlpha = alpha * rnd(0.08, 0.22);
            g.fillStyle = '#fff6e0';
            g.fillRect(rnd(0, w), 0, 1, h);
          }
          break;
        }
        case 'waves': {
          const cx = w * 0.7;
          const cy = h * 0.48;
          const maxR = Math.max(w, h) * 0.75;
          g.lineWidth = 1.5;
          for (const p of parts) {
            p.s += dt * 90;
            if (p.s > maxR) Object.assign(p, spawn('waves', w, h, false));
            const fade = 1 - p.s / maxR;
            g.strokeStyle = `rgba(${pal[p.c]}, ${(alpha * p.a * fade * 0.5).toFixed(3)})`;
            g.beginPath();
            g.arc(cx, cy, p.s, 0, Math.PI * 2);
            g.stroke();
          }
          // live waveform across the lower third
          for (let line = 0; line < 3; line += 1) {
            g.strokeStyle = `rgba(${pal[line]}, ${(alpha * (0.55 - line * 0.13)).toFixed(3)})`;
            g.lineWidth = 2 - line * 0.4;
            g.beginPath();
            for (let x = 0; x <= w; x += 8) {
              const env = Math.sin((x / w) * Math.PI);
              const y = h * 0.8 + Math.sin(x * 0.018 + time * (2.2 + line * 0.7)) * 26 * env * Math.sin(time * 1.3 + line) + Math.sin(x * 0.051 - time * 3.1) * 9 * env;
              if (x === 0) g.moveTo(x, y);
              else g.lineTo(x, y);
            }
            g.stroke();
          }
          // equaliser at the bottom edge
          const bars = quality === 'low' ? 28 : 56;
          const bw = w / bars;
          for (let b = 0; b < bars; b += 1) {
            const v = Math.abs(Math.sin(time * 2.4 + b * 0.55) * Math.cos(time * 1.3 + b * 0.21));
            const bh = 4 + v * h * 0.05;
            g.fillStyle = `rgba(${pal[b % 2]}, ${(alpha * 0.3).toFixed(3)})`;
            g.fillRect(b * bw + 2, h - bh, bw - 4, bh);
          }
          break;
        }
        case 'bokeh': {
          for (const p of parts) {
            p.t += dt;
            p.x += (p.vx + Math.sin(p.t * 0.6) * 6) * dt;
            p.y += p.vy * dt;
            if (p.y < -60) Object.assign(p, spawn('bokeh', w, h, false), { y: h + 40 });
            const s = p.s * 2.4;
            g.globalAlpha = alpha * p.a;
            g.drawImage(sprites[p.c], p.x - s / 2, p.y - s / 2, s, s);
            // twinkling four-point sparkle on the small ones
            if (p.s < 14) {
              const tw = Math.max(0, Math.sin(p.t * 2.2));
              const L = 4 + tw * 9;
              g.globalAlpha = alpha * tw * 0.8;
              g.strokeStyle = '#fff';
              g.lineWidth = 1;
              g.beginPath();
              g.moveTo(p.x - L, p.y);
              g.lineTo(p.x + L, p.y);
              g.moveTo(p.x, p.y - L);
              g.lineTo(p.x, p.y + L);
              g.stroke();
            }
          }
          break;
        }
        case 'voxels': {
          g.lineWidth = 1;
          // perspective floor grid that scrolls toward the viewer
          g.strokeStyle = `rgba(${pal[0]}, ${(alpha * 0.35).toFixed(3)})`;
          const hy = h * 0.66;
          const off = (time * 0.35) % 1;
          for (let y = 0; y < 12; y += 1) {
            const z = (y + off) / 12;
            const yy = hy + z * z * (h - hy);
            g.beginPath();
            g.moveTo(0, yy);
            g.lineTo(w, yy);
            g.stroke();
          }
          for (let x = -14; x <= 14; x += 1) {
            g.beginPath();
            g.moveTo(w / 2 + x * 26, hy);
            g.lineTo(w / 2 + x * 190, h);
            g.stroke();
          }
          // floating wireframe cubes
          for (const p of parts) {
            p.t += dt * 0.6;
            p.y += p.vy * dt;
            if (p.y < -40) Object.assign(p, spawn('voxels', w, h, false), { y: h + 30 });
            const a = p.t;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const cb = Math.cos(a * 0.7);
            const sb = Math.sin(a * 0.7);
            const pts = [-1, 1].flatMap((X) => [-1, 1].flatMap((Y) => [-1, 1].map((Z) => {
              const x1 = X * ca - Z * sa;
              const z1 = X * sa + Z * ca;
              const y1 = Y * cb - z1 * sb;
              return [p.x + x1 * p.s * 0.5, p.y + y1 * p.s * 0.5];
            })));
            g.strokeStyle = `rgba(${pal[p.c]}, ${(alpha * p.a).toFixed(3)})`;
            g.beginPath();
            const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
            for (const [m, n] of E) {
              g.moveTo(pts[m][0], pts[m][1]);
              g.lineTo(pts[n][0], pts[n][1]);
            }
            g.stroke();
          }
          break;
        }
        default:
          break;
      }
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
