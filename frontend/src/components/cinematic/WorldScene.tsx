import React, { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorldDef } from './worlds';
import Icon from '../brand/Icons';
import { WORLD_FX } from './fx/worldFx';
import { WorldLife } from './scenes/WorldLife';
import GameReel from './scenes/GameReel';
import CharacterTurntable from './scenes/CharacterTurntable';

/**
 * One world the camera enters: its painted scene fills the screen and the
 * six steps live inside it as glowing waypoints along a path of light — a
 * route through the world, never a list of cards.
 */
export interface WorldSceneProps {
  world: WorldDef;
  index: number;
  mode: 'cinematic' | 'static';
  /** Load the scene art (cinematic mode mounts it only near the camera). */
  load?: boolean;
  /** Tall (phones): steps climb a zig-zag path under the copy. */
  tall?: boolean;
  onEnter: (w: WorldDef) => void;
}

/**
 * The title assembles itself in the world's own motion style (fx.css). Latin
 * titles split per letter; Persian splits per word so letters keep joining.
 */
function SplitTitle({ text, rtl }: { text: string; rtl: boolean }) {
  const words = text.split(/\s+/).filter(Boolean);
  let n = 0;
  return (
    <span className="uw-title-split" aria-hidden="true">
      {words.map((word, wi) => {
        const letters = rtl ? [word] : Array.from(word);
        return (
          <React.Fragment key={wi}>
            {wi > 0 && <span className="uw-ch-space">{' '}</span>}
            <span className="uw-word">
              {letters.map((ch, k) => {
                const ci = n;
                n += 1;
                return (
                  <span key={k} className="uw-ch" style={{ ['--ci' as string]: ci }}>
                    {ch}
                  </span>
                );
              })}
            </span>
          </React.Fragment>
        );
      })}
    </span>
  );
}

/** v3: the steps are joined by a straight zig-zag (drawn dotted and marching in CSS). */
export function zigzagD(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
}

const WorldScene = forwardRef<HTMLElement, WorldSceneProps>(function WorldScene({ world, index, mode, load = true, tall = false, onEnter }, ref) {
  const { t, i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const raw = t(`cine.worlds.${world.key}.steps`, { returnObjects: true });
  const steps = Array.isArray(raw) ? (raw as string[]) : [];
  const base: [number, number][] = tall ? world.path.map((_, k) => [k % 2 === 0 ? 30 : 70, 8 + k * 16.8]) : world.path;
  const pts = base.map(([x, y]) => [rtl ? 100 - x : x, y] as [number, number]);
  const num = (n: number) => (rtl ? n.toLocaleString('fa-IR') : String(n).padStart(2, '0'));
  const titleId = `world-${world.key}-title`;
  const fx = WORLD_FX[world.key];
  const title = t(`cine.worlds.${world.key}.title`);
  return (
    <section
      ref={ref}
      id={`world-${world.key}`}
      className={`uw uw-${mode} uw-${world.key} uw-motion-${fx.motion} ${tall ? 'is-tall' : 'is-wide'}`}
      data-visible={mode === 'static' ? 'true' : 'false'}
      aria-labelledby={titleId}
      style={{ ['--wc' as string]: world.color, ['--wa' as string]: world.accent, ['--g0' as string]: fx.grade[0], ['--g1' as string]: fx.grade[1], ['--lit' as string]: 0 }}
    >
      <div className="uw-scene" aria-hidden="true">
        {load && (
          <picture>
            <source media="(max-aspect-ratio: 4/5)" srcSet={world.sceneTall} />
            <img src={world.scene} alt="" decoding="async" loading={mode === 'static' ? 'lazy' : 'eager'} draggable={false} />
          </picture>
        )}
        <span className="uw-grade" />
        <span className="uw-decor" />
        <span className="uw-shade" />
      </div>
      {load && <WorldLife world={world.key} mode={mode} tall={tall} />}
      {mode === 'static' && (
        <div className="uw-portal" aria-hidden="true">
          <img src={world.planetSmall} alt="" loading="lazy" decoding="async" draggable={false} />
        </div>
      )}
      <div className="uw-copy">
        <span className="uw-kicker">
          <span className="uw-sector" dir="ltr">{fx.sector}</span>
          {t('cine.worlds.kicker')} {num(index + 1)} · {t(`cine.worldFx.${world.key}`)}
          {world.plus && <span className="uw-plus">{t('cine.worlds.plusBadge')}</span>}
        </span>
        <h2 id={titleId} aria-label={title}>
          <SplitTitle text={title} rtl={rtl} />
        </h2>
        <p>{t(`cine.worlds.${world.key}.tagline`)}</p>
        <div className="uw-actions">
          {world.live ? (
            <button type="button" className="cine-gold-btn uw-enter" onClick={() => onEnter(world)}>
              {t(`cine.worlds.${world.key}.enter`)}
              <Icon name="chevron" size={14} className="cine-flip-rtl" />
            </button>
          ) : (
            <button type="button" className="uw-enter uw-enter-soon" disabled aria-disabled="true">
              {t(`cine.worlds.${world.key}.enter`)}
              <span className="cine-soon">{t('cine.worlds.soon')}</span>
            </button>
          )}
        </div>
        {load && world.key === 'game' && <GameReel compact={tall} />}
        {load && tall && world.key === 'character' && <CharacterTurntable inline small rtl={rtl} />}
      </div>
      <div className="uw-route">
        <svg className="uw-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={zigzagD(pts)} className="uw-trail-glow" />
          <path d={zigzagD(pts)} className="uw-trail-base" />
          <path d={zigzagD(pts)} pathLength={100} className="uw-trail-lit" />
          <path d={zigzagD(pts)} className="uw-trail-march" />
        </svg>
        <ol className="uw-steps" aria-label={t('cine.worlds.stepsLabel', { world: t(`cine.worlds.${world.key}.title`) })}>
          {steps.map((s, k) => (
            <li
              key={s}
              className={`uw-step ${pts[k] && pts[k][0] > 60 ? 'is-end' : 'is-start'} ${k % 2 === 0 ? 'is-low' : 'is-high'}`}
              style={{ left: `${pts[k]?.[0] ?? 50}%`, top: `${pts[k]?.[1] ?? 50}%`, ['--k' as string]: k }}
            >
              <span className="uw-orb" aria-hidden="true">
                <span className="uw-orb-ring" />
                <span className="uw-orb-num">{num(k + 1)}</span>
              </span>
              <span className="uw-step-card">
                <small className="uw-step-code" dir="ltr" aria-hidden="true">STEP {String(k + 1).padStart(2, '0')}</small>
                <span className="uw-step-label">{s}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
});

export default WorldScene;
