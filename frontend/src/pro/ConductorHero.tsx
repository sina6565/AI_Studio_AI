import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { prefersReducedMotion, useInView } from '../motion/motion';
import { PRO_ART } from './sections';
import './pro.css';

/**
 * "One conductor. Every instrument." — the orchestra-conductor key art (made for SINA) with a
 * slow camera push, pointer parallax, sweeping stage lights and drifting gold notes. Transform
 * and opacity only; still under reduced motion.
 */
const ConductorHero: React.FC = () => {
  const { t } = useTranslation();
  const [ref, inView] = useInView<HTMLElement>();
  const art = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = ((e.clientY - r.top) / r.height) * 2 - 1;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        art.current?.style.setProperty('--px', `${(-x * 14).toFixed(1)}px`);
        art.current?.style.setProperty('--py', `${(-y * 10).toFixed(1)}px`);
      });
    };
    el.addEventListener('pointermove', onMove);
    return () => { el.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, [ref]);

  return (
    <section ref={ref} className={`pro-conductor ${inView ? 'is-in' : ''}`} aria-labelledby="pro-conductor-title">
      <div className="pro-conductor-art" ref={art} aria-hidden="true">
        <picture>
          <source media="(max-width: 720px)" srcSet={PRO_ART.conductorSmall} />
          <img src={PRO_ART.conductor} alt="" loading="lazy" decoding="async" width={1376} height={768} />
        </picture>
        <span className="pro-beam pro-beam-a" />
        <span className="pro-beam pro-beam-b" />
        <span className="pro-notes">{['♪', '♫', '♩', '♬', '♪', '♫'].map((n, i) => <i key={i} style={{ '--i': i } as React.CSSProperties}>{n}</i>)}</span>
        <span className="pro-conductor-grade" />
      </div>
      <div className="pro-conductor-copy m-stagger is-in">
        <p className="pro-eyebrow" style={{ '--i': 0 } as React.CSSProperties}>SINA AI STUDIO</p>
        <h2 id="pro-conductor-title" style={{ '--i': 1 } as React.CSSProperties}>{t('pro.home.conductorTitle')}</h2>
        <p style={{ '--i': 2 } as React.CSSProperties}>{t('pro.home.conductorBody')}</p>
      </div>
    </section>
  );
};

export default ConductorHero;
