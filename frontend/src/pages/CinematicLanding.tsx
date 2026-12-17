import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import './CinematicLanding.css';
import '../components/cinematic/universe.css';
import apiClient from '../services/api';
import { WORLDS, type WorldDef } from '../components/cinematic/worlds';
import {
  DIVE_END, JOURNEY_TOTAL, OUTRO, STAGE_TARGETS, coreFlash, damp, heroOpacity, journey, journeyStage,
  worldContentOpacity, worldFocusU, worldIndexAt,
} from '../components/cinematic/journey';
import { SPOTS, SYSTEM_BOTTOM, SYSTEM_TOP, cameraAt, stepsLit } from '../components/cinematic/universe';
import UniverseStage from '../components/cinematic/UniverseStage';
import WorldScene from '../components/cinematic/WorldScene';
import {
  Community, JourneyBar, LoginPanel, PromoModal, SoundToggle,
} from '../components/cinematic/LandingParts';
import FxCanvas from '../components/cinematic/fx/FxCanvas';
import Hud from '../components/cinematic/fx/Hud';
import TitleSequence from '../components/cinematic/fx/TitleSequence';
import { fxState } from '../components/cinematic/fx/fxState';
import { sfx } from '../components/cinematic/fx/sfx';
import { WORLD_FX, letterbox, pickQuality, warpIntensity, type Quality } from '../components/cinematic/fx/worldFx';
import '../components/cinematic/fx/fx.css';
import BrandMark from '../brand/BrandMark';
import Icon from '../components/brand/Icons';

const INTRO_KEY = 'sina-cine-intro';

/** FX tier from the device (cores, memory, Data Saver) — same knobs as the 3D scene. */
function deviceQuality(reduced: boolean): Quality {
  if (typeof navigator === 'undefined') return 'off';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  // jsdom (unit tests) has no canvas: keep the FX layer out of it.
  if (/jsdom/i.test(nav.userAgent)) return 'off';
  return pickQuality({ reducedMotion: reduced, cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, saveData: nav.connection?.saveData });
}
const KEYS = WORLDS.map((w) => w.key);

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

interface View {
  w: number;
  h: number;
  /** Px per R unit. */
  R: number;
  /** Hero origin: where the core sits on screen before the camera moves. */
  ox: number;
  oy: number;
}

/** Fit the universe to the viewport: beside the sign-in panel on wide screens, centred otherwise. */
function fitView(w: number, h: number, wide: boolean, rtl: boolean): View {
  if (wide) {
    const R = Math.max(70, Math.min(w * 0.094, h * 0.165));
    return { w, h, R, ox: rtl ? w * 0.57 : w * 0.43, oy: h * 0.39 };
  }
  const R = Math.max(60, Math.min(w * 0.11, h * 0.16));
  return { w, h, R, ox: w / 2 + (rtl ? -0.62 : 0.62) * R, oy: h * 0.38 };
}

const CinematicLanding: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isFa = i18n.language.startsWith('fa');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const narrow = useMedia('(max-width: 899px)');
  const wide = useMedia('(min-width: 1100px)');
  // Painted art, no WebGL: the full camera flight runs wherever motion is welcome
  // on a large screen; phones and reduced motion get stacked worlds with zoom transitions.
  const mode: 'cinematic' | 'static' = !reduced && !narrow ? 'cinematic' : 'static';

  const [intro, setIntro] = useState(() => {
    try {
      return !reduced && sessionStorage.getItem(INTRO_KEY) !== 'seen';
    } catch {
      return false;
    }
  });
  const [stage, setStage] = useState(0);
  const [hudWorld, setHudWorld] = useState(-1);
  const quality = useMemo(() => (mode === 'cinematic' ? deviceQuality(reduced) : 'off'), [mode, reduced]);
  const [near, setNear] = useState(0);
  const [promo, setPromo] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [size, setSize] = useState(() => ({ w: typeof window !== 'undefined' ? window.innerWidth : 1440, h: typeof window !== 'undefined' ? window.innerHeight : 900 }));
  const view = useMemo(() => fitView(size.w, size.h, wide, isFa), [size, wide, isFa]);
  const viewRef = useRef(view);
  viewRef.current = view;

  const trackRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const worldRefs = useRef<(HTMLElement | null)[]>([]);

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

  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  /* Pointer parallax (desktop only). */
  useEffect(() => {
    if (mode !== 'cinematic') return;
    const onMove = (e: PointerEvent) => {
      journey.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      journey.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [mode]);

  /* The camera loop: scroll → damped u → one transform on the universe + CSS variables on the worlds. */
  useLayoutEffect(() => {
    if (mode !== 'cinematic') {
      journey.target = 0;
      journey.smooth = 0;
      return;
    }
    let raf = 0;
    let last = performance.now();
    let lastStage = -1;
    let lastNear = -1;
    const visible: boolean[] = WORLDS.map(() => false);
    const readTarget = () => {
      const el = trackRef.current;
      if (!el) return 0;
      const vh = window.innerHeight || 1;
      return Math.max(0, Math.min(JOURNEY_TOTAL, -el.getBoundingClientRect().top / vh));
    };
    journey.target = readTarget();
    journey.smooth = journey.target;
    let px = 0;
    let py = 0;
    let prevLk = 0;
    let prevFx = 0;
    let prevFy = 0;
    let warp = 0;
    let lastWorld = -1;
    let lastHud = -2;
    let warpCued = false;
    const snap = typeof navigator !== 'undefined' && navigator.webdriver === true;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      journey.target = readTarget();
      // Automated browsers (screenshots, e2e) render the target frame directly.
      journey.smooth = snap ? journey.target : damp(journey.smooth, journey.target, 4.2, dt);
      if (Math.abs(journey.smooth - journey.target) < 0.0004) journey.smooth = journey.target;
      const u = journey.smooth;
      const v = viewRef.current;
      const c = cameraAt(u, KEYS, { R: v.R, vh: v.h, rtl: document.documentElement.dir === 'rtl' });
      px = damp(px, journey.pointerX, 2.5, dt);
      py = damp(py, journey.pointerY, 2.5, dt);
      // Camera speed → warp streaks, letterbox, a touch of roll (game camera feel).
      const lk = Math.log(c.k);
      if (dt > 0) {
        const dk = (lk - prevLk) / dt;
        const dfx = (c.fx - prevFx) / dt;
        const dfy = (c.fy - prevFy) / dt;
        warp = damp(warp, warpIntensity(dk, Math.hypot(dfx, dfy)), 5, dt);
        const len = Math.hypot(dfx, dfy) || 1;
        fxState.dirX = damp(fxState.dirX, (dfx / len) * Math.min(1, len), 4, dt);
        fxState.dirY = damp(fxState.dirY, (dfy / len) * Math.min(1, len), 4, dt);
      }
      prevLk = lk;
      prevFx = c.fx;
      prevFy = c.fy;
      if (warp < 0.002) warp = 0;
      fxState.warp = warp;
      fxState.world = c.world;
      fxState.reveal = c.world >= 0 ? c.reveal : 0;
      fxState.flash = coreFlash(u);
      fxState.hero = heroOpacity(u);
      fxState.progress = u / JOURNEY_TOTAL;
      if (warp > 0.45 && !warpCued) {
        warpCued = true;
        sfx.cue('warp');
      } else if (warp < 0.15) warpCued = false;
      if (c.world !== lastWorld) {
        if (c.world >= 0) sfx.cue(WORLD_FX[KEYS[c.world]].cue, { world: KEYS[c.world] });
        lastWorld = c.world;
      }
      const hw = u < DIVE_END - 0.2 ? -1 : worldIndexAt(Math.min(u, JOURNEY_TOTAL - OUTRO - 0.01) + 0.25);
      if (hw !== lastHud) {
        lastHud = hw;
        setHudWorld(hw);
      }
      const rig = rigRef.current;
      if (rig) {
        rig.style.setProperty('--roll', `${(fxState.dirX * warp * 1.4).toFixed(3)}deg`);
        rig.style.setProperty('--warp', warp.toFixed(3));
      }
      const par = 1 - c.center;
      const ax = v.ox + (v.w / 2 - v.ox) * c.center - px * 14 * par;
      const ay = v.oy + (v.h / 2 - v.oy) * c.center - py * 10 * par;
      const cam = cameraRef.current;
      if (cam) cam.style.setProperty('--label-o', Math.max(0, Math.min(1, 1 - (c.k - 1.15) * 2.5)).toFixed(3));
      if (cam) cam.style.transform = `translate3d(${(ax - c.fx * v.R * c.k).toFixed(2)}px, ${(ay - c.fy * v.R * c.k).toFixed(2)}px, 0) scale(${c.k.toFixed(4)})`;
      const bg = bgRef.current;
      if (bg) bg.style.transform = `translate3d(${(-px * 8 - c.fx * 6).toFixed(2)}px, ${(-py * 6 - c.fy * 6).toFixed(2)}px, 0) scale(${(1.04 + Math.log(c.k) * 0.05).toFixed(4)})`;
      const st = stickyRef.current;
      if (st) {
        const ho = heroOpacity(u);
        st.style.setProperty('--hero-o', ho.toFixed(3));
        const heroOn = ho > 0.04 ? 'true' : 'false';
        if (st.dataset.hero !== heroOn) st.dataset.hero = heroOn;
        st.style.setProperty('--flash', coreFlash(u).toFixed(3));
        st.style.setProperty('--lb', letterbox(warp).toFixed(4));
        const wk = c.world >= 0 ? KEYS[c.world] : hw >= 0 ? KEYS[hw] : 'space';
        if (st.dataset.world !== wk) st.dataset.world = wk;
        st.style.setProperty('--core-o', (u > 0.9 && u < 2.1 ? Math.min(1, (u - 0.9) / 0.4) * (1 - Math.max(0, (u - 1.85) / 0.25)) : 0).toFixed(3));
      }
      const diag = Math.hypot(v.w, v.h) / 2 + 40;
      worldRefs.current.forEach((el, i) => {
        if (!el) return;
        const open = c.world === i ? c.reveal : 0;
        const on = open > 0.001;
        if (on) {
          const planetR = (SPOTS[KEYS[i]].d * v.R * c.k) / 2;
          const r = planetR + (diag - planetR) * open;
          el.style.clipPath = `circle(${r.toFixed(1)}px at 50% 50%)`;
          if (c.world === i) fxState.portalR = r;
          el.style.setProperty('--open', open.toFixed(3));
          const o = worldContentOpacity(u, i);
          el.style.setProperty('--o', o.toFixed(3));
          const live = o > 0.02 ? 'true' : 'false';
          if (el.dataset.live !== live) el.dataset.live = live;
          el.style.setProperty('--lit', String(stepsLit(u, i)));
        }
        if (on !== visible[i]) {
          visible[i] = on;
          el.dataset.visible = on ? 'true' : 'false';
          if (!on) el.dataset.live = 'false';
        }
      });
      const s = journeyStage(u);
      if (s !== lastStage) {
        lastStage = s;
        setStage(s);
      }
      const n = Math.max(lastNear, worldIndexAt(u + 0.6));
      if (n !== lastNear) {
        lastNear = n;
        setNear(n);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  /* Keyboard fast travel: 1–6 fly to a world, 0 back to the core. */
  useEffect(() => {
    if (intro) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
      const n = '0123456'.indexOf(e.key) >= 0 ? Number(e.key) : '۰۱۲۳۴۵۶'.indexOf(e.key);
      if (n < 0 || n > 6) return;
      e.preventDefault();
      sfx.cue('ui-select');
      if (n === 0) navItemsRef.current[0]?.onClick();
      else flyToRef.current(WORLDS[n - 1], n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [intro]);

  /* Static mode: each world zooms open as it scrolls into view. */
  useEffect(() => {
    if (mode !== 'static') return;
    if (typeof IntersectionObserver === 'undefined') {
      worldRefs.current.forEach((el) => {
        if (el) el.dataset.in = 'true';
      });
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) (e.target as HTMLElement).dataset.in = 'true';
      },
      { threshold: 0.22 },
    );
    worldRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [mode]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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

  const flyTo = (_w: WorldDef, i: number) => {
    setMenu(false);
    if (mode === 'cinematic') scrollToU(worldFocusU(i));
    else scrollToId(`world-${WORLDS[i].key}`);
  };

  const flyToRef = useRef(flyTo);
  flyToRef.current = flyTo;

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
    { key: 'universes', onClick: () => flyTo(WORLDS[0], 0) },
    { key: 'pricing', onClick: () => navigate('/preorder') },
    { key: 'ads', onClick: () => navigate('/earn-credits') },
    { key: 'about', onClick: () => scrollToId('about') },
  ];

  const navItemsRef = useRef(navItems);
  navItemsRef.current = navItems;

  /* Static stage size: the whole system fits the width (phones) or a comfortable band (reduced-motion desktop). */
  const sR = narrow ? Math.min(size.w / 6.1, 92) : Math.min(size.w * 0.07, 110);
  const staticStage = (
    <div className="uv-static-stage" style={{ height: (SYSTEM_BOTTOM - SYSTEM_TOP) * sR + 34 }} aria-hidden="false">
      <div className="uv-camera" style={{ transform: `translate3d(${size.w / 2 + (isFa ? -0.62 : 0.62) * sR}px, ${-SYSTEM_TOP * sR + 6}px, 0)` }}>
        <UniverseStage R={sR} rtl={isFa} small onPlanet={flyTo} />
      </div>
    </div>
  );

  const hero = (
    <div className="cine-hero">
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
      <div className="cine-scroll-cue" aria-hidden="true">
        <span className="cine-mouse" />
        {t('cine.hero.scroll')}
      </div>
    </div>
  );

  return (
    <main className={`cine cine-${mode} ${isFa ? 'is-fa' : 'is-en'}`}>
      {intro && <TitleSequence onDone={endIntro} quick={narrow} />}

      <header className={`cine-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <button type="button" className="cine-brand" onClick={navItems[0].onClick} aria-label="SINA AI STUDIO">
          <BrandMark size={46} eager className="cine-brand-logo" />
          <span className="cine-brand-name" dir="ltr">
            SINA<small>AI STUDIO</small>
          </span>
        </button>
        <nav className="cine-links" aria-label={t('a11y.mainNav')}>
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
          <LanguageToggle className="cine-lang-toggle" compact={narrow} />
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
          <div className="cine-sticky uv-sticky" ref={stickyRef}>
            <div className="cine-rig" ref={rigRef}>
              <div className="uv-bg" ref={bgRef} aria-hidden="true" />
              <div className="uv-stars" aria-hidden="true" />
              <div className="uv-camera" ref={cameraRef}>
                <UniverseStage R={view.R} rtl={isFa} onPlanet={flyTo} />
              </div>
            </div>
            <div className="uv-flash" aria-hidden="true" />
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
                load={i <= near + 1}
                onEnter={enterWorld}
              />
            ))}
            <FxCanvas quality={quality} />
            <span className="cine-lb cine-lb-top" aria-hidden="true" />
            <span className="cine-lb cine-lb-bottom" aria-hidden="true" />
            <span className="cine-grade" aria-hidden="true" />
            <Hud active={hudWorld} onTravel={flyTo} onHome={() => scrollToU(0)} />
            <JourneyBar stage={stage} onJump={jumpStage} floating />
          </div>
        </div>
      ) : (
        <>
          <section className="cine-static-hero uv-static-hero" id="top">
            <div className="uv-bg uv-bg-static" aria-hidden="true" />
            {staticStage}
            {hero}
          </section>
          <div id="journey" className="cine-static-journey">
            <JourneyBar stage={-1} onJump={jumpStage} floating={false} />
          </div>
          {WORLDS.map((w, i) => (
            <WorldScene
              key={w.key}
              ref={(el) => {
                worldRefs.current[i] = el;
              }}
              world={w}
              index={i}
              mode="static"
              tall={narrow}
              onEnter={enterWorld}
            />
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
        <BrandMark variant="lockup" size={200} title="SINA AI STUDIO — Safarpour" />
        <p>{t('cine.footer.about')}</p>
        {narrow && <Community />}
        <nav className="cine-footer-links" aria-label={t('a11y.footerNav')}>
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
