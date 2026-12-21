import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import GlassOrbit from '../components/glass/GlassOrbit';
import Icon from '../components/brand/Icons';
import { WORLDS, type WorldDef } from '../components/cinematic/worlds';
import { BRAND } from '../brand/logo';
import PromptBox from './PromptBox';
import { flagshipMode, readCapability, type FlagshipMode } from './capability';
import { activeTourWorld, sectionProgress } from './orbit3d';
import './flagship.css';

const OrbitUniverse = React.lazy(() => import('@/components/universe/OrbitUniverse'));

class SceneBoundary extends React.Component<{ onError: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const PROOF = ['genres', 'worlds', 'langs', 'free'] as const;

/**
 * Flagship home hero (owner, 2026-12-21: "the website is the main product").
 * Prompt-first copy column + the SINA universe. Desktop/laptop with a real GPU
 * get the WebGL orbit (hover focus, click = camera fly-in, scroll = tour of
 * the six worlds); everyone else, and every first paint, gets the 2D poster.
 */
export default function FlagshipHero({ isFa, motion, onPromo }: { isFa: boolean; motion: boolean; onPromo: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sectionRef = useRef<HTMLElement>(null);
  const tourRef = useRef(0);
  const [mode, setMode] = useState<FlagshipMode>('2d');
  const [mountScene, setMountScene] = useState(false);
  const [ready, setReady] = useState(false);
  const [posterGone, setPosterGone] = useState(false);
  const [active, setActive] = useState(true);
  const [caption, setCaption] = useState(-1);
  const [hover, setHover] = useState(-1);
  const [flying, setFlying] = useState(-1);
  const [shift, setShift] = useState(4.4);
  // ?gl=1 (QA, screenshots) skips the cross-fade so a software renderer captures the scene at once.
  const instant = typeof location !== 'undefined' && new URLSearchParams(location.search).get('gl') === '1';
  const n = WORLDS.length;

  // Decide after mount (no layout shift: the poster is already painted), then
  // load the WebGL chunk when the page is idle so it never competes with LCP.
  useEffect(() => {
    const m = flagshipMode(readCapability());
    setMode(m);
    if (m !== '3d') return undefined;
    let idle = 0;
    const start = () => {
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) idle = ric(() => setMountScene(true), { timeout: 1200 });
      else idle = window.setTimeout(() => setMountScene(true), 300);
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.removeEventListener('load', start);
      window.clearTimeout(idle);
    };
  }, []);

  // Scroll → tour value; viewport → framing; visibility → pause rendering.
  useEffect(() => {
    if (mode !== '3d') return undefined;
    let raf = 0;
    const read = () => {
      raf = 0;
      const el = sectionRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = sectionProgress(r.top, r.height, window.innerHeight);
      const v = Math.min(n, (p / 0.94) * n);
      tourRef.current = v;
      el.style.setProperty('--tour', Math.min(1, v * 1.6).toFixed(3));
      setCaption(activeTourWorld(v, n));
      setActive(r.bottom > -40 && r.top < window.innerHeight + 40);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    const size = () => {
      const w = window.innerWidth;
      setShift(w >= 1500 ? 4.8 : w >= 1280 ? 4.4 : 3.9);
      on();
    };
    size();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', size);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', size);
      cancelAnimationFrame(raf);
    };
  }, [mode, n]);

  // Cross-fade: the canvas fades in over the poster, then the poster leaves the DOM.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = window.setTimeout(() => setPosterGone(true), 1300);
    return () => window.clearTimeout(timer);
  }, [ready]);

  // Same router state as the 2D orbit fly-in, so a world page can play its entry.
  const enter = useCallback((w: WorldDef) => navigate(w.route, { state: { orbitEnter: w.key } }), [navigate]);
  const fail = useCallback(() => { setMode('2d'); setMountScene(false); setReady(false); setPosterGone(false); }, []);

  const orbitWorlds = useMemo(() => WORLDS.map((w) => ({
    key: w.key, color: w.color, planet: w.planet,
    label: t(`cine.planets.${w.key}`),
    aria: t('glass.hero.flyTo', { world: t(`cine.worlds.${w.key}.title`) }),
  })), [t]);

  // Caption "Enter" buttons and keyboard: same fly-in as a click on the planet.
  const flyCmd = useRef<((i: number) => void) | null>(null);
  const flyTo = (i: number) => {
    if (mode === '3d' && ready && flyCmd.current) flyCmd.current(i);
    else enter(WORLDS[i]);
  };

  const scene = mode === '3d' && mountScene;
  const flyWorld = flying >= 0 ? WORLDS[flying] : null;

  return (
    <section
      ref={sectionRef}
      id="top"
      className={`gl-hero fh fh-${mode} ${ready ? 'is-ready' : ''} ${caption >= 0 ? 'is-touring' : ''} ${flying >= 0 ? 'is-flying' : ''} ${instant ? 'fh-instant' : ''}`}
      style={{ ['--n' as string]: n }}
      data-testid="flagship-hero"
      data-mode={mode}
    >
      <div className="fh-sticky">
        {scene && (
          <div className="fh-canvas">
            <SceneBoundary onError={fail}>
              <Suspense fallback={null}>
                <OrbitUniverse
                  worlds={orbitWorlds}
                  core={BRAND.corePlanet}
                  emblem={BRAND.sEmblem}
                  sky="/brand/universe/bg-wide.webp"
                  rtl={isFa}
                  tourRef={tourRef}
                  active={active}
                  heroShift={shift}
                  onReady={() => setReady(true)}
                  onHover={setHover}
                  onFlyStart={setFlying}
                  onEnter={(i) => enter(WORLDS[i])}
                  controlRef={flyCmd}
                />
              </Suspense>
            </SceneBoundary>
          </div>
        )}

        <div className="gl-hero-grid">
          {!posterGone && (
            <div className="gl-hero-art fh-poster">
              <GlassOrbit animate={motion} rtl={isFa} onWorld={enter} />
            </div>
          )}
          <div className="gl-hero-copy fh-copy">
            <span className="gl-chip glass">
              <span className="gl-chip-dot" aria-hidden="true" />
              {t('glass.hero.eyebrow')}
            </span>
            <h1 className="gl-display">
              <span>{t('glass.hero.line1')}</span>
              <span>{t('glass.hero.line2')} <em>{t('glass.hero.accent')}</em></span>
            </h1>
            <p className="gl-lede">{t('cine.hero.sub')}</p>
            <PromptBox motion={motion} />
            <div className="fh-secondary">
              <button type="button" className="gl-btn-glass" onClick={onPromo}>
                <span className="gl-play" aria-hidden="true"><Icon name="play" size={12} /></span>
                <span>{t('cine.hero.watchPromo')}</span>
              </button>
              <Link className="gl-journey" to="/journey">
                <span>{t('glass.hero.journey')}</span>
                <Icon name="chevron" size={14} className="gl-flip" />
              </Link>
            </div>
            <ul className="fh-proof" aria-label={t('flagship.proof.label')}>
              {PROOF.map((k) => <li key={k}>{t(`flagship.proof.${k}`)}</li>)}
            </ul>
          </div>
        </div>

        {mode === '3d' && (
          <>
            <nav className="fh-worldnav" aria-label={t('flagship.tour.nav')}>
              {WORLDS.map((w, i) => (
                <button
                  key={w.key}
                  type="button"
                  className={`${caption === i || hover === i ? 'is-on' : ''}`}
                  style={{ ['--wc' as string]: w.color }}
                  onClick={() => flyTo(i)}
                  aria-label={t('glass.hero.flyTo', { world: t(`cine.worlds.${w.key}.title`) })}
                >
                  <span aria-hidden="true" />
                </button>
              ))}
            </nav>
            <div className="fh-captions" aria-live="polite">
              {WORLDS.map((w, i) => (
                <article key={w.key} className={`fh-caption glass glass-rim ${caption === i ? 'is-on' : ''}`} style={{ ['--wc' as string]: w.color }} aria-hidden={caption !== i}>
                  <span className="glass-sheen" aria-hidden="true" />
                  <span className="fh-cap-count">{t('flagship.tour.count', { n: (i + 1).toLocaleString(isFa ? 'fa-IR' : 'en-US'), total: n.toLocaleString(isFa ? 'fa-IR' : 'en-US') })}</span>
                  <h2>{t(`cine.worlds.${w.key}.title`)}</h2>
                  <p>{t(`cine.worlds.${w.key}.tagline`)}</p>
                  <ul>
                    {(t(`cine.worlds.${w.key}.steps`, { returnObjects: true }) as string[]).slice(1, 5).map((s) => <li key={s}>{s}</li>)}
                  </ul>
                  <button type="button" className="gl-btn-gold" tabIndex={caption === i ? 0 : -1} onClick={() => flyTo(i)}>
                    <span>{t(`cine.worlds.${w.key}.enter`)}</span>
                    <Icon name="chevron" size={15} className="gl-flip" />
                  </button>
                </article>
              ))}
            </div>
            <p className="fh-tour-hint" aria-hidden="true"><span />{t('flagship.tour.hint')}</p>
          </>
        )}

        <div className="fh-flash" aria-hidden="true" style={{ ['--wc' as string]: flyWorld?.color ?? '#ffcf7a' }} />
        {flyWorld && <p className="fh-entering" role="status">{t('flagship.entering', { world: t(`cine.worlds.${flyWorld.key}.title`) })}</p>}
      </div>
    </section>
  );
}
