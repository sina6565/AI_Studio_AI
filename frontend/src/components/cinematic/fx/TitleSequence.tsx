import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS } from '../worlds';
import { BrandMark } from '../../../brand/BrandMark';
import { drawWarp, makeStars } from './fxState';
import { sfx } from './sfx';

/**
 * Game-style title sequence that opens the cinematic landing (once per
 * session, never for reduced motion):
 *
 *   letterbox + hyperspace → "SINA AI STUDIO presents" → logo strike with a
 *   light sweep → tagline → the six worlds load in → PRESS ANY KEY.
 *
 * Any key, click or tap (or the Skip button) enters; it also enters on its
 * own after a few seconds so it never holds the page.
 */
export const TITLE_BEATS = { presents: 0.5, logo: 2.5, tagline: 3.9, worlds: 4.7, prompt: 6.3, auto: 9.5 } as const;

export function TitleSequence({ onDone, quick = false }: { onDone: () => void; quick?: boolean }) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [ready, setReady] = useState(false);
  const doneRef = useRef(false);
  const startRef = useRef(0);
  const [touch] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    sfx.cue('intro-hit');
    setLeaving(true);
    window.setTimeout(onDone, 900);
  }, [onDone]);

  // The studio guide waits until the title sequence is over.
  useEffect(() => {
    document.body.classList.add('is-title-seq');
    return () => document.body.classList.remove('is-title-seq');
  }, []);

  useEffect(() => {
    const scale = quick ? 0.25 : 1;
    const promptId = window.setTimeout(() => setReady(true), TITLE_BEATS.prompt * 1000 * scale);
    const autoId = window.setTimeout(finish, TITLE_BEATS.auto * 1000 * scale);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key === 'Shift') return;
      finish();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(promptId);
      window.clearTimeout(autoId);
      window.removeEventListener('keydown', onKey);
    };
  }, [finish, quick]);

  /* Hyperspace starfield behind the titles: accelerates, then settles as the logo lands. */
  useEffect(() => {
    const canvas = canvasRef.current;
    // jsdom (unit tests) has no 2D canvas.
    if (/jsdom/i.test(navigator.userAgent)) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas?.getContext('2d') ?? null;
    } catch {
      ctx = null;
    }
    if (!canvas || !ctx) return;
    const g = ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    const stars = makeStars(lowEnd ? 120 : 320);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    startRef.current = performance.now();
    let last = startRef.current;
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const el = (now - startRef.current) / 1000;
      // speed curve: ramp to full warp, brake hard on the logo strike, then drift
      const speed = doneRef.current ? 1 : el < 2.3 ? Math.pow(el / 2.3, 2) : Math.max(0.06, 1 - (el - 2.3) * 1.6);
      g.fillStyle = 'rgba(2, 3, 10, 0.34)';
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      drawWarp(g, stars, w, h, w / 2, h / 2, speed, dt, '210, 225, 255', 1);
      g.globalCompositeOperation = 'source-over';
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      className={`ts ${leaving ? 'is-leaving' : ''} ${quick ? 'is-quick' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('cine.title.label')}
      onClick={finish}
    >
      <canvas ref={canvasRef} className="ts-canvas" aria-hidden="true" />
      <span className="ts-bar ts-bar-top" aria-hidden="true" />
      <span className="ts-bar ts-bar-bottom" aria-hidden="true" />
      <div className="ts-stage">
        <p className="ts-presents" dir="ltr">
          <span>SINA AI STUDIO</span>
          <small>{t('cine.title.presents')}</small>
        </p>
        <div className="ts-logo" aria-hidden="true">
          <span className="ts-flare" />
          <BrandMark variant="lockup" size={260} eager className="ts-lockup" />
          <span className="ts-sweep" />
        </div>
        <p className="ts-tagline">{t('cine.intro.tagline')}</p>
        <ul className="ts-worlds" aria-label={t('cine.title.loading')}>
          {WORLDS.map((w, i) => (
            <li key={w.key} style={{ ['--wc' as string]: w.color, ['--i' as string]: i } as React.CSSProperties}>
              <img src={w.planetSmall} alt="" draggable={false} decoding="async" />
              <span>{t(`cine.planets.${w.key}`)}</span>
            </li>
          ))}
        </ul>
        <div className="ts-loader" aria-hidden="true"><i /></div>
        <button type="button" className={`ts-prompt ${ready ? 'is-ready' : ''}`} onClick={(e) => { e.stopPropagation(); finish(); }}>
          <span className="ts-prompt-key" aria-hidden="true" />
          {t(touch ? 'cine.title.tap' : 'cine.title.press')}
        </button>
      </div>
      <button type="button" className="ts-skip" onClick={(e) => { e.stopPropagation(); finish(); }}>
        {t('cine.intro.skip')}
      </button>
    </div>
  );
}

export default TitleSequence;
