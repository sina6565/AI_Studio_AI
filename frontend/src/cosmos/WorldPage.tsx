import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import { BrandMark } from '../brand/BrandMark';
import { sfx } from '../components/cinematic/fx/sfx';
import { openGuestGate } from '../explore/guest';
import { cosmosWorld, isCosmosKey, neighbour, worldPath, type CosmosKey } from './cosmosWorlds';
import { ARRIVE_MS, RETURN_MS, diveKey } from './cosmosMotion';
import { KineticText, Reveal, fmt, useMagnetic, useMotionTier } from './motionKit';
import Starfield from './Starfield';
import './cosmos.css';
import '../motion/motion.css';
import VideoHero from '../pro/VideoHero';
import { HOME_IDEA_KEY, sectionForWorld, studioLinkWithIdea } from '../pro/sections';
import '../studio/pages.css';

const DEMOS: Record<CosmosKey, React.LazyExoticComponent<React.FC>> = {
  image: React.lazy(() => import('./demos/ImageGrade')),
  video: React.lazy(() => import('./demos/VideoAnimatic')),
  audio: React.lazy(() => import('./demos/AudioPulse')),
  character: React.lazy(() => import('./demos/CharacterTurn')),
  threeD: React.lazy(() => import('./demos/ModelTurntable')),
  game: React.lazy(() => import('./demos/MiniRunner')),
  web: React.lazy(() => import('./demos/SiteAssembler')),
};

interface Beat { title: string; body: string }

/**
 * /world/:key — one world, and only its own craft. Opens through its planet
 * (the second half of the universe dive), then: kinetic hero over the world's
 * backdrop, what you can make here, a live demo that really runs in the
 * browser, three scroll-driven beats, and the next world waiting below.
 * "Back to universe" collapses the world into its planet and pulls back out.
 */
const WorldPage: React.FC = () => {
  const { key } = useParams();
  if (!isCosmosKey(key)) return <Navigate to="/universe" replace />;
  return <WorldView key={key} worldKey={key} />;
};

const WorldView: React.FC<{ worldKey: CosmosKey }> = ({ worldKey }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const location = useLocation();
  const tier = useMotionTier();
  const w = cosmosWorld(worldKey);
  const next = neighbour(worldKey, 1);
  const prev = neighbour(worldKey, -1);
  const name = t(`cosmos.worlds.${worldKey}.name`);
  const caps = t(`cosmos.worlds.${worldKey}.caps`, { returnObjects: true }) as string[];
  const beats = t(`cosmos.worlds.${worldKey}.beats`, { returnObjects: true }) as Beat[];
  const [arrive, setArrive] = useState<'in' | 'out' | null>(() => (diveKey(location.state) === worldKey && tier !== 'off' ? 'in' : null));
  const [leaving, setLeaving] = useState(false);
  const [heroIn, setHeroIn] = useState(false);
  const [beat, setBeat] = useState(0);
  const scene = useRef<HTMLDivElement>(null);
  const beatRefs = useRef<(HTMLElement | null)[]>([]);
  const pointer = useRef({ x: 0, y: 0 });
  const studioRef = useMagnetic<HTMLAnchorElement>();
  const section = sectionForWorld(worldKey);
  // The home's idea (if any) rides along into the studio as its prompt.
  const [idea] = useState(() => { try { return sessionStorage.getItem(HOME_IDEA_KEY); } catch { return null; } });
  // Each world announces itself with its own orchestral cue (the dive from home already played it).
  useEffect(() => { if (!diveKey(location.state)) sfx.section(worldKey); }, [worldKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const tryRef = useMagnetic<HTMLAnchorElement>();

  useEffect(() => { document.title = `${name} · SINA AI STUDIO`; }, [name]);
  useEffect(() => {
    window.scrollTo(0, 0);
    // A link such as /world/video#cw-demo lands on the demo once the entry has played.
    const hash = location.hash;
    if (!hash || !/^#[\w-]+$/.test(hash)) return undefined;
    const id = window.setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), arrive ? ARRIVE_MS : 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldKey]);

  // Second half of the dive: the planet fills the screen, then the camera passes through it.
  useLayoutEffect(() => {
    if (diveKey(location.state)) navigate(location.pathname, { replace: true, state: null });
    if (!arrive) { setHeroIn(true); return undefined; }
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setArrive('out')); });
    const a = window.setTimeout(() => setHeroIn(true), ARRIVE_MS * 0.45);
    const b = window.setTimeout(() => setArrive(null), ARRIVE_MS + 100);
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); window.clearTimeout(a); window.clearTimeout(b); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll parallax on the backdrop (transform only).
  useEffect(() => {
    if (tier === 'off') return undefined;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = scene.current;
        if (!el) return;
        const y = Math.min(window.scrollY, window.innerHeight * 1.2);
        el.style.transform = `translate3d(0, ${(y * 0.35).toFixed(1)}px, 0) scale(${(1.06 + y / 6000).toFixed(4)})`;
        el.style.opacity = String(Math.max(0.15, 1 - y / (window.innerHeight * 1.1)));
      });
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [tier]);

  // Which beat is on stage (drives the sticky visual).
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) setBeat(Number((e.target as HTMLElement).dataset.beat)); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    beatRefs.current.forEach((b) => b && io.observe(b));
    return () => io.disconnect();
  }, [worldKey]);

  const backToUniverse = () => {
    sfx.cue('whoosh');
    if (tier === 'off') { navigate('/', { state: { cosmosReturn: worldKey } }); return; }
    setLeaving(true);
    window.setTimeout(() => navigate('/', { state: { cosmosReturn: worldKey } }), RETURN_MS);
  };

  const diveNext = (k: CosmosKey) => {
    sfx.cue('zoom-in', { world: k });
    navigate(worldPath(k), { state: { cosmosDive: k } });
  };

  const Demo = DEMOS[worldKey];
  const style = { '--wc': w.color, '--wa': w.accent, '--deep': w.deep } as React.CSSProperties;

  return (
    <main className={`cw cw-${worldKey} cw-type-${w.type} tier-${tier} ${leaving ? 'is-leaving' : ''}`} style={style}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 }; }}
      data-testid={`cosmos-world-${worldKey}`}>
      <a href="#cw-demo" className="cs-skip">{t('cosmos.skip')}</a>
      <header className="cs-bar cw-bar">
        <button type="button" className="cw-back" onClick={backToUniverse} data-testid="cosmos-back">
          <span className="cw-back-orb" aria-hidden="true"><img src={w.planetSmall} alt="" /></span>
          <span>{t('cosmos.world.back')}</span>
        </button>
        <Link to="/" className="cs-brand cw-brand" aria-label={t('cosmos.brand')}><BrandMark size={34} /></Link>
        <LanguageToggle compact />
      </header>

      <div className="cw-wrap">
        <section className="cw-hero" aria-labelledby="cw-title">
          <div className="cw-scene" ref={scene} aria-hidden="true">
            <picture>
              <source media="(max-aspect-ratio: 3/4)" srcSet={w.sceneTall} />
              <img src={w.scene} alt="" {...{ fetchpriority: 'high' }} />
            </picture>
          </div>
          <Starfield tier={tier === 'full' ? 'lite' : tier} pointer={pointer} tint={w.accent} className="cw-stars" />
          <span className="cw-grade" aria-hidden="true" />
          <div className={`cw-hero-copy ${heroIn ? 'is-in' : ''}`}>
            {section && (
              <span className="pro-world-badge" style={{ '--sc': section.color, '--sg': section.glow } as React.CSSProperties} aria-hidden="true">
                <img src={section.art} alt="" width={84} height={84} decoding="async" />
              </span>
            )}
            <p className="cs-eyebrow cw-kicker"><span className="cw-kicker-dot" aria-hidden="true" />{t(`cosmos.worlds.${worldKey}.kicker`)}</p>
            <p className="cw-world-name" aria-hidden="true">{name}</p>
            <KineticText as="h1" text={t(`cosmos.worlds.${worldKey}.headline`)} play={heroIn} className="cw-title" />
            <p className="cw-lead">{t(`cosmos.worlds.${worldKey}.lead`)}</p>
            <div className="cs-ctas">
              <a ref={tryRef} href="#cw-demo" className="cs-btn cs-btn-gold">{t('cosmos.world.demoTitle')}</a>
              <Link ref={studioRef} to={studioLinkWithIdea(w.studio, idea)} className="cs-btn cs-btn-ghost" data-testid="cosmos-open-studio">{t('cosmos.world.open', { world: name })}</Link>
              {worldKey === 'video' && (
                <button type="button" className="cw-chip" onClick={() => openGuestGate({ redirect: w.studio })} data-testid="cosmos-early-chip">
                  <span aria-hidden="true">✦</span> {t('cosmos.world.earlyChip')}
                </button>
              )}
            </div>
          </div>
          <span id="cw-title" className="cs-sr">{name}</span>
          <span className="cw-scroll" aria-hidden="true">{t('cosmos.world.scroll')}<i /></span>
        </section>

        {worldKey === 'video' && (
          <section className="cw-video-hero" aria-label={t('pro.videoHero.label')}>
            <VideoHero variant="world" />
          </section>
        )}

        <section className="cw-caps" aria-labelledby="cw-caps-title">
          <h2 id="cw-caps-title" className="cw-section-title">{t('cosmos.world.capsTitle')}</h2>
          <ol>
            {caps.map((c, i) => (
              <Reveal as="li" key={c} className="cw-cap">
                <span className="cw-cap-num" dir="ltr">{fmt(i + 1, lang).padStart(2, lang.startsWith('fa') ? '۰' : '0')}</span>
                <span className="cw-cap-text">{c}</span>
              </Reveal>
            ))}
          </ol>
        </section>

        <section id="cw-demo" className="cw-demo" aria-labelledby="cw-demo-title">
          <h2 id="cw-demo-title" className="cw-section-title">{t('cosmos.world.demoTitle')}</h2>
          <div className="cw-demo-screen">
            <Suspense fallback={<div className="cw-demo-loading" aria-busy="true"><span /></div>}>
              <Demo />
            </Suspense>
          </div>
        </section>

        <section className="cw-beats">
          <div className="cw-beats-stage" aria-hidden="true">
            <div className="cw-beats-visual" data-beat={beat}>
              <img className="cw-beats-planet" src={w.planet} alt="" loading="lazy" />
              <span className="cw-beats-ring" />
              <span className="cw-beats-count" dir="ltr">{String(beat + 1).padStart(2, '0')} / {String(beats.length).padStart(2, '0')}</span>
            </div>
          </div>
          <ol className="cw-beats-list">
            {beats.map((b, i) => (
              <li key={b.title} ref={(el) => { beatRefs.current[i] = el; }} data-beat={i} className={`cw-beat ${beat === i ? 'is-on' : ''}`}>
                <h3>{b.title}</h3>
                <p>{b.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <nav className="cw-next" aria-label={t('cosmos.universe.worldsLabel')}>
          <button type="button" className="cw-next-prev" onClick={() => diveNext(prev.key)}>
            <span className="cw-next-k">{t('cosmos.world.prevWorld')}</span>
            <span className="cw-next-n">{t(`cosmos.worlds.${prev.key}.name`)}</span>
          </button>
          <button type="button" className="cw-next-main" style={{ '--nc': next.color } as React.CSSProperties} onClick={() => diveNext(next.key)} data-testid="cosmos-next">
            <span className="cw-next-k">{t('cosmos.world.nextWorld')}</span>
            <span className="cw-next-n">{t(`cosmos.worlds.${next.key}.name`)}</span>
            <img src={next.planet} alt="" loading="lazy" className="cw-next-planet" />
          </button>
          <button type="button" className="cw-next-home" onClick={backToUniverse}>{t('cosmos.world.back')}</button>
        </nav>
      </div>

      {arrive && (
        <div className={`cw-arrive is-${arrive}`} style={{ '--dur': `${ARRIVE_MS}ms` } as React.CSSProperties} aria-hidden="true" data-testid="cosmos-arrive">
          <img src={w.planet} alt="" />
          <span className="cw-arrive-atmo" />
        </div>
      )}
      {leaving && (
        <div className="cw-leave" style={{ '--dur': `${RETURN_MS}ms` } as React.CSSProperties} aria-hidden="true" data-testid="cosmos-leave">
          <img src={w.planet} alt="" />
        </div>
      )}
    </main>
  );
};

export default WorldPage;
