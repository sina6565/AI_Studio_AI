import { useRef } from 'react';
import { useCanvasLoop } from '../cinematic/scenes/canvasLoop';

/**
 * AUDIO & MUSIC world (owner, 2026-12-19): a live show drawn in code —
 * it alternates between a rock stage (guitarist, bassist, drum kit, pyro)
 * and a DJ set (booth, decks, LED wall), with a crowd raising hands to the
 * beat, sweeping moving-head beams, lasers and animated equalizers.
 * Visual only: the page plays SINA's own soft score, never a third party's.
 */

const BPM = 124;
const SET = 18; // seconds per set (rock ⇄ DJ)

const hash = (n: number) => {
  const s = Math.sin(n * 91.7) * 43758.5453;
  return s - Math.floor(s);
};

function figure(g: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, kind: 'guitar' | 'bass' | 'dj', beat: number) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = '#05060c';
  const bob = Math.sin(beat * Math.PI * 2) * 3;
  // legs
  g.fillRect(-9, -46, 7, 46);
  g.fillRect(3, -46, 7, 46);
  // body + head
  g.beginPath(); g.ellipse(0, -66 + bob, 14, 24, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(0, -100 + bob, 10, 0, Math.PI * 2); g.fill();
  if (kind === 'dj') {
    // headphones + arm on the crossfader, one arm up on the drop
    g.strokeStyle = '#05060c';
    g.lineWidth = 4;
    g.beginPath(); g.arc(0, -100 + bob, 13, Math.PI, 0); g.stroke();
    const up = Math.max(0, Math.sin(t * 0.8)) > 0.7;
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(10, -78 + bob); g.lineTo(up ? 22 : 26, up ? -128 : -50); g.stroke();
    g.beginPath(); g.moveTo(-10, -78 + bob); g.lineTo(-24, -50); g.stroke();
  } else {
    // guitar body + neck, strumming arm
    g.save();
    g.rotate(kind === 'guitar' ? -0.45 : -0.3);
    g.fillStyle = kind === 'guitar' ? '#c2183c' : '#1f6fd1';
    g.beginPath(); g.ellipse(4, -58, 15, 10, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a1a0e';
    g.fillRect(16, -61, kind === 'guitar' ? 44 : 54, 5);
    g.restore();
    g.strokeStyle = '#05060c';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(-8, -78 + bob); g.lineTo(-2, -60 + Math.sin(t * 16) * 5); g.stroke();
  }
  g.restore();
}

export function ConcertScene() {
  const ref = useRef<HTMLCanvasElement>(null);
  useCanvasLoop(ref, (g, w, h, t) => {
    const beatT = (t * BPM) / 60;
    const beat = beatT % 1;
    const kick = Math.pow(1 - beat, 3);
    const set = Math.floor(t / SET) % 2 === 0 ? 'rock' : 'dj';
    const setLocal = (t % SET) / SET;
    const fade = Math.min(1, setLocal * 10, (1 - setLocal) * 10);
    const stageY = h * 0.62;

    // hall
    g.fillStyle = '#040309';
    g.fillRect(0, 0, w, h);
    // LED wall
    const wallX = w * 0.18;
    const wallW = w * 0.64;
    const wallY = h * 0.12;
    const wallH = h * 0.36;
    const wallGrad = g.createLinearGradient(wallX, 0, wallX + wallW, 0);
    const hue = (t * 18) % 360;
    wallGrad.addColorStop(0, `hsla(${hue},90%,45%,${0.35 + kick * 0.3})`);
    wallGrad.addColorStop(0.5, `hsla(${(hue + 60) % 360},90%,55%,${0.3 + kick * 0.25})`);
    wallGrad.addColorStop(1, `hsla(${(hue + 140) % 360},90%,45%,${0.35 + kick * 0.3})`);
    g.fillStyle = wallGrad;
    g.fillRect(wallX, wallY, wallW, wallH);
    // equalizer on the wall (32 bands)
    const bands = 32;
    for (let i = 0; i < bands; i += 1) {
      const f = i / bands;
      const lvl = Math.max(0.08, Math.min(1, 0.35 + 0.45 * Math.sin(t * (3 + f * 7) + i * 0.7) * (1 - f * 0.5) + kick * (1 - f) * 0.5));
      const bw = wallW / bands;
      const bh = wallH * 0.85 * lvl;
      const segs = Math.floor(bh / 6);
      for (let s = 0; s < segs; s += 1) {
        const k = s / (wallH * 0.85 / 6);
        g.fillStyle = k > 0.8 ? 'rgba(255,70,90,.95)' : k > 0.55 ? 'rgba(255,210,80,.95)' : 'rgba(90,255,200,.9)';
        g.fillRect(wallX + i * bw + 2, wallY + wallH - 4 - s * 6, bw - 4, 4);
      }
    }
    g.strokeStyle = 'rgba(255,255,255,.15)';
    g.strokeRect(wallX, wallY, wallW, wallH);

    // truss
    g.strokeStyle = '#1c1d2c';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(w * 0.06, h * 0.07); g.lineTo(w * 0.94, h * 0.07); g.stroke();
    g.beginPath(); g.moveTo(w * 0.06, h * 0.07); g.lineTo(w * 0.06, stageY); g.moveTo(w * 0.94, h * 0.07); g.lineTo(w * 0.94, stageY); g.stroke();

    // moving-head beams + lasers
    g.save();
    g.globalCompositeOperation = 'lighter';
    const heads = 7;
    for (let i = 0; i < heads; i += 1) {
      const ox = w * (0.1 + (i / (heads - 1)) * 0.8);
      const a = Math.PI / 2 + Math.sin(t * 0.9 + i * 0.8) * 0.6;
      const len = h * 1.05;
      const col = i % 3 === 0 ? '255,80,200' : i % 3 === 1 ? '80,200,255' : '255,210,90';
      const grad = g.createLinearGradient(ox, h * 0.07, ox + Math.cos(a) * len, h * 0.07 + Math.sin(a) * len);
      grad.addColorStop(0, `rgba(${col},${0.32 + kick * 0.25})`);
      grad.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(ox, h * 0.07);
      g.lineTo(ox + Math.cos(a - 0.09) * len, h * 0.07 + Math.sin(a - 0.09) * len);
      g.lineTo(ox + Math.cos(a + 0.09) * len, h * 0.07 + Math.sin(a + 0.09) * len);
      g.closePath();
      g.fill();
    }
    if (set === 'dj') {
      for (let i = 0; i < 9; i += 1) {
        const a = -Math.PI / 2 + (i - 4) * 0.12 + Math.sin(t * 1.7) * 0.25;
        g.strokeStyle = `rgba(90,255,120,${0.35 * fade})`;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(w / 2, stageY - h * 0.08);
        g.lineTo(w / 2 + Math.cos(a) * w, stageY - h * 0.08 + Math.sin(a) * w);
        g.stroke();
      }
    }
    g.restore();

    // stage deck
    g.fillStyle = '#0d0c16';
    g.fillRect(0, stageY, w, h * 0.05);
    g.fillStyle = `rgba(255,190,90,${0.25 + kick * 0.4})`;
    g.fillRect(0, stageY, w, 2);

    // performers
    const s = h / 420;
    g.globalAlpha = fade;
    if (set === 'rock') {
      figure(g, w * 0.3, stageY, s, t, 'guitar', beatT * 0.5);
      figure(g, w * 0.7, stageY, s, t, 'bass', beatT * 0.5 + 0.5);
      // drum kit on a riser
      g.fillStyle = '#05060c';
      g.fillRect(w * 0.44, stageY - 20 * s, w * 0.12, 20 * s);
      g.beginPath(); g.arc(w / 2, stageY - 34 * s, 18 * s, 0, Math.PI * 2); g.fill();
      g.fillStyle = `rgba(255,220,150,${0.35 + kick * 0.6})`;
      g.beginPath(); g.ellipse(w * 0.46, stageY - 56 * s, 14 * s, 3 * s, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(w * 0.54, stageY - 60 * s, 14 * s, 3 * s, 0, 0, Math.PI * 2); g.fill();
      // pyro on the downbeat of every 4 bars
      const bar = Math.floor(beatT / 4) % 4;
      if (bar === 3 && beat < 0.5) {
        for (const px of [0.12, 0.88]) {
          const flame = g.createLinearGradient(0, stageY, 0, stageY - h * 0.35);
          flame.addColorStop(0, 'rgba(255,200,90,.9)');
          flame.addColorStop(1, 'rgba(255,60,0,0)');
          g.fillStyle = flame;
          g.beginPath();
          g.moveTo(w * px - 12, stageY);
          g.quadraticCurveTo(w * px + Math.sin(t * 30) * 8, stageY - h * 0.4 * (1 - beat), w * px + 12, stageY);
          g.fill();
        }
      }
    } else {
      // DJ booth with glowing decks
      g.fillStyle = '#07070f';
      g.fillRect(w * 0.38, stageY - 46 * s, w * 0.24, 46 * s);
      figure(g, w / 2, stageY - 46 * s, s * 0.9, t, 'dj', beatT);
      g.fillStyle = '#07070f';
      g.fillRect(w * 0.38, stageY - 46 * s, w * 0.24, 46 * s);
      for (const dx of [0.43, 0.57]) {
        g.strokeStyle = `rgba(90,220,255,${0.6 + kick * 0.4})`;
        g.lineWidth = 2;
        g.beginPath(); g.ellipse(w * dx, stageY - 40 * s, 16 * s, 4 * s, 0, 0, Math.PI * 2); g.stroke();
      }
      g.fillStyle = `rgba(255,80,200,${0.5 + kick * 0.5})`;
      g.fillRect(w * 0.38, stageY - 10 * s, w * 0.24, 3 * s);
    }
    g.globalAlpha = 1;

    // crowd: three rows of heads and raised hands, jumping on the beat
    const rows = 3;
    for (let r = 0; r < rows; r += 1) {
      const y0 = h * (0.8 + r * 0.075);
      const size = (10 + r * 4) * s;
      const n = Math.ceil(w / (size * 2.4)) + 1;
      for (let i = 0; i < n; i += 1) {
        const k = hash(r * 100 + i);
        const x = i * size * 2.4 + (r % 2) * size * 1.2 + (k - 0.5) * size;
        const jump = Math.max(0, Math.sin((beatT + k * 0.5) * Math.PI)) * size * 0.6 * (k > 0.3 ? 1 : 0.2);
        g.fillStyle = r === rows - 1 ? '#020205' : r === 1 ? '#06060d' : '#0a0a16';
        g.beginPath(); g.arc(x, y0 - jump, size, 0, Math.PI * 2); g.fill();
        g.fillRect(x - size * 1.1, y0 - jump + size * 0.6, size * 2.2, size * 3);
        if (k > 0.45) {
          // a raised hand (some with a phone light)
          const side = k > 0.7 ? 1 : -1;
          g.strokeStyle = g.fillStyle as string;
          g.lineWidth = size * 0.45;
          g.lineCap = 'round';
          const sway = Math.sin(t * 2 + k * 10) * size * 0.5;
          g.beginPath();
          g.moveTo(x + side * size * 0.8, y0 - jump + size);
          g.lineTo(x + side * size * 1.2 + sway, y0 - jump - size * 2.2);
          g.stroke();
          if (k > 0.9) {
            g.fillStyle = 'rgba(255,255,230,.9)';
            g.fillRect(x + side * size * 1.2 + sway - 2, y0 - jump - size * 2.6, 4, 6);
          }
        }
      }
    }
    // confetti on the drop
    if (set === 'dj' && setLocal > 0.45 && setLocal < 0.75) {
      for (let i = 0; i < 70; i += 1) {
        const k = hash(i + 7);
        const x = ((k * w + Math.sin(t + i) * 30) % w + w) % w;
        const y = ((t * (40 + k * 60) + k * h) % (h * 0.8));
        g.fillStyle = `hsla(${(k * 360 + t * 40) % 360},90%,65%,.9)`;
        g.fillRect(x, y, 4, 7);
      }
    }
    // strobe on the kick
    if (kick > 0.9) {
      g.fillStyle = 'rgba(255,255,255,.05)';
      g.fillRect(0, 0, w, h);
    }
  });
  return <canvas ref={ref} className="st-canvas" aria-hidden="true" />;
}

export default ConcertScene;
