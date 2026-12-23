import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SiteLayout from './SiteLayout';
import { TOPIC_ROUTES } from '../../components/legal/legalDocs';
import { shotSrc } from './SiteVisuals';

const WORLDS = ['game', 'web', 'video', 'audio', 'character', 'three'] as const;
/** A real frame from each world's stage (3D uses its world art until a TripoSR turntable is captured). */
const WORLD_SHOT: Record<(typeof WORLDS)[number], string> = {
  game: shotSrc('game'), web: shotSrc('web'), video: shotSrc('video'), audio: shotSrc('audio'), character: shotSrc('character'),
  three: '/brand/universe/world-threeD.webp',
};
const HOW = ['agent', 'free', 'bilingual'] as const;
const ROADMAP = ['now', 'next', 'beta', 'later'] as const;

/** About us + "Our introduction & future roadmap" (facts only: no invented numbers or dates). */
export function AboutPage() {
  const { t } = useTranslation();
  const a = (k: string) => t(`sitePages.about.${k}`);
  return (
    <SiteLayout eyebrow={a('eyebrow')} title={a('title')} lead={a('lead')} testId="site-about">
      <section className="sp-section" aria-labelledby="about-worlds">
        <h2 id="about-worlds" className="sp-h2" data-gl-reveal>{a('worldsTitle')}</h2>
        <div className="sp-worlds">
          {WORLDS.map((w, i) => (
            <article key={w} className={`sp-world sp-glass is-${w}`} data-gl-reveal style={{ '--i': i } as React.CSSProperties}>
              <span className="sp-world-shot" aria-hidden="true">
                <img src={WORLD_SHOT[w]} alt="" width={480} height={300} loading="lazy" decoding="async" draggable={false} />
              </span>
              <h3 dir="auto">{a(`worlds.${w}.title`)}</h3>
              <p>{a(`worlds.${w}.body`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="sp-section" aria-labelledby="about-how">
        <h2 id="about-how" className="sp-h2" data-gl-reveal>{a('howTitle')}</h2>
        <div className="sp-how">
          {HOW.map((h, i) => (
            <article key={h} className="sp-how-card sp-glass" data-gl-reveal style={{ '--i': i } as React.CSSProperties}>
              <span className="sp-how-n" aria-hidden="true">{`0${i + 1}`}</span>
              <h3>{a(`how.${h}.title`)}</h3>
              <p>{a(`how.${h}.body`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="sp-section" id="roadmap" aria-labelledby="about-roadmap" data-testid="roadmap">
        <h2 id="about-roadmap" className="sp-h2" data-gl-reveal>{a('roadmapTitle')}</h2>
        <p className="sp-section-lead" data-gl-reveal>{a('roadmapLead')}</p>
        <ol className="sp-timeline">
          {ROADMAP.map((r, i) => (
            <li key={r} className={`sp-step ${i === 0 ? 'is-now' : ''}`} data-gl-reveal style={{ '--i': i } as React.CSSProperties}>
              <span className="sp-step-dot" aria-hidden="true" />
              <div className="sp-step-card sp-glass">
                <span className="sp-step-tag">{a(`roadmap.${r}.tag`)}</span>
                <h3>{a(`roadmap.${r}.title`)}</h3>
                <p>{a(`roadmap.${r}.body`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="sp-section sp-founder sp-glass" data-gl-reveal aria-labelledby="about-founder">
        <h2 id="about-founder" className="sp-h2">{a('founderTitle')}</h2>
        <p>{a('founderBody')}</p>
      </section>

      <section className="sp-section sp-cta sp-glass" data-gl-reveal aria-labelledby="about-cta">
        <h2 id="about-cta" className="sp-h2">{a('ctaTitle')}</h2>
        <p>{a('ctaBody')}</p>
        <div className="sp-cta-row">
          <Link className="sp-btn-gold" to={TOPIC_ROUTES.investment}>{a('ctaInvest')}</Link>
          <Link className="sp-btn-glass" to={TOPIC_ROUTES.partners}>{a('ctaPartners')}</Link>
          <Link className="sp-btn-glass" to={TOPIC_ROUTES.developers}>{a('ctaDevelopers')}</Link>
        </div>
      </section>
    </SiteLayout>
  );
}

export default AboutPage;
