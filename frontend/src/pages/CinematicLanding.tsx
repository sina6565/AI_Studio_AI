import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './CinematicLanding.css';
import apiClient from '../services/api';
import { WORLDS, type WorldDef } from '../components/cinematic/worlds';
import {
  JOURNEY_TOTAL, STAGE_TARGETS, coreFlash, damp, heroOpacity, journey, journeyStage,
  worldContentOpacity, worldLocal, worldStart,
} from '../components/cinematic/journey';
import WorldScene from '../components/cinematic/WorldScene';
import {
  Community, IntroReveal, JourneyBar, LoginPanel, PromoModal, SoundToggle,
} from '../components/cinematic/LandingParts';
import { focusStore } from '../components/cinematic/focus';
import SinaReelMark from '../components/brand/SinaReelMark';
import Icon from '../components/brand/Icons';

const CosmosScene = React.lazy(() => import('@/components/cinematic/scene/CosmosScene'));

const INTRO_KEY = 'sina-cine-intro';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * If the WebGL scene throws at runtime (context creation refused, driver
 * blocklisted, shader compile failure), keep the page usable on the poster.
 */
class SceneBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(err: unknown): void {
    console.warn('[cinematic] WebGL scene failed, showing poster instead', err);
  }
  render(): React.ReactNode {
    return this.state.failed ? <div className="cine-poster" /> : this.props.children;
  }
}

function useMedia(query: string): boolean {
  const get = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false);
  const [m, setM] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [query]);
  return m;
}

const CinematicLanding: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isFa = i18n.language.startsWith('fa');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const narrow = useMedia('(max-width: 899px)');
  const wide = useMedia('(min-width: 1100px)');
  const webgl = useMemo(() => !reduced && typeof document !== 'undefined' && hasWebGL(), [reduced]);
  const mode: 'cinematic' | 'static' = !reduced && webgl ? 'cinematic' : 'static';

  const [intro, setIntro] = useState(() => {
    try {
      return !reduced && sessionStorage.getItem(INTRO_KEY) !== 'seen';
    } catch {
      return false;
    }
  });
  const [stage, setStage] = useState(0);
  const [promo, setPromo] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const focus = useSyncExternalStore(focusStore.subscribe, focusStore.get, focusStore.get);
  const planetLabels = useMemo(() => WORLDS.map((w) => t(`cine.planets.${w.key}`)), [t]);
  const trackRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const worldRefs = useRef<(HTMLElement | null)[]>([]);

  const endIntro = useCallback(() => {
    journey.formStart = performance.now() / 1000;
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

  /* Planet focus: Escape flies back out; leaving the page forgets the pick. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') focusStore.clear();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      focusStore.reset();
      document.body.style.cursor = '';
    };
  }, []);

  /* Core formation clock: starts now, or when the intro hands over. */
  useEffect(() => {
    if (!intro && journey.formStart < 0) journey.formStart = performance.now() / 1000;
  }, [intro]);
  useEffect(
    () => () => {
      journey.formStart = -1;
    },
    [],
  );

  /* Warm the Game World diorama chunk while the visitor is still in the hero. */
  useEffect(() => {
    if (mode !== 'cinematic' || narrow) return;
    const id = window.setTimeout(() => {
      void import('../components/cinematic/game/GameDiorama');
    }, 6000);
    return () => window.clearTimeout(id);
  }, [mode, narrow]);

  /* Framing: push the planet system away from the sign-in panel on wide screens. */
  useEffect(() => {
    journey.frameShift = wide ? (isFa ? -2.7 : 2.7) : 0;
  }, [wide, isFa]);

  /* Pointer parallax (desktop only). */
  useEffect(() => {
    if (narrow || mode !== 'cinematic') return;
    const onMove = (e: PointerEvent) => {
      journey.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      journey.pointerY = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [narrow, mode]);

  /* The journey loop: scroll → damped u → camera (scene) + CSS variables (overlays). */
  useLayoutEffect(() => {
    if (mode !== 'cinematic') {
      journey.target = 0;
      journey.smooth = 0;
      return;
    }
    let raf = 0;
    let last = performance.now();
    let lastStage = -1;
    const visible: boolean[] = WORLDS.map(() => false);
    const readTarget = () => {
      const el = trackRef.current;
      if (!el) return 0;
      const vh = window.innerHeight || 1;
      const top = el.getBoundingClientRect().top;
      const u = -top / vh;
      journey.active = top < vh && el.getBoundingClientRect().bottom > 0;
      return Math.max(0, Math.min(JOURNEY_TOTAL, u));
    };
    journey.target = readTarget();
    journey.smooth = journey.target;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      journey.target = readTarget();
      if (journey.target > 0.25 && focusStore.get().selected >= 0) focusStore.clear();
      journey.smooth = damp(journey.smooth, journey.target, 4.2, dt);
      if (Math.abs(journey.smooth - journey.target) < 0.0004) journey.smooth = journey.target;
      const u = journey.smooth;
      const st = stickyRef.current;
      if (st) {
        const ho = heroOpacity(u);
        st.style.setProperty('--hero-o', ho.toFixed(3));
        const heroOn = ho > 0.04 ? 'true' : 'false';
        if (st.dataset.hero !== heroOn) st.dataset.hero = heroOn;
        st.style.setProperty('--flash', coreFlash(u).toFixed(3));
        st.style.setProperty('--dive', Math.min(1, Math.max(0, (u - 0.7) / 1.3)).toFixed(3));
      }
      worldRefs.current.forEach((el, i) => {
        if (!el) return;
        const o = worldContentOpacity(u, i);
        const lt = worldLocal(u, i);
        el.style.setProperty('--o', o.toFixed(3));
        el.style.setProperty('--lt', Math.max(-1, Math.min(2, lt)).toFixed(3));
        const v = o > 0.04;
        if (v !== visible[i]) {
          visible[i] = v;
          el.dataset.visible = v ? 'true' : 'false';
        }
      });
      const s = journeyStage(u);
      if (s !== lastStage) {
        lastStage = s;
        setStage(s);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toggleLang = () => {
    const next = isFa ? 'en' : 'fa';
    void i18n.changeLanguage(next);
    localStorage.setItem('language', next);
    document.documentElement.lang = next;
    document.documentElement.dir = next === 'fa' ? 'rtl' : 'ltr';
  };

  const scrollToU = (u: number) => {
    const el = trackRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + u * window.innerHeight, behavior: reduced ? 'auto' : 'smooth' });
  };

  const scrollToId = (id: string) => {
    setMenu(false);
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const jumpStage = (i: number) => {
    if (i === 5) return scrollToId('founder');
    if (mode === 'cinematic') return scrollToU(STAGE_TARGETS[i]);
    if (i <= 2) return scrollToId('top');
    return scrollToId(i === 3 ? 'world-game' : 'world-audio');
  };

  const goWorlds = () => {
    setMenu(false);
    if (mode === 'cinematic') scrollToU(worldStart(0) + 0.6);
    else scrollToId('world-game');
  };

  const enterWorld = (w: WorldDef) => {
    navigate(apiClient.getToken() ? w.route : `/login?redirect=${encodeURIComponent(w.route)}`);
  };

  const openLogin = () => {
    setMenu(false);
    if (narrow) setSheet(true);
    else navigate('/login?redirect=%2Fdashboard');
  };

  const navItems: { key: string; onClick: () => void }[] = [
    { key: 'home', onClick: () => (mode === 'cinematic' ? scrollToU(0) : scrollToId('top')) },
    { key: 'features', onClick: () => (mode === 'cinematic' ? scrollToU(STAGE_TARGETS[2]) : scrollToId('journey')) },
    { key: 'universes', onClick: goWorlds },
    { key: 'pricing', onClick: () => navigate('/preorder') },
    { key: 'ads', onClick: () => navigate('/earn-credits') },
    { key: 'about', onClick: () => scrollToId('about') },
  ];

  const hero = (
    <div className={`cine-hero ${focus.selected >= 0 ? 'has-focus' : ''}`}>
      <div className="cine-hero-copy">
        <h1 className="cine-headline">
          <span>{t('cine.hero.line1')}</span>
          <span>
            {t('cine.hero.line2')} <em>{t('cine.hero.accent')}</em>
          </span>
        </h1>
        <p className="cine-sub">{t('cine.hero.sub')}</p>
        <div className="cine-hero-actions">
          <button type="button" className="cine-promo-btn" onClick={() => setPromo(true)}>
            <span className="cine-promo-ic" aria-hidden="true"><Icon name="play" size={14} /></span>
            {t('cine.hero.watchPromo')}
          </button>
          {narrow && (
            <button type="button" className="cine-ghost-btn" onClick={() => setSheet(true)}>
              {t('cine.nav.login')}
            </button>
          )}
        </div>
      </div>
      {!narrow && <LoginPanel className="cine-panel-hero" />}
      <ul className="cine-chips">
        {(['fast', 'free', 'cloud'] as const).map((c) => (
          <li key={c} className={`cine-chip cine-chip-${c}`}>
            <span className="cine-chip-ic" aria-hidden="true"><Icon name={c === 'fast' ? 'bolt' : c === 'free' ? 'shield' : 'cloud'} size={17} /></span>
            {t(`cine.hero.chips.${c}`)}
          </li>
        ))}
      </ul>
      {!narrow && <Community />}
      {mode === 'cinematic' && (
        <nav className="cine-planet-nav" aria-label={t('cine.focus.label')}>
          <ul>
            {WORLDS.map((w, i) => (
              <li key={w.key}>
                <button
                  type="button"
                  style={{ ['--wc' as string]: w.color }}
                  aria-pressed={focus.selected === i}
                  onFocus={() => focusStore.hover(i)}
                  onBlur={() => focusStore.unhover(i)}
                  onClick={() => focusStore.select(focus.selected === i ? -1 : i)}
                >
                  {planetLabels[i]}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {mode === 'cinematic' && focus.selected >= 0 && (
        <div className="cine-focus-card" role="region" aria-live="polite" aria-label={t(`cine.worlds.${WORLDS[focus.selected].key}.title`)} style={{ ['--wc' as string]: WORLDS[focus.selected].color }}>
          <span className="cine-focus-kicker">{planetLabels[focus.selected]}</span>
          <h2>{t(`cine.worlds.${WORLDS[focus.selected].key}.title`)}</h2>
          <p>{t(`cine.worlds.${WORLDS[focus.selected].key}.tagline`)}</p>
          <div className="cine-focus-actions">
            <button type="button" className="cine-gold-btn" onClick={() => enterWorld(WORLDS[focus.selected])}>
              {t(`cine.worlds.${WORLDS[focus.selected].key}.enter`)}
              <Icon name="chevron" size={14} className="cine-flip-rtl" />
            </button>
            <button type="button" className="cine-focus-close" onClick={() => focusStore.clear()} aria-label={t('cine.focus.close')}>
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      )}
      <div className="cine-scroll-cue" aria-hidden="true">
        <span className="cine-mouse" />
        {t('cine.hero.scroll')}
      </div>
    </div>
  );

  return (
    <main className={`cine cine-${mode} ${isFa ? 'is-fa' : 'is-en'}`}>
      {intro && <IntroReveal onDone={endIntro} />}

      <header className={`cine-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <button type="button" className="cine-brand" onClick={navItems[0].onClick} aria-label="SINA AI STUDIO">
          <SinaReelMark size={46} animated />
          <span className="cine-brand-name" dir="ltr">
            SINA<small>AI STUDIO</small>
          </span>
        </button>
        <nav className="cine-links" aria-label="Main">
          {navItems.map((n) => (
            <button key={n.key} type="button" onClick={n.onClick} className={n.key === 'home' ? 'is-active' : ''} aria-current={n.key === 'home' ? 'page' : undefined}>
              {n.key === 'home' && <Icon name="home" size={16} />}
              {t(`cine.nav.${n.key}`)}
              {n.key === 'universes' && <Icon name="chevron" size={12} className="cine-caret" />}
            </button>
          ))}
        </nav>
        <div className="cine-nav-actions">
          <SoundToggle />
          <button type="button" className="cine-lang" onClick={toggleLang} aria-label={t('cine.nav.switchLang')}>
            <Icon name="globe" size={16} />
            {isFa ? 'EN' : 'فا'}
          </button>
          <button type="button" className="cine-login" onClick={openLogin}>
            <Icon name="user" size={16} />
            {t('cine.nav.login')}
          </button>
          <button type="button" className="cine-burger" onClick={() => setMenu((m) => !m)} aria-label={t('cine.nav.menu')} aria-expanded={menu}>
            <span /><span /><span />
          </button>
        </div>
        <div className={`cine-menu ${menu ? 'is-open' : ''}`}>
          {navItems.map((n) => (
            <button key={n.key} type="button" onClick={() => { setMenu(false); n.onClick(); }}>
              {t(`cine.nav.${n.key}`)}
            </button>
          ))}
        </div>
      </header>

      {mode === 'cinematic' ? (
        <div className="cine-track" id="top" ref={trackRef} style={{ height: `${(JOURNEY_TOTAL + 1) * 100}vh` }}>
          <div className="cine-sticky" ref={stickyRef}>
            <div className="cine-canvas" aria-hidden="true">
              <SceneBoundary>
                <Suspense fallback={<div className="cine-poster" />}>
                  <CosmosScene mobile={narrow} labels={planetLabels} />
                </Suspense>
              </SceneBoundary>
            </div>
            <div className="cine-hero-layer">{hero}</div>
            <div className="cine-core" aria-hidden="true">
              <span className="cine-core-title">{t('cine.core.title')}</span>
              <span className="cine-core-sub">{t('cine.core.sub')}</span>
            </div>
            {WORLDS.map((w, i) => (
              <WorldScene
                key={w.key}
                ref={(el) => {
                  worldRefs.current[i] = el;
                }}
                world={w}
                index={i}
                mode="cinematic"
                onEnter={enterWorld}
              />
            ))}
            <JourneyBar stage={stage} onJump={jumpStage} floating />
          </div>
        </div>
      ) : (
        <>
          <section className="cine-static-hero" id="top">
            <div className="cine-poster" aria-hidden="true" />
            {hero}
          </section>
          <div id="journey" className="cine-static-journey">
            <JourneyBar stage={-1} onJump={jumpStage} floating={false} />
          </div>
          {WORLDS.map((w, i) => (
            <WorldScene key={w.key} world={w} index={i} mode="static" onEnter={enterWorld} />
          ))}
        </>
      )}

      <section className="cine-founder" id="founder">
        <div className="cine-founder-crown" aria-hidden="true">♛</div>
        <span className="cine-founder-kicker">{t('cine.founder.kicker')}</span>
        <h2>{t('cine.founder.title')}</h2>
        <p>{t('cine.founder.sub')}</p>
        <div className="cine-founder-actions">
          <Link className="cine-gold-btn" to="/preorder">{t('cine.founder.cta')}</Link>
          <button type="button" className="cine-ghost-btn" onClick={() => navigate(apiClient.getToken() ? '/dashboard' : '/login?redirect=%2Fdashboard')}>
            {t('cine.founder.enter')}
          </button>
        </div>
      </section>

      <footer className="cine-footer" id="about">
        <img src="/brand/sina-lockup-sig.webp" alt="SINA AI STUDIO — Safarpour" width={180} height={218} loading="lazy" />
        <p>{t('cine.footer.about')}</p>
        {narrow && <Community />}
        <nav className="cine-footer-links" aria-label="Footer">
          <Link to="/preorder">{t('cine.nav.pricing')}</Link>
          <Link to="/earn-credits">{t('cine.nav.ads')}</Link>
          <Link to="/terms">{t('cine.panel.termsLink')}</Link>
        </nav>
        <small>{t('cine.footer.rights', { year: isFa ? new Date().getFullYear().toLocaleString('fa-IR', { useGrouping: false }) : new Date().getFullYear() })} · {t('cine.footer.by')}</small>
      </footer>

      {sheet && (
        <div className="cine-sheet" role="dialog" aria-modal="true" aria-label={t('cine.panel.login')} onClick={() => setSheet(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <LoginPanel onClose={() => setSheet(false)} />
          </div>
        </div>
      )}
      <PromoModal open={promo} onClose={() => setPromo(false)} />
    </main>
  );
};

export default CinematicLanding;
