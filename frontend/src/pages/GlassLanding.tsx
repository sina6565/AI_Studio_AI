import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import apiClient from '../services/api';
import { openAuthModal } from '../components/auth/authModal';
import { type WorldDef } from '../components/cinematic/worlds';
import { SoundToggle } from '../components/cinematic/LandingParts';
import { FilmModal } from '../components/film/DemoFilm';
import LaunchDock from '../components/glass/LaunchDock';
import IntroFilm from '../components/cinematic/fx/IntroFilm';
import { useAmbience } from '../components/cinematic/fx/SoundControls';
import SiteFooter from '../components/cinematic/SiteFooter';
import PricingTeaser from '../components/plus/PricingTeaser';
import BrandMark from '../brand/BrandMark';
import Icon from '../components/brand/Icons';
import GlassOrbit from '../components/glass/GlassOrbit';
import GlassAuthPanel from '../components/glass/GlassAuthPanel';
import WorldStage from '../components/stage/WorldStage';
import HowItWorks from '../components/glass/HowItWorks';
import LiveDemo from '../components/glass/LiveDemo';
import Pricing from '../components/glass/Pricing';
import Showcase from '../components/glass/Showcase';
import { glassTier, useMedia, useReveal } from '../components/glass/hooks';
import LaunchHero from '../launch/LaunchHero';
import { CAMPAIGN_MODE } from '../launch/campaign';
import '../components/glass/glass.css';
import './CinematicLanding.css';
import './GlassLanding.css';

const INTRO_KEY = 'sina-cine-intro';
const SECTIONS = ['worlds', 'how', 'demo', 'pricing', 'showcase'] as const;

/**
 * Homepage v3 — "Glass Universe" (docs/design/LANDING_V3.md).
 * Title film → glass navigation → hero (emblem + six orbiting worlds behind a
 * frosted sign-in panel) → worlds → how it works with SINA → live demos →
 * Plus & Earn → showcase → founder access → footer. The scroll flight through
 * the universe lives on at /journey.
 */
const GlassLanding: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isFa = i18n.language.startsWith('fa');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const narrow = useMedia('(max-width: 1099px)');
  const fine = useMedia('(hover: hover) and (pointer: fine)');
  const portrait = useMedia('(max-aspect-ratio: 4/5)');
  const tier = useMemo(() => glassTier(), []);
  const motion = !reduced && tier === 'high';

  const [intro, setIntro] = useState(() => {
    try {
      return !reduced && sessionStorage.getItem(INTRO_KEY) !== 'seen';
    } catch {
      return false;
    }
  });
  const [promo, setPromo] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [section, setSection] = useState<string>('top');
  useAmbience(intro ? null : 'space');

  const rootRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  useReveal(rootRef);

  const endIntro = useCallback(() => {
    try {
      sessionStorage.setItem(INTRO_KEY, 'seen');
    } catch {
      /* private mode */
    }
    setIntro(false);
  }, []);

  useEffect(() => {
    if (reduced && intro) setIntro(false);
  }, [reduced, intro]);

  /* Scroll: nav state + hero parallax progress (one variable, compositor-only transforms). */
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolled(y > 24);
      const h = heroRef.current;
      if (h) h.style.setProperty('--p', Math.min(1, y / Math.max(1, h.offsetHeight)).toFixed(4));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', on, { passive: true });
    return () => {
      window.removeEventListener('scroll', on);
      cancelAnimationFrame(raf);
    };
  }, []);

  /* Pointer parallax on the hero layers (desktop, motion allowed). */
  useEffect(() => {
    const h = heroRef.current;
    if (!h || !fine || !motion) return undefined;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    const loop = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      h.style.setProperty('--px', cx.toFixed(4));
      h.style.setProperty('--py', cy.toFixed(4));
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.001 ? requestAnimationFrame(loop) : 0;
    };
    const move = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = (e.clientY / window.innerHeight) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      cancelAnimationFrame(raf);
    };
  }, [fine, motion]);

  /* Active section → nav highlight. */
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setSection(e.target.id);
    }, { rootMargin: '-40% 0px -55% 0px' });
    ['top', ...SECTIONS].forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  const scrollToId = (id: string) => {
    setMenu(false);
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  // Every world opens for everyone: guests and campaign visitors explore it (actions stay locked).
  const enterWorld = (w: WorldDef) => navigate(w.route);
  // From the hero orbit: the world page plays the matching entry (components/world/WorldEntry).
  const flyIntoWorld = (w: WorldDef) => navigate(w.route, { state: { orbitEnter: w.key } });

  const startCreating = () => {
    if (CAMPAIGN_MODE) {
      document.getElementById('early-access')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      window.setTimeout(() => (document.querySelector('#early-access input[type="email"]') as HTMLInputElement | null)?.focus({ preventScroll: true }), reduced ? 0 : 500);
      return undefined;
    }
    if (apiClient.getToken()) return navigate('/dashboard');
    if (narrow) return setSheet(true);
    openAuthModal({ mode: 'signup', redirect: '/dashboard' });
    return undefined;
  };

  const sectionHead = (k: (typeof SECTIONS)[number]) => (
    <header className="gl-head" data-gl-reveal>
      <span className="gl-eyebrow">{t(`glass.${k}.kicker`)}</span>
      <h2>{t(`glass.${k}.title`)}</h2>
      <p>{t(`glass.${k}.sub`)}</p>
    </header>
  );

  return (
    <main ref={rootRef} className={`gl ${isFa ? 'is-fa' : 'is-en'} ${motion ? 'is-motion' : 'is-still'} tier-${tier}`}>
      {intro && <IntroFilm onDone={endIntro} portrait={portrait} />}

      <div className="gl-sky" aria-hidden="true">
        <span className="gl-sky-art" />
        <span className="gl-aurora gl-aurora-a" />
        <span className="gl-aurora gl-aurora-b" />
        <span className="gl-aurora gl-aurora-c" />
        <span className="gl-grain" />
      </div>

      <header className={`gl-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="gl-nav-bar glass">
          <button type="button" className="gl-brand" onClick={() => scrollToId('top')} aria-label="SINA AI STUDIO">
            <BrandMark size={38} eager />
            <span className="gl-brand-name" dir="ltr">SINA<small>AI STUDIO</small></span>
          </button>
          <nav className="gl-links" aria-label={t('a11y.mainNav')}>
            {SECTIONS.map((k) => (
              <button key={k} type="button" className={section === k ? 'is-on' : ''} aria-current={section === k ? 'true' : undefined} onClick={() => scrollToId(k)}>
                {t(`glass.nav.${k}`)}
              </button>
            ))}
          </nav>
          <div className="gl-nav-actions">
            <Link className="gl-nav-pricing" to="/plus" data-testid="nav-pricing">{t('sitePages.nav.pricing')}</Link>
            <SoundToggle />
            <LanguageToggle className="gl-lang" compact={narrow} />
            <button type="button" className="gl-burger" onClick={() => setMenu((m) => !m)} aria-label={t('cine.nav.menu')} aria-expanded={menu}>
              <span /><span /><span />
            </button>
          </div>
        </div>
        <div className={`gl-menu glass ${menu ? 'is-open' : ''}`}>
          {SECTIONS.map((k) => (
            <button key={k} type="button" onClick={() => scrollToId(k)}>{t(`glass.nav.${k}`)}</button>
          ))}
          <Link to="/plus" onClick={() => setMenu(false)}>{t('sitePages.nav.pricing')}</Link>
          <Link to="/journey" onClick={() => setMenu(false)}>{t('glass.hero.journey')}</Link>
        </div>
      </header>

      <section className="gl-hero" id="top" ref={heroRef}>
        <div className="gl-hero-grid">
          {/* As on the app: the SINA core with the six worlds orbiting it is the hero. Tap a planet to fly into its world. */}
          <div className="gl-hero-art">
            <GlassOrbit animate={motion} reduced={reduced} rtl={isFa} onWorld={flyIntoWorld} />
          </div>
          <div className="gl-hero-copy">
            <span className="gl-chip glass">
              <span className="gl-chip-dot" aria-hidden="true" />
              {t('glass.hero.eyebrow')}
            </span>
            <h1 className="gl-display">
              <span>{t('glass.hero.line1')}</span>
              <span>{t('glass.hero.line2')} <em>{t('glass.hero.accent')}</em></span>
            </h1>
            <p className="gl-lede">{t('cine.hero.sub')}</p>
            <div className="gl-cta">
              <button type="button" className="gl-btn-gold gl-btn-lg" onClick={startCreating}>
                <span>{t('glass.hero.start')}</span>
                <Icon name="chevron" size={17} className="gl-flip" />
              </button>
              <button type="button" className="gl-btn-glass gl-btn-lg" onClick={() => setPromo(true)} data-testid="hero-film">
                <span className="gl-play" aria-hidden="true"><Icon name="play" size={12} /></span>
                <span>{t('glass.hero.film')}</span>
              </button>
            </div>
            <p className="gl-orbit-hint">{t('glass.hero.tapPlanet')}</p>
          </div>
          {CAMPAIGN_MODE ? (
            <div className="gl-hero-auth">
              <LaunchDock onFilm={() => setPromo(true)} />
            </div>
          ) : !narrow && <GlassAuthPanel className="gl-hero-auth" />}
          <div className="gl-hero-foot">
            <Link className="gl-journey" to="/journey">
              <span>{t('glass.hero.journey')}</span>
              <Icon name="chevron" size={14} className="gl-flip" />
            </Link>
            <ul className="gl-trust">
              {(['fast', 'free', 'cloud'] as const).map((c) => (
                <li key={c}>
                  <Icon name={c === 'fast' ? 'bolt' : c === 'free' ? 'shield' : 'cloud'} size={16} />
                  {t(`cine.hero.chips.${c}`)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Launch campaign: "Create without limits — 14 days to launch". */}
      <LaunchHero source="hero" id="launch" showForm={false} onFilm={() => setPromo(true)} />

      <section className="gl-section" id="worlds">
        {sectionHead('worlds')}
        <WorldStage motion={motion} onEnter={enterWorld} />
      </section>

      <section className="gl-section" id="how">
        {sectionHead('how')}
        <HowItWorks motion={motion} />
      </section>

      <section className="gl-section" id="demo">
        {sectionHead('demo')}
        <LiveDemo motion={!reduced} />
      </section>

      <section className="gl-section" id="pricing">
        {sectionHead('pricing')}
        <Pricing />
        <PricingTeaser />
      </section>

      <section className="gl-section" id="showcase">
        {sectionHead('showcase')}
        <Showcase />
      </section>

      <section className="gl-section gl-final" id="founder">
        <div className="gl-final-card glass glass-rim" data-gl-reveal>
          <span className="glass-sheen" aria-hidden="true" />
          <span className="gl-eyebrow">{t('cine.founder.kicker')}</span>
          <h2>{t('cine.founder.title')}</h2>
          <p>{t('cine.founder.sub')}</p>
          <div className="gl-cta gl-cta-center">
            <Link className="gl-btn-gold gl-btn-lg" to="/preorder"><span>{t('cine.founder.cta')}</span></Link>
            <button type="button" className="gl-btn-glass gl-btn-lg" onClick={startCreating}><span>{t('cine.founder.enter')}</span></button>
          </div>
        </div>
      </section>

      <div className="gl-footer">
        <SiteFooter id="about" showCommunity />
      </div>

      {sheet && (
        <div className="gl-sheet" role="dialog" aria-modal="true" aria-label={t('cine.panel.login')} onClick={() => setSheet(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <GlassAuthPanel onClose={() => setSheet(false)} />
          </div>
        </div>
      )}
      <FilmModal open={promo} onClose={() => setPromo(false)} />
    </main>
  );
};

export default GlassLanding;
