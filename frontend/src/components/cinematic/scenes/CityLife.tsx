import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useCanvasLoop } from './canvasLoop';

/**
 * Life for the city worlds (WEB "digital city", 3D wireframe city):
 * a tall neon billboard reading "M. SAFARPOUR" on its own tower, light-trail
 * traffic on two elevated highways, a sky train gliding along its rail and
 * patrol drones/robots. Canvas 2D + CSS, original drawing code only.
 */
export interface Lane { y0: number; y1: number; bend: number; speed: number; dir: 1 | -1; color: string; count: number }

export const LANES: Lane[] = [
  { y0: 0.8, y1: 0.7, bend: -0.06, speed: 0.11, dir: 1, color: '255,244,220', count: 9 },
  { y0: 0.82, y1: 0.72, bend: -0.06, speed: 0.09, dir: -1, color: '255,70,90', count: 8 },
  { y0: 0.9, y1: 0.86, bend: 0.03, speed: 0.15, dir: 1, color: '120,220,255', count: 7 },
];

/** Point on a lane at parameter p (0..1 across the screen), in 0..1 units. */
export function lanePoint(l: Lane, p: number): { x: number; y: number } {
  const x = p;
  const y = l.y0 + (l.y1 - l.y0) * p + l.bend * Math.sin(p * Math.PI);
  return { x, y };
}

/** Sky-train position (0..1 of the run, may be <0 or >1 off screen) at time t. */
export function trainProgress(t: number, period = 11): number {
  return ((t % period) / period) * 1.6 - 0.3;
}

export function CityLife({ variant }: { variant: 'neon' | 'wire' }) {
  const { i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wire = variant === 'wire';
  useCanvasLoop(canvasRef, (g, w, h, t) => {
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    // Elevated highways with streaming head/tail lights.
    for (const l of LANES) {
      g.strokeStyle = wire ? 'rgba(90,200,255,.22)' : 'rgba(150,200,255,.12)';
      g.lineWidth = 2;
      g.beginPath();
      for (let p = 0; p <= 1.001; p += 0.05) {
        const pt = lanePoint(l, p);
        if (p === 0) g.moveTo(pt.x * w, pt.y * h);
        else g.lineTo(pt.x * w, pt.y * h);
      }
      g.stroke();
      for (let k = 0; k < l.count; k += 1) {
        let p = (t * l.speed + k / l.count) % 1;
        if (l.dir < 0) p = 1 - p;
        const a = lanePoint(l, p);
        const b = lanePoint(l, p - l.dir * 0.035);
        const grad = g.createLinearGradient(a.x * w, a.y * h, b.x * w, b.y * h);
        grad.addColorStop(0, `rgba(${l.color},.95)`);
        grad.addColorStop(1, `rgba(${l.color},0)`);
        g.strokeStyle = grad;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(a.x * w, a.y * h);
        g.lineTo(b.x * w, b.y * h);
        g.stroke();
        g.fillStyle = `rgba(${l.color},.9)`;
        g.beginPath();
        g.arc(a.x * w, a.y * h, 2.2, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
    // Sky-train rail + train.
    const railY = h * 0.34;
    const railTilt = h * 0.06;
    const railAt = (x: number) => railY + railTilt * (x / w - 0.5);
    g.strokeStyle = wire ? 'rgba(120,220,255,.45)' : 'rgba(200,230,255,.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, railAt(0));
    g.lineTo(w, railAt(w));
    g.stroke();
    for (let x = w * 0.08; x < w; x += w * 0.18) {
      g.strokeStyle = 'rgba(160,200,255,.14)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x, railAt(x));
      g.lineTo(x, h * 0.62);
      g.stroke();
    }
    const tp = trainProgress(t);
    const cars = 4;
    const carW = Math.max(46, w * 0.055);
    const carH = carW * 0.34;
    for (let c = 0; c < cars; c += 1) {
      const x = (rtl ? 1 - tp : tp) * w - c * (carW + 4) * (rtl ? -1 : 1);
      const y = railAt(x) - carH - 2;
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(railTilt, w));
      const body = g.createLinearGradient(0, 0, 0, carH);
      body.addColorStop(0, wire ? '#bdf3ff' : '#eef4ff');
      body.addColorStop(1, wire ? '#2a7fb8' : '#7d8db5');
      g.fillStyle = body;
      g.beginPath();
      g.roundRect?.(-carW / 2, 0, carW, carH, carH * 0.45);
      if (!g.roundRect) g.rect(-carW / 2, 0, carW, carH);
      g.fill();
      g.fillStyle = wire ? 'rgba(0,40,80,.8)' : 'rgba(20,30,60,.85)';
      g.fillRect(-carW / 2 + 5, carH * 0.25, carW - 10, carH * 0.32);
      g.fillStyle = 'rgba(255,236,170,.9)';
      for (let k = 0; k < 4; k += 1) g.fillRect(-carW / 2 + 8 + k * ((carW - 16) / 4), carH * 0.3, (carW - 16) / 4 - 3, carH * 0.2);
      g.restore();
    }
    // Patrol drones / robots with blinking beacons.
    for (let d = 0; d < 4; d += 1) {
      const dx = (0.18 + d * 0.22 + 0.04 * Math.sin(t * 0.6 + d * 2)) * w;
      const dy = (0.16 + 0.06 * Math.sin(t * 0.9 + d)) * h + d * 10;
      g.save();
      g.translate(rtl ? w - dx : dx, dy);
      g.fillStyle = wire ? 'rgba(160,230,255,.85)' : 'rgba(230,235,255,.85)';
      g.beginPath();
      g.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(10,20,40,.9)';
      g.fillRect(-3, -2, 6, 2.5);
      g.strokeStyle = 'rgba(200,230,255,.5)';
      g.lineWidth = 1;
      const spin = Math.sin(t * 40 + d) * 7;
      g.beginPath();
      g.moveTo(-13 - spin * 0.2, -5);
      g.lineTo(-5, -5);
      g.moveTo(5, -5);
      g.lineTo(13 + spin * 0.2, -5);
      g.stroke();
      const blink = Math.sin(t * 5 + d * 1.7) > 0.6;
      g.fillStyle = blink ? 'rgba(255,60,80,1)' : 'rgba(255,60,80,.25)';
      g.beginPath();
      g.arc(0, 4, 1.8, 0, Math.PI * 2);
      g.fill();
      // scanning beam from the first two
      if (d < 2) {
        const beam = g.createLinearGradient(0, 4, 0, 60);
        beam.addColorStop(0, 'rgba(120,220,255,.25)');
        beam.addColorStop(1, 'rgba(120,220,255,0)');
        g.fillStyle = beam;
        g.beginPath();
        g.moveTo(-2, 4);
        g.lineTo(-18, 60);
        g.lineTo(18, 60);
        g.lineTo(2, 4);
        g.fill();
      }
      g.restore();
    }
  });

  return (
    <div className={`cl cl-${variant}`} aria-hidden="true">
      <canvas ref={canvasRef} className="cl-canvas" aria-hidden="true" />
      <div className="cl-tower">
        <span className="cl-tower-windows" />
        <div className="cl-sign" dir="ltr">
          {'M. SAFARPOUR'.split('').map((ch, i) => (
            <span key={i} className={ch === ' ' ? 'cl-gap' : ch === '.' ? 'cl-dot' : ''} style={{ ['--i' as string]: i }}>{ch === ' ' ? '' : ch}</span>
          ))}
        </div>
        <span className="cl-tower-beacon" />
      </div>
    </div>
  );
}

export default CityLife;
