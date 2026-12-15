import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import LanguageToggle from '../components/LanguageToggle';
import './LaunchPage.css';

type Copy = {
  nav: { product: string; capabilities: string; roadmap: string; enter: string };
  eyebrow: string; title: string; subtitle: string; primary: string; secondary: string;
  proof: string; currentTitle: string; currentIntro: string; available: string;
  conditional: string; roadmapTitle: string; roadmapIntro: string; research: string;
  principlesTitle: string; principles: string[]; ctaTitle: string; ctaText: string;
  footer: string; items: { title: string; body: string; status: string; kind: 'ready' | 'conditional' | 'roadmap' }[];
  future: { title: string; body: string }[];
};

const LaunchPage: React.FC = () => {
  const { t: tr, i18n } = useTranslation();
  const navigate = useNavigate();
  const isPersian = i18n.language.startsWith('fa');
  // Page copy lives in the i18n dictionaries under `launchPage`.
  const t = tr('launchPage', { returnObjects: true }) as unknown as Copy;

  const openStudio = () => {
    const destination = '/dashboard';
    navigate(apiClient.getToken() ? destination : `/login?redirect=${encodeURIComponent(destination)}`);
  };

  return (
    <main className={`sina-launch ${isPersian ? 'is-fa' : 'is-en'}`} dir={isPersian ? 'rtl' : 'ltr'}>
      <div className="launch-ambient" aria-hidden="true"><span /><span /><span /></div>
      <header className="launch-nav">
        <Link className="launch-brand" to="/" aria-label={tr('a11y.home')}>
          <span className="launch-mark">S</span>
          <span>SINA <b>AI STUDIO</b><small>{tr('launchArt.tagline')}</small></span>
        </Link>
        <nav aria-label={tr('a11y.mainNav')}>
          <a href="#product">{t.nav.product}</a>
          <a href="#capabilities">{t.nav.capabilities}</a>
          <a href="#roadmap">{t.nav.roadmap}</a>
        </nav>
        <div className="launch-nav-actions">
          <LanguageToggle className="launch-lang-toggle" />
          <button className="launch-nav-cta" type="button" onClick={openStudio}>{t.nav.enter}</button>
        </div>
      </header>

      <section className="launch-hero" id="product">
        <div className="launch-hero-copy">
          <div className="launch-eyebrow"><i />{t.eyebrow}</div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
          <div className="launch-hero-actions">
            <button type="button" className="launch-primary" onClick={openStudio}>{t.primary}<span>↗</span></button>
            <a className="launch-secondary" href="#capabilities">{t.secondary}<span>↓</span></a>
          </div>
          <div className="launch-proof"><span>✦</span>{t.proof}</div>
        </div>
        <div className="launch-visual" aria-label={tr('launchArt.visualAlt')}>
          <div className="launch-orbit orbit-one" /><div className="launch-orbit orbit-two" />
          <div className="launch-core"><span>SINA</span><b>AI STUDIO</b><i>✦</i></div>
          <div className="launch-node node-one">{tr('launchArt.image')}</div><div className="launch-node node-two">{tr('launchArt.web')}</div>
          <div className="launch-node node-three">3D</div><div className="launch-node node-four">{tr('launchArt.audio')}</div>
          <div className="launch-glass-card"><small>{tr('launchArt.workspace')}</small><strong>{tr('launchArt.oneIdea')}<br />{tr('launchArt.manyWorlds')}</strong><span><i /> {tr('launchArt.orchestrated')}</span></div>
        </div>
      </section>

      <section className="launch-section launch-capabilities" id="capabilities">
        <div className="launch-section-head">
          <span className="launch-section-kicker">{tr('launchArt.kicker1')}</span>
          <h2>{t.currentTitle}</h2><p>{t.currentIntro}</p>
        </div>
        <div className="launch-cap-grid">
          {t.items.map((item, index) => (
            <article className={`launch-cap-card ${item.kind}`} key={item.title}>
              <div className="launch-cap-top"><span>0{index + 1}</span><em>{item.kind === 'ready' ? t.available : t.conditional}</em></div>
              <h3>{item.title}</h3><p>{item.body}</p>
              <div className="launch-cap-status"><i />{item.status}</div>
            </article>
          ))}
        </div>
      </section>

      <section className="launch-principles">
        <div><span className="launch-section-kicker">{tr('launchArt.kicker2')}</span><h2>{t.principlesTitle}</h2></div>
        <ul>{t.principles.map((principle) => <li key={principle}><span>✓</span>{principle}</li>)}</ul>
      </section>

      <section className="launch-section launch-roadmap" id="roadmap">
        <div className="launch-section-head">
          <span className="launch-section-kicker">{tr('launchArt.kicker3')}</span>
          <h2>{t.roadmapTitle}</h2><p>{t.roadmapIntro}</p>
        </div>
        <div className="launch-roadmap-grid">
          {t.future.map((item, index) => (
            <article className="launch-roadmap-card" key={item.title}>
              <span>R&D · 0{index + 1}</span><h3>{item.title}</h3><p>{item.body}</p>
              <em>{t.research}</em>
            </article>
          ))}
        </div>
      </section>

      <section className="launch-final">
        <div className="launch-final-ring" aria-hidden="true" />
        <span className="launch-section-kicker">SINA AI STUDIO</span>
        <h2>{t.ctaTitle}</h2><p>{t.ctaText}</p>
        <button type="button" className="launch-primary" onClick={openStudio}>{t.nav.enter}<span>↗</span></button>
      </section>
      <footer className="launch-footer"><span>SINA <b>AI STUDIO</b></span><span>{t.footer} · © {new Date().getFullYear()}</span><a href="#product">{tr('launchArt.backToTop')}</a></footer>
    </main>
  );
};

export default LaunchPage;
