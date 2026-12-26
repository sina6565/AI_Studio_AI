import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { prefersReducedMotion } from '../motion/motion';
import { PRO_ART } from './sections';
import { spawnSparks, type Spark } from './videoFx';
import './pro.css';

/**
 * The VIDEO world's moving key visual: "Iron Warden", an original SINA character (armoured
 * future police android, made for this project — not based on any film franchise), on a
 * cinematic film strip. Layers, back to front:
 *   night city plate (slow pan + parallax) → film strip with SINA's own keyframes (endless scroll,
 *   tilted) → the Warden (breathing float + slow camera push) → muzzle flash and spark particles
 *   (canvas) → anamorphic light sweeps, letterbox, REC readout.
 * The canvas loop runs only while the hero is on screen and the tab is visible; reduced motion
 * shows the composed still frame.
 */
const FLASH_EVERY_MS = 3400;

const VideoHero: React.FC<{ variant?: 'banner' | 'world'; children?: React.ReactNode }> = ({ variant = 'banner', children }) => {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flash = useRef<HTMLSpanElement>(null);
  const warden = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    const cv = canvas.current;
    if (!el || !cv || prefersReducedMotion()) return undefined;
    const ctx = cv.getContext?.('2d');
    if (!ctx) return undefined;
    let sparks: Spark[] = [];
    let raf = 0;
    let visible = false;
    let lastFlash = performance.now() - FLASH_EVERY_MS + 1200;
    let ambient = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const size = () => {
      const r = el.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
    };
    size();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null;
    ro?.observe(el);

    const muzzle = () => {
      const w = warden.current?.querySelector('img')?.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (!w) return { x: r.width * 0.7, y: r.height * 0.2 };
      const mx = document.documentElement.dir === 'rtl' ? 100 - PRO_ART.muzzle.x : PRO_ART.muzzle.x;
      return { x: w.left - r.left + (w.width * mx) / 100, y: w.top - r.top + (w.height * PRO_ART.muzzle.y) / 100 };
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      if (now - lastFlash > FLASH_EVERY_MS) {
        lastFlash = now;
        const m = muzzle();
        sparks = sparks.concat(spawnSparks(34, m.x * dpr, m.y * dpr));
        const f = flash.current;
        if (f) { f.classList.remove('is-on'); void f.offsetWidth; f.classList.add('is-on'); }
      }
      // A few embers always drift up through the frame.
      ambient += 1;
      if (ambient % 6 === 0) {
        const s = spawnSparks(1, Math.random() * cv.width, cv.height + 4)[0];
        s.vx *= 0.25; s.vy = -0.6 - Math.random() * 1.2; s.max = 120 + Math.random() * 80; s.hot = false;
        sparks.push(s);
      }
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = 'lighter';
      sparks = sparks.filter((s) => s.life < s.max);
      for (const s of sparks) {
        s.life += 1;
        s.x += s.vx * dpr; s.y += s.vy * dpr;
        s.vy += s.hot ? 0.12 : -0.004; s.vx *= 0.985;
        const k = 1 - s.life / s.max;
        ctx.strokeStyle = s.hot ? `rgba(255, ${170 + Math.round(70 * k)}, 90, ${k.toFixed(3)})` : `rgba(255, 190, 110, ${(k * 0.55).toFixed(3)})`;
        ctx.lineWidth = (s.hot ? 1.8 : 1.2) * dpr;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * dpr * (s.hot ? 2.6 : 1.2), s.y - s.vy * dpr * (s.hot ? 2.6 : 1.2));
        ctx.stroke();
      }
    };
    raf = requestAnimationFrame(frame);

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting) && document.visibilityState === 'visible'; el.classList.toggle('is-live', visible); }, { threshold: 0.05 })
      : null;
    if (io) io.observe(el); else { visible = true; el.classList.add('is-live'); }
    const onVis = () => { if (document.visibilityState !== 'visible') visible = false; };
    document.addEventListener('visibilitychange', onVis);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
      el.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
    };
    el.addEventListener('pointermove', onMove);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      el.removeEventListener('pointermove', onMove);
    };
  }, []);

  const frames = [...PRO_ART.filmFrames, ...PRO_ART.filmFrames];
  return (
    <div ref={root} className={`pro-vh pro-vh-${variant}`} role="img" aria-label={t('pro.videoHero.label')} data-testid="video-hero">
      <div className="pro-vh-city"><img src={PRO_ART.videoCity} alt="" loading="lazy" decoding="async" /></div>
      <span className="pro-vh-fire" aria-hidden="true" />
      <div className="pro-vh-strip" aria-hidden="true">
        <div className="pro-vh-strip-track">
          {frames.map((src, i) => (
            <span key={i} className="pro-vh-frame"><img src={src} alt="" loading="lazy" decoding="async" /><b dir="ltr">{String((i % PRO_ART.filmFrames.length) + 1).padStart(2, '0')}</b></span>
          ))}
        </div>
      </div>
      <div className="pro-vh-warden" ref={warden} aria-hidden="true">
        <img src={PRO_ART.ironWarden} alt="" loading="lazy" decoding="async" />
        <span ref={flash} className="pro-vh-flash" style={{ left: `${PRO_ART.muzzle.x}%`, top: `${PRO_ART.muzzle.y}%` }} />
      </div>
      <canvas ref={canvas} className="pro-vh-sparks" aria-hidden="true" />
      <span className="pro-vh-sweep" aria-hidden="true" />
      <span className="pro-vh-grade" aria-hidden="true" />
      <span className="pro-vh-rec" aria-hidden="true" dir="ltr"><i />{t('pro.videoHero.rec')} 00:00:08</span>
      {children && <div className="pro-vh-copy">{children}</div>}
    </div>
  );
};

export default VideoHero;
