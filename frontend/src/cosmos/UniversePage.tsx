import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import { BrandMark } from '../brand/BrandMark';
import { sfx } from '../components/cinematic/fx/sfx';
import { COSMOS_WORLDS, worldPath, type CosmosKey, type CosmosWorld } from './cosmosWorlds';
import {
  COSMOS_LAP_SECONDS, COSMOS_LAP_SECONDS_LITE, DIVE_MS, RETURN_MS, diveTarget, orbitPose, parallax, returnKey, type Rect,
} from './cosmosMotion';
import { KineticText, Reveal, useMagnetic, useMotionTier } from './motionKit';
import Starfield from './Starfield';
import FounderSection from './FounderSection';
import './cosmos.css';
import '../motion/motion.css';
import EntrySplash, { shouldShowEntry } from '../entry/EntrySplash';
import SectionCards from '../pro/SectionCards';
import ConductorHero from '../pro/ConductorHero';
import VideoHero from '../pro/VideoHero';
import { HOME_IDEA_KEY, ideaWorld, type ProSection } from '../pro/sections';
import { SoundToggle } from '../components/cinematic/fx/SoundControls';
import SiteFooter from '../components/cinematic/SiteFooter';
import { openGuide } from '../components/guide/guideBus';
import { openGuestGate } from '../explore/guest';
import { CAMPAIGN_MODE } from '../launch/campaign';
import apiClient from '../services/api';

interface Dive { world: CosmosWorld; rect: Rect; go: boolean }

/**
 * `/` (home, 2026-12-25) and /universe — the cinematic universe.
 *
 * Home mode mirrors the mobile app's Home (owner, 2026-12-25: "the site's first page is the app's
 * home"): the entry splash, the logo bar with EN | فارسی, sound and Plus, the glowing SINA core in
 * its ring of planets, one idea box, then the seven section cards, the conductor and the video
 * world's moving hero. Every way into a section is a planet zoom: a planet, a card or an idea all
 * dive into that world (/world/:key), where only that section's content is shown.
 *
 * /universe — the cinematic universe. The SINA core sits in a tilted ring of
 * seven worlds that keeps turning (slower on phones, still with reduced
 * motion). Clicking a planet dives into it: the planet flies to the centre and
 * swells past the camera through a coloured atmosphere while the stars streak
 * into warp, then its world page opens and finishes the entry.
 */
const UniversePage: React.FC<{ home?: boolean }> = ({ home = false }) => {
  const { t, i18n } = useTranslation();
  const isFa = i18n.language.startsWith('fa');
  const navigate = useNavigate();
  const location = useLocation();
  const tier = useMotionTier();
  const pointer = useRef({ x: 0, y: 0 });
  const warp = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const planets = useRef<(HTMLButtonElement | null)[]>([]);
  const layers = useRef<(HTMLElement | null)[]>([]);
  const hover = useRef<number | null>(null);
  const [dive, setDive] = useState<Dive | null>(null);
  const [back, setBack] = useState<CosmosWorld | null>(() => {
    const k = returnKey(location.state);
    return k ? COSMOS_WORLDS.find((w) => w.key === k) ?? null : null;
  });
  const [heroIn, setHeroIn] = useState(false);
  const [entry, setEntry] = useState(() => home && !back && typeof window !== 'undefined' && shouldShowEntry(window.sessionStorage));
  const [idea, setIdea] = useState('');
  const signedIn = Boolean(apiClient.getToken());
  const exploreRef = useMagnetic<HTMLAnchorElement>();
  const founderRef = useMagnetic<HTMLAnchorElement>();
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => {
    if (entry) return undefined;
    const id = window.setTimeout(() => setHeroIn(true), back ? RETURN_MS * 0.6 : 120);
    return () => window.clearTimeout(id);
  }, [back, entry]);

  // Returning from a world: the camera pulls back out of that planet.
  useLayoutEffect(() => {
    if (!back) return undefined;
    navigate(location.pathname + location.search, { replace: true, state: null });
    const id = window.setTimeout(() => setBack(null), tier === 'off' ? 0 : RETURN_MS + 120);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The orbit: one rAF loop writes transforms straight to the planets (no React renders per frame).
  useEffect(() => {
    let raf = 0;
    let t = 18;
    let speed = 1;
    let last = performance.now();
    const lap = tier === 'full' ? COSMOS_LAP_SECONDS : COSMOS_LAP_SECONDS_LITE;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const target = hover.current !== null ? 0.08 : 1;
      speed += (target - speed) * Math.min(1, dt * 4);
      if (tier !== 'off') t += dt * speed;
      const el = stage.current;
      if (el) {
        const w = el.clientWidth; const h = el.clientHeight;
        const narrow = w < 760;
        const rx = narrow ? Math.min(w * 0.35, 230) : Math.min(w * 0.35, 560, h * 0.62);
        planets.current.forEach((p, i) => {
          if (!p) return;
          const pose = orbitPose(i, COSMOS_WORLDS.length, t, rx, { rtl: isFa, lap, tilt: narrow ? 0.62 : 0.3 });
          const lift = hover.current === i ? 1.14 : 1;
          p.style.transform = `translate3d(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px, 0) scale(${(pose.scale * lift).toFixed(3)})`;
          // Labels keep a readable size whatever the planet's depth.
          p.style.setProperty('--inv', (1 / (pose.scale * lift)).toFixed(3));
          p.style.zIndex = String(pose.z);
          p.style.setProperty('--light', pose.light.toFixed(2));
          p.style.setProperty('--blur', tier === 'full' ? `${pose.blur.toFixed(2)}px` : '0px');
          p.dataset.side = pose.depth < 0 ? 'far' : 'near';
        });
        const px = pointer.current.x; const py = pointer.current.y;
        layers.current.forEach((l, i) => {
          if (!l || tier === 'off') return;
          const o = parallax(px, py, [0.25, 0.55, 0.9][i] ?? 0.5, narrow ? 10 : 26);
          l.style.transform = `translate3d(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px, 0)`;
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => { if (document.visibilityState !== 'visible') cancelAnimationFrame(raf); else { last = performance.now(); raf = requestAnimationFrame(frame); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); };
  }, [tier, isFa]);

  const onPointer = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
  };

  const enter = useCallback((w: CosmosWorld, el: HTMLElement | null, cue = true) => {
    if (dive) return;
    sfx.cue('zoom-in', { world: w.key });
    if (cue) sfx.section(w.key);
    if (tier === 'off' || !el) { navigate(worldPath(w.key), { state: { cosmosDive: w.key } }); return; }
    const img = el.querySelector('img');
    const r = (img ?? el).getBoundingClientRect();
    setDive({ world: w, rect: { left: r.left, top: r.top, width: r.width, height: r.height }, go: false });
  }, [dive, navigate, tier]);

  useEffect(() => {
    if (!dive) return undefined;
    let raf = 0;
    const t0 = performance.now();
    raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setDive((d) => (d ? { ...d, go: true } : d))); });
    const warpTick = (now: number) => { warp.current = Math.min(1, (now - t0) / DIVE_MS) ** 2; if (now - t0 < DIVE_MS) requestAnimationFrame(warpTick); };
    requestAnimationFrame(warpTick);
    const id = window.setTimeout(() => navigate(worldPath(dive.world.key), { state: { cosmosDive: dive.world.key } }), DIVE_MS);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(id); warp.current = 0; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dive?.world.key]);

  // A section card: Chat opens the SINA guide; every other card dives into its planet.
  const onSection = (sec: ProSection, el: HTMLElement | null) => {
    if (!sec.world) { openGuide(); return; }
    const w = COSMOS_WORLDS.find((x) => x.key === sec.world);
    if (w) enter(w, el, false);
  };

  // One idea → the world it belongs to (same rule as the mobile Home). During the launch campaign
  // the idea never leaves the browser: the early-access dialog opens, exactly as before.
  const sendIdea = (e: React.FormEvent) => {
    e.preventDefault();
    if (CAMPAIGN_MODE) { openGuestGate({ redirect: '/' }); return; }
    const key = ideaWorld(idea);
    try { if (idea.trim()) sessionStorage.setItem(HOME_IDEA_KEY, idea.trim().slice(0, 500)); } catch { /* private mode */ }
    const i = COSMOS_WORLDS.findIndex((x) => x.key === key);
    enter(COSMOS_WORLDS[i], planets.current[i]);
  };

  const target = dive ? diveTarget(dive.rect, window.innerWidth, window.innerHeight) : null;
  const name = (k: CosmosKey) => t(`cosmos.worlds.${k}.name`);

  return (
    <main className={`cs-universe ${home ? 'is-home' : ''} tier-${tier} ${dive ? 'is-diving' : ''} ${back ? 'is-returning' : ''}`} onPointerMove={onPointer} data-testid="cosmos-universe">
      <a href="#cs-worlds" className="cs-skip">{t('cosmos.skip')}</a>
      <header className="cs-bar">
        <Link to="/" className="cs-brand" aria-label={t('cosmos.brand')}>
          <BrandMark size={40} eager />
          <span className="cs-brand-word" dir="ltr">SINA <small>AI STUDIO</small></span>
        </Link>
        {home ? (
          <nav className="pro-bar-actions" aria-label={t('pro.home.title')}>
            <SoundToggle />
            <Link to="/plus" className="pro-plus-chip m-press" data-testid="home-plus"><span aria-hidden="true">♛</span> {t('pro.home.plus')}</Link>
            {!signedIn && !CAMPAIGN_MODE && <Link to="/login" className="pro-signin m-press">{t('pro.home.signIn')}</Link>}
            <LanguageToggle compact />
          </nav>
        ) : <LanguageToggle compact />}
      </header>

      <section className="cs-stage" ref={stage} aria-labelledby="cs-title">
        <div className="cs-sky" ref={(el) => { layers.current[0] = el; }} aria-hidden="true">
          <picture>
            <source media="(max-aspect-ratio: 3/4)" srcSet="/brand/universe/bg-tall.webp" />
            <img src="/brand/universe/bg-wide.webp" alt="" {...{ fetchpriority: 'high' }} />
          </picture>
        </div>
        <Starfield tier={tier} pointer={pointer} warpRef={warp} />
        <div className="cs-nebula" ref={(el) => { layers.current[1] = el; }} aria-hidden="true"><i /><i /><i /></div>

        <div className="cs-orbit" ref={(el) => { layers.current[2] = el; }}>
          <span className="cs-ring" aria-hidden="true"><i /><i /></span>
          <div className="cs-core" aria-hidden="true">
            <img className="cs-core-planet" src="/brand/hero/core-planet.webp" alt="" />
            <img className="cs-core-s" src="/brand/hero/s-emblem.webp" alt="" />
            <span className="cs-core-glint" />
          </div>
          <ul className="cs-planets" aria-label={t('cosmos.universe.worldsLabel')}>
            {COSMOS_WORLDS.map((w, i) => (
              <li key={w.key}>
                <button
                  type="button"
                  ref={(el) => { planets.current[i] = el; }}
                  className="cs-planet"
                  style={{ '--wc': w.color, '--wa': w.accent } as React.CSSProperties}
                  onPointerEnter={() => { hover.current = i; sfx.cue('ui-hover'); }}
                  onPointerLeave={() => { if (hover.current === i) hover.current = null; }}
                  onFocus={() => { hover.current = i; }}
                  onBlur={() => { if (hover.current === i) hover.current = null; }}
                  onClick={(e) => enter(w, e.currentTarget)}
                  aria-label={t('cosmos.universe.enter', { world: name(w.key) })}
                  data-testid={`cosmos-planet-${w.key}`}
                >
                  <span className="cs-planet-halo" aria-hidden="true" />
                  <img src={w.planetSmall} alt="" draggable={false} />
                  <span className="cs-planet-label">{name(w.key)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {home ? (
          <div className={`cs-hero pro-home-hero ${heroIn ? 'is-in' : ''}`}>
            <p className="cs-eyebrow">{t('pro.home.eyebrow')}</p>
            <h1 id="cs-title" className="cs-title pro-home-title" dir="ltr">
              <KineticText as="span" className="cs-title-line cs-title-gold" text={t('pro.home.title')} play={heroIn} />
            </h1>
            <p className="cs-lead pro-home-tagline">{t('pro.home.tagline')}</p>
            <form className="pro-idea" onSubmit={sendIdea} data-testid="home-idea">
              <label htmlFor="pro-idea-text" className="cs-sr">{t('pro.home.promptLabel')}</label>
              <input id="pro-idea-text" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder={t('pro.home.promptPlaceholder')} autoComplete="off" maxLength={500} />
              <button type="submit" className="cs-btn cs-btn-gold m-press" data-testid="home-start">{t('pro.home.start')} <span aria-hidden="true" className="pro-arrow">→</span></button>
            </form>
            <p className="cs-hint" aria-hidden="true"><span className="cs-hint-dot" />{t('pro.home.hint')}</p>
          </div>
        ) : (
          <div className={`cs-hero ${heroIn ? 'is-in' : ''}`}>
            <p className="cs-eyebrow">{t('cosmos.universe.eyebrow')}</p>
            <h1 id="cs-title" className="cs-title" aria-label={`${t('cosmos.universe.title1')} ${t('cosmos.universe.title2')}`}>
              <KineticText as="span" className="cs-title-line" text={t('cosmos.universe.title1')} play={heroIn} />
              <KineticText as="span" className="cs-title-line cs-title-gold" text={t('cosmos.universe.title2')} play={heroIn} delay={260} />
            </h1>
            <p className="cs-lead">{t('cosmos.universe.lead')}</p>
            <div className="cs-ctas">
              <a ref={exploreRef} className="cs-btn cs-btn-gold" href="#cs-worlds">{t('cosmos.universe.explore')}</a>
              <a ref={founderRef} className="cs-btn cs-btn-ghost" href="#founder">{t('cosmos.universe.founder')}</a>
            </div>
            <p className="cs-hint" aria-hidden="true"><span className="cs-hint-dot" />{coarse ? t('cosmos.universe.hintTouch') : t('cosmos.universe.hint')}</p>
          </div>
        )}
      </section>

      {home ? (
        <>
          <section id="cs-worlds" className="pro-home-sections" aria-labelledby="pro-sections-title">
            <div className="pro-home-head">
              <h2 id="pro-sections-title">{t('pro.home.sectionsTitle')}</h2>
              <p>{t('pro.home.sectionsLead')}</p>
            </div>
            <SectionCards onSelect={onSection} />
          </section>
          <section className="pro-home-band" aria-label={t('pro.home.conductorTitle')}>
            <ConductorHero />
          </section>
          <section className="pro-home-band" aria-labelledby="pro-video-title">
            <VideoHero>
              <h2 id="pro-video-title">{t('pro.home.videoTitle')}</h2>
              <p>{t('pro.home.videoBody')}</p>
              <button type="button" className="cs-btn cs-btn-gold m-press" style={{ alignSelf: 'flex-start' }}
                onClick={(e) => { const w = COSMOS_WORLDS.find((x) => x.key === 'video'); if (w) enter(w, e.currentTarget); }} data-testid="home-video-cta">
                {t('pro.home.videoCta')}
              </button>
            </VideoHero>
          </section>
        </>
      ) : (
        <>
        <section id="cs-worlds" className="cs-rail" aria-label={t('cosmos.universe.worldsLabel')}>
          <ol>
            {COSMOS_WORLDS.map((w, i) => (
              <Reveal as="li" key={w.key} className="cs-rail-row">
                <button type="button" className="cs-rail-link" style={{ '--wc': w.color, '--wa': w.accent } as React.CSSProperties}
                  onClick={(e) => enter(w, e.currentTarget.querySelector('.cs-rail-orb'))} data-testid={`cosmos-rail-${w.key}`}>
                  <span className="cs-rail-num" dir="ltr">{String(i + 1).padStart(2, '0')}</span>
                  <span className="cs-rail-name">{name(w.key)}</span>
                  <span className="cs-rail-kicker">{t(`cosmos.worlds.${w.key}.kicker`)}</span>
                  <span className="cs-rail-orb" aria-hidden="true"><img src={w.planetSmall} alt="" loading="lazy" /></span>
                </button>
              </Reveal>
            ))}
          </ol>
        </section>

        <section className="cs-conductor" aria-labelledby="cs-conductor-title">
          <div className="cs-conductor-art" aria-hidden="true">
            <span className="cs-node cs-node-core" />
            {COSMOS_WORLDS.map((w, i) => (
              <span key={w.key} className="cs-node" style={{ '--i': i, '--wc': w.color } as React.CSSProperties}><i /></span>
            ))}
          </div>
          <Reveal className="cs-conductor-copy">
            <h2 id="cs-conductor-title">{t('cosmos.universe.orchestratorTitle')}</h2>
            <p>{t('cosmos.universe.orchestratorBody')}</p>
          </Reveal>
        </section>
        </>
      )}

      <FounderSection />
      {home && <SiteFooter />}
      {entry && <EntrySplash reduced={tier === 'off'} onDone={() => setEntry(false)} />}

      {dive && target && (
        <div className="cs-dive" style={{ '--wc': dive.world.color, '--wa': dive.world.accent, '--deep': dive.world.deep, '--dur': `${DIVE_MS}ms` } as React.CSSProperties} data-testid="cosmos-dive" aria-live="polite">
          <span className="cs-dive-dim" />
          <img
            className={`cs-dive-planet ${dive.go ? 'is-go' : ''}`}
            src={dive.world.planet}
            alt=""
            style={{
              left: dive.rect.left, top: dive.rect.top, width: dive.rect.width, height: dive.rect.height,
              transform: dive.go ? `translate3d(${target.dx}px, ${target.dy}px, 0) scale(${target.scale})` : 'none',
            }}
          />
          <span className={`cs-dive-atmo ${dive.go ? 'is-go' : ''}`} />
          <span className="cs-sr">{t('cosmos.world.arriving', { world: name(dive.world.key) })}</span>
        </div>
      )}
      {back && tier !== 'off' && (
        <div className="cs-return" style={{ '--wc': back.color, '--deep': back.deep, '--dur': `${RETURN_MS}ms` } as React.CSSProperties} aria-hidden="true" data-testid="cosmos-return">
          <img src={back.planet} alt="" />
        </div>
      )}
    </main>
  );
};

export default UniversePage;
