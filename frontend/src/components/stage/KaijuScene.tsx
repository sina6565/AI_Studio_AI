import { useRef } from 'react';
import { useCanvasLoop } from '../cinematic/scenes/canvasLoop';

/**
 * VIDEO world (owner, 2026-12-19): a cinematic sci-fi night shoot, drawn in
 * code — an ORIGINAL giant creature ("the Lumen Titan": crystal horns, four
 * glowing eyes, cyan veins, a ridge of light shards) wading through a city at
 * night, searchlights, spaceships with engine trails, and a film-set
 * viewfinder (REC, timecode, framing marks). No existing character, film
 * footage or logo is used or imitated.
 */

type Ship = { x: number; y: number; v: number; s: number; kind: 0 | 1; phase: number };
type Building = { x: number; w: number; h: number; layer: number; seed: number };

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

function city(seed: number, count: number, layer: number): Building[] {
  const out: Building[] = [];
  let x = -0.05;
  for (let i = 0; i < count; i += 1) {
    const w = 0.035 + hash(seed + i) * 0.06;
    out.push({ x, w, h: (layer === 0 ? 0.18 : 0.28) + hash(seed + i * 3.1) * (layer === 0 ? 0.22 : 0.3), layer, seed: seed + i });
    x += w + 0.004;
  }
  return out;
}

const FAR = city(11, 40, 0);
const NEAR = city(71, 34, 1);

function drawBuildings(g: CanvasRenderingContext2D, list: Building[], w: number, h: number, t: number, ground: number, near: boolean) {
  for (const b of list) {
    const bx = b.x * w;
    const bw = b.w * w;
    const bh = b.h * h;
    const top = ground - bh;
    g.fillStyle = near ? '#070a16' : '#0c1124';
    g.fillRect(bx, top, bw, bh);
    // rim light from the creature's glow
    g.fillStyle = near ? 'rgba(80,220,255,.10)' : 'rgba(120,140,255,.06)';
    g.fillRect(bx, top, 2, bh);
    // windows
    const cols = Math.max(2, Math.floor(bw / (near ? 9 : 7)));
    const rows = Math.floor(bh / (near ? 12 : 9));
    for (let r = 1; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const k = hash(b.seed * 13 + r * 7 + c);
        if (k > (near ? 0.62 : 0.55)) continue;
        const flick = 0.55 + 0.45 * Math.sin(t * (0.4 + k) + k * 40);
        g.fillStyle = k < 0.12 ? `rgba(120,220,255,${0.5 * flick})` : `rgba(255,214,140,${(near ? 0.55 : 0.35) * flick})`;
        g.fillRect(bx + 3 + c * (bw - 4) / cols, top + r * (near ? 12 : 9), near ? 3 : 2, near ? 4 : 3);
      }
    }
    if (b.h > (near ? 0.5 : 0.36)) {
      // antenna beacon
      g.fillStyle = `rgba(255,60,70,${0.4 + 0.6 * (Math.sin(t * 3 + b.seed) > 0.6 ? 1 : 0)})`;
      g.beginPath();
      g.arc(bx + bw / 2, top - 6, 2, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function drawTitan(g: CanvasRenderingContext2D, cx: number, ground: number, s: number, t: number) {
  const breathe = Math.sin(t * 1.1) * 0.012;
  const step = Math.sin(t * 0.9);
  const pulse = 0.55 + 0.45 * Math.sin(t * 2.2);
  g.save();
  g.translate(cx, ground);
  g.scale(s, s * (1 + breathe));
  // body glow behind
  const halo = g.createRadialGradient(0, -260, 20, 0, -260, 320);
  halo.addColorStop(0, `rgba(70,230,255,${0.22 * pulse})`);
  halo.addColorStop(1, 'rgba(70,230,255,0)');
  g.fillStyle = halo;
  g.fillRect(-340, -600, 680, 620);

  g.fillStyle = '#05070f';
  g.strokeStyle = 'rgba(110,235,255,.35)';
  g.lineWidth = 2;
  // legs (wading, alternate)
  for (const side of [-1, 1]) {
    const lift = side * step * 10;
    g.beginPath();
    g.moveTo(side * 40, -150);
    g.quadraticCurveTo(side * 70, -80 + lift, side * 62, 0);
    g.lineTo(side * 18, 0);
    g.quadraticCurveTo(side * 30, -80, side * 12, -140);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // torso: hunched, broad shoulders
  g.beginPath();
  g.moveTo(-95, -150);
  g.bezierCurveTo(-120, -260, -100, -360, -40, -390);
  g.bezierCurveTo(0, -410, 50, -400, 85, -360);
  g.bezierCurveTo(120, -300, 110, -200, 90, -150);
  g.closePath();
  g.fill();
  g.stroke();
  // long arms with three-fingered hands
  for (const side of [-1, 1]) {
    const sw = Math.sin(t * 0.9 + (side > 0 ? 0 : Math.PI)) * 0.12;
    g.save();
    g.translate(side * 88, -340);
    g.rotate(side * (0.35 + sw));
    g.beginPath();
    g.moveTo(-14, 0);
    g.quadraticCurveTo(side * 30, 90, side * 10, 190);
    g.lineTo(side * 34, 190);
    g.quadraticCurveTo(side * 56, 90, 16, 0);
    g.closePath();
    g.fill();
    g.stroke();
    for (let f = -1; f <= 1; f += 1) {
      g.beginPath();
      g.moveTo(side * 22 + f * 8, 186);
      g.lineTo(side * 22 + f * 14, 226);
      g.lineTo(side * 22 + f * 8 + 4, 190);
      g.fill();
    }
    g.restore();
  }
  // head: low and wide, crystal horns
  g.beginPath();
  g.moveTo(-46, -380);
  g.bezierCurveTo(-60, -430, -20, -455, 10, -452);
  g.bezierCurveTo(48, -450, 66, -420, 52, -378);
  g.closePath();
  g.fill();
  g.stroke();
  const horn = (x: number, y: number, len: number, lean: number) => {
    const grad = g.createLinearGradient(x, y, x + lean, y - len);
    grad.addColorStop(0, 'rgba(60,200,255,.9)');
    grad.addColorStop(1, 'rgba(220,250,255,.95)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - 7, y);
    g.lineTo(x + lean, y - len);
    g.lineTo(x + 7, y);
    g.closePath();
    g.fill();
  };
  g.shadowColor = 'rgba(90,230,255,.9)';
  g.shadowBlur = 18;
  horn(-30, -436, 46, -26);
  horn(36, -432, 52, 30);
  horn(4, -450, 30, 4);
  // shoulder + back light shards (crystals, not plates)
  for (let i = 0; i < 7; i += 1) {
    const x = -80 + i * 26;
    const y = -360 + Math.abs(i - 3) * 14;
    horn(x, y, 26 + (3 - Math.abs(i - 3)) * 9 + Math.sin(t * 2 + i) * 3, (i - 3) * 4);
  }
  // four eyes
  g.fillStyle = `rgba(255,236,150,${0.7 + 0.3 * pulse})`;
  g.shadowColor = 'rgba(255,220,120,1)';
  for (const [ex, ey] of [[-18, -414], [6, -418], [28, -412], [-2, -402]] as const) {
    g.beginPath();
    g.ellipse(ex, ey, 5, 2.6, 0, 0, Math.PI * 2);
    g.fill();
  }
  // bioluminescent veins
  g.shadowColor = 'rgba(90,230,255,.9)';
  g.shadowBlur = 10;
  g.strokeStyle = `rgba(110,240,255,${0.35 + 0.45 * pulse})`;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-60, -170); g.bezierCurveTo(-70, -250, -30, -300, -10, -360);
  g.moveTo(50, -170); g.bezierCurveTo(70, -240, 40, -300, 20, -360);
  g.moveTo(-10, -360); g.quadraticCurveTo(0, -300, 5, -240);
  g.stroke();
  g.restore();
}

function drawShip(g: CanvasRenderingContext2D, s: Ship, w: number, h: number, t: number) {
  const x = s.x * w;
  const y = s.y * h + Math.sin(t * 1.3 + s.phase) * 6;
  g.save();
  g.translate(x, y);
  g.scale(s.s, s.s);
  // engine trail
  const trail = g.createLinearGradient(0, 0, -s.v * 900, 0);
  trail.addColorStop(0, 'rgba(140,200,255,.65)');
  trail.addColorStop(1, 'rgba(140,200,255,0)');
  g.strokeStyle = trail;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-16, 0);
  g.lineTo(-16 - Math.sign(s.v) * 160, 0);
  g.stroke();
  if (s.kind === 0) {
    // saucer cruiser with a tractor-light under it
    g.fillStyle = '#1a2340';
    g.beginPath(); g.ellipse(0, 0, 34, 8, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(160,220,255,.85)';
    g.beginPath(); g.ellipse(0, -6, 12, 7, 0, Math.PI, 0); g.fill();
    for (let i = -2; i <= 2; i += 1) {
      g.fillStyle = `rgba(255,${180 + i * 10},90,${0.5 + 0.5 * Math.sin(t * 6 + i)})`;
      g.fillRect(i * 11 - 2, 2, 4, 2);
    }
    const beam = g.createLinearGradient(0, 8, 0, 140);
    beam.addColorStop(0, 'rgba(150,230,255,.22)');
    beam.addColorStop(1, 'rgba(150,230,255,0)');
    g.fillStyle = beam;
    g.beginPath(); g.moveTo(-10, 8); g.lineTo(10, 8); g.lineTo(34, 140); g.lineTo(-34, 140); g.closePath(); g.fill();
  } else {
    // sleek interceptor
    g.fillStyle = '#d7e3ff';
    g.beginPath();
    g.moveTo(24 * Math.sign(s.v), 0);
    g.lineTo(-14 * Math.sign(s.v), -6);
    g.lineTo(-8 * Math.sign(s.v), 0);
    g.lineTo(-14 * Math.sign(s.v), 6);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,120,80,.95)';
    g.beginPath(); g.arc(-10 * Math.sign(s.v), 0, 3, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

export function KaijuScene({ rtl }: { rtl?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shipsRef = useRef<Ship[]>([
    { x: 0.1, y: 0.16, v: 0.035, s: 1, kind: 0, phase: 0 },
    { x: 0.7, y: 0.1, v: -0.11, s: 0.8, kind: 1, phase: 1 },
    { x: 0.3, y: 0.24, v: 0.14, s: 0.7, kind: 1, phase: 2 },
    { x: 0.9, y: 0.3, v: -0.05, s: 0.6, kind: 0, phase: 3 },
  ]);
  useCanvasLoop(ref, (g, w, h, t, dt) => {
    const ground = h * 0.9;
    // night sky
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#03040c');
    sky.addColorStop(0.55, '#0b1030');
    sky.addColorStop(1, '#1a1440');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // moon behind clouds
    g.fillStyle = 'rgba(230,236,255,.85)';
    g.beginPath(); g.arc(w * 0.66, h * 0.2, h * 0.055, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(20,24,50,.7)';
    for (let i = 0; i < 3; i += 1) {
      const cx = ((t * 0.01 + i * 0.37) % 1.3 - 0.15) * w;
      g.beginPath(); g.ellipse(cx, h * (0.14 + i * 0.05), w * 0.12, h * 0.025, 0, 0, Math.PI * 2); g.fill();
    }
    // searchlights
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i += 1) {
      const ox = w * (0.18 + i * 0.32);
      const a = -Math.PI / 2 + Math.sin(t * (0.35 + i * 0.1) + i * 2) * 0.55;
      const len = h * 1.1;
      const grad = g.createLinearGradient(ox, ground, ox + Math.cos(a) * len, ground + Math.sin(a) * len);
      grad.addColorStop(0, 'rgba(200,220,255,.20)');
      grad.addColorStop(1, 'rgba(200,220,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(ox, ground);
      g.lineTo(ox + Math.cos(a - 0.06) * len, ground + Math.sin(a - 0.06) * len);
      g.lineTo(ox + Math.cos(a + 0.06) * len, ground + Math.sin(a + 0.06) * len);
      g.closePath();
      g.fill();
    }
    g.restore();
    // far city
    drawBuildings(g, FAR, w, h, t, ground - h * 0.04, false);
    // the creature: wades slowly across, between the skylines
    const walk = ((t * 0.016 + 0.62) % 1.4) - 0.2;
    const cx = (rtl ? 1 - walk : walk) * w;
    drawTitan(g, cx, ground + h * 0.02, (h / 560) * 0.86, t);
    // ships
    for (const s of shipsRef.current) {
      s.x += s.v * dt;
      if (s.x > 1.2) s.x = -0.2;
      if (s.x < -0.2) s.x = 1.2;
      drawShip(g, s, w, h, t);
    }
    // near city + haze
    drawBuildings(g, NEAR, w, h, t, ground + h * 0.1, true);
    const haze = g.createLinearGradient(0, ground - h * 0.2, 0, h);
    haze.addColorStop(0, 'rgba(60,40,120,0)');
    haze.addColorStop(1, 'rgba(60,40,120,.35)');
    g.fillStyle = haze;
    g.fillRect(0, ground - h * 0.2, w, h);
    // film-set viewfinder
    const m = Math.min(w, h) * 0.05;
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.lineWidth = 2;
    const corner = (x: number, y: number, dx: number, dy: number) => {
      g.beginPath(); g.moveTo(x, y + dy * 22); g.lineTo(x, y); g.lineTo(x + dx * 22, y); g.stroke();
    };
    corner(m, m, 1, 1); corner(w - m, m, -1, 1); corner(m, h - m, 1, -1); corner(w - m, h - m, -1, -1);
    g.strokeStyle = 'rgba(255,255,255,.25)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(w / 2 - 10, h / 2); g.lineTo(w / 2 + 10, h / 2); g.moveTo(w / 2, h / 2 - 10); g.lineTo(w / 2, h / 2 + 10); g.stroke();
    g.font = '600 12px "Space Grotesk", monospace';
    g.fillStyle = Math.sin(t * 4) > 0 ? 'rgba(255,60,60,.95)' : 'rgba(255,60,60,.25)';
    g.beginPath(); g.arc(m + 8, m + 36, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.fillText('REC', m + 18, m + 40);
    const frames = Math.floor(t * 24);
    const tc = `00:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(Math.floor(t) % 60).padStart(2, '0')}:${String(frames % 24).padStart(2, '0')}`;
    g.fillText(tc, w - m - 96, m + 40);
    g.fillText('SC 12  TK 3  4K', w - m - 112, h - m - 12);
  });
  return <canvas ref={ref} className="st-canvas" aria-hidden="true" />;
}

export default KaijuScene;
