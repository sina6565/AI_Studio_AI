import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldDef, type WorldKey } from '../cinematic/worlds';
import Icon from '../brand/Icons';
import { sfx, musicForWorld } from '../cinematic/fx/sfx';
import FeatureOrbit from './FeatureOrbit';
import GameReel from './GameReel';
import FilmSlot from './FilmSlot';
import { activePanel, panelProgress } from './stageMath';
import './stage.css';

// Each world's living scene is its own chunk, fetched only when the visitor nears it.
const KaijuScene = React.lazy(() => import('./KaijuScene'));
const AudioStudioScene = React.lazy(() => import('./AudioStudioScene'));
const RobotAssembly = React.lazy(() => import('./RobotAssembly'));
const CityLife = React.lazy(() => import('../cinematic/scenes/CityLife'));

/** One glyph per feature, per world (the features are chips, never a numbered list). */
export const FEATURE_GLYPHS: Record<WorldKey, string[]> = {
  game: ['✦', '⛰', '♞', '⚙', '▶', '⬇'],
  web: ['✎', '◧', '▦', '⇲', '◉', '⇪'],
  video: ['✦', '▤', '◩', '▶', '✂', '⬇'],
  audio: ['✦', '♫', '◖', '≋', '◎', '⬇'],
  character: ['✦', '◐', '☺', '⟳', '♪', '⬇'],
  threeD: ['✦', '⬢', '◈', '☀', '⟳', '⬇'],
};

function Scene({ w, near, rtl, on }: { w: WorldDef; near: boolean; rtl: boolean; on: boolean }) {
  if (w.key === 'game') return <GameReel active={near && on} />;
  if (!near) return null;
  switch (w.key) {
    case 'web': return <CityLife variant="neon" />;
    case 'threeD': return <CityLife variant="wire" />;
    case 'video': return <KaijuScene rtl={rtl} />;
    case 'audio': return <AudioStudioScene />;
    case 'character': return <RobotAssembly />;
    default: return null;
  }
}

/**
 * Homepage worlds (owner, 2026-12-19): each world is a cinematic glass stage
 * that comes alive as it scrolls in — GAME plays real captures of games the builder made over the promo's S portal,
 * WEB and 3D are living cities (traffic, sky train, drones), VIDEO is an
 * original night-time creature shoot with the film slot, AUDIO a silent
 * studio timeline (stem lanes, playhead, track cards) under rock/DJ stage lights, CHARACTER a robot assembling wireframe → mesh → textured, centred on its
 * turning platform with a live HUD (personality radar, emotions, voice).
 * The features orbit a turning glass platform as chips. Scroll drives a
 * subtle zoom/parallax per stage; the centred stage picks its soft score
 * (muted until the visitor turns sound on).
 */
export function WorldStage({ motion, onEnter }: { motion: boolean; onEnter: (w: WorldDef) => void }) {
  const { t, i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const num = (n: number) => (rtl ? n.toLocaleString('fa-IR') : String(n));
  const panelRefs = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(-1);
  const [near, setNear] = useState<boolean[]>(() => WORLDS.map(() => false));

  /* Scroll → per-panel progress (--wp) and the centred world. */
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const vh = window.innerHeight || 800;
      const progress = panelRefs.current.map((el) => {
        if (!el) return -1;
        const r = el.getBoundingClientRect();
        const p = panelProgress(r.top, r.height, vh);
        if (motion) el.style.setProperty('--wp', p.toFixed(4));
        return p;
      });
      setActive(activePanel(progress));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
      cancelAnimationFrame(raf);
    };
  }, [motion]);

  /* Mount a world's living scene once it comes within a viewport of the screen (then keep it). */
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const i = panelRefs.current.indexOf(e.target as HTMLElement);
        if (i >= 0) setNear((prev) => (prev[i] ? prev : prev.map((v, j) => (j === i ? true : v))));
      }
    }, { rootMargin: '60% 0px 60% 0px' });
    panelRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  /* The centred world chooses the soft score; between worlds the home score plays. */
  useEffect(() => {
    sfx.setAmbience(active >= 0 ? musicForWorld(WORLDS[active].key) : 'space');
  }, [active]);

  return (
    <div className={`ws ${motion ? 'is-motion' : 'is-still'}`} data-testid="world-stage">
      {WORLDS.map((w, i) => {
        const steps = t(`cine.worlds.${w.key}.steps`, { returnObjects: true });
        const items = Array.isArray(steps) ? (steps as string[]).slice(0, 6) : [];
        const title = t(`cine.worlds.${w.key}.title`);
        const on = active === i;
        return (
          <article
            key={w.key}
            id={`world-${w.key}`}
            ref={(el) => { panelRefs.current[i] = el; }}
            className={`ws-panel ws-${w.key} ${on ? 'is-on' : ''} ${i % 2 ? 'is-flip' : ''}`}
            style={{ ['--wc' as string]: w.color, ['--wa' as string]: w.accent }}
            aria-labelledby={`ws-title-${w.key}`}
            data-testid={`world-panel-${w.key}`}
          >
            <div className="ws-scene glass-frame">
              <img className="ws-backdrop" src={w.scene} alt="" loading="lazy" decoding="async" draggable={false} aria-hidden="true" />
              <span className="ws-shade" aria-hidden="true" />
              <div className="ws-live">
                <Suspense fallback={null}>
                  <Scene w={w} near={near[i]} rtl={rtl} on={motion && on} />
                </Suspense>
              </div>
              <span className="ws-scan" aria-hidden="true" />
              <span className="ws-glint" aria-hidden="true" />
            </div>

            <div className="ws-copy">
              <span className="ws-eyebrow">
                <img src={w.planetSmall} alt="" width={30} height={30} loading="lazy" aria-hidden="true" />
                <span>{t('stage.worldOf', { n: num(i + 1), total: num(WORLDS.length) })}</span>
                {w.plus && <span className="ws-plus">{t('cine.worlds.plusBadge')}</span>}
              </span>
              <h3 id={`ws-title-${w.key}`} className="ws-title">{title}</h3>
              <p className="ws-tagline">{t(`glass.worlds.items.${w.key}`)}</p>
              <FeatureOrbit
                items={items}
                glyphs={FEATURE_GLYPHS[w.key]}
                active={motion && on}
                rtl={rtl}
                label={t('cine.worlds.stepsLabel', { world: title })}
              >
                {w.key === 'video'
                  ? <FilmSlot active={on} />
                  : <img className="fo-holo" src={w.planetSmall} alt="" loading="lazy" decoding="async" draggable={false} aria-hidden="true" />}
              </FeatureOrbit>
              <button type="button" className="ws-go" onClick={() => onEnter(w)}>
                <span>{t(`cine.worlds.${w.key}.enter`)}</span>
                <Icon name="chevron" size={15} className="gl-flip" />
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export default WorldStage;
