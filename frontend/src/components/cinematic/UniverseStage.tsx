import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldDef } from './worlds';
import { CORE_D, spotOf } from './universe';
import { BRAND } from '../../brand/logo';

/**
 * The hero universe as painted art: the gold film negatives with the glossy
 * black-chrome S between them (v3: the core planet is gone),
 * glowing gold orbit rings, and the six illustrated planets around it.
 * Everything is laid out in R units around the core centre (0, 0); the parent
 * moves the whole system with one CSS transform (the camera).
 */
export interface UniverseStageProps {
  /** Px per R unit. */
  R: number;
  rtl: boolean;
  /** Use the 384 px art (phones, static mode). */
  small?: boolean;
  onPlanet?: (w: WorldDef, i: number) => void;
  /** Planet buttons are focusable only where they lead somewhere. */
  interactive?: boolean;
}

const RINGS = [
  { rx: 3.15, ry: 0.98, rot: -9, w: 0.035, o: 0.95, speed: 26 },
  { rx: 2.35, ry: 0.72, rot: -13, w: 0.022, o: 0.7, speed: 34 },
  { rx: 3.7, ry: 1.25, rot: -6, w: 0.014, o: 0.45, speed: 46 },
];

function ringPath(rx: number, ry: number, half: 'back' | 'front'): string {
  // Upper half (behind the core) or lower half (in front of it).
  return half === 'back' ? `M ${-rx} 0 A ${rx} ${ry} 0 0 1 ${rx} 0` : `M ${rx} 0 A ${rx} ${ry} 0 0 1 ${-rx} 0`;
}

function Rings({ half, rtl }: { half: 'back' | 'front'; rtl: boolean }) {
  return (
    <svg className={`uv-rings uv-rings-${half}`} viewBox="-4 -2 8 4" aria-hidden="true" style={rtl ? { transform: 'scaleX(-1)' } : undefined}>
      <defs>
        <linearGradient id={`uvg-${half}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ff8a1a" stopOpacity="0.15" />
          <stop offset="0.35" stopColor="#ffd36b" />
          <stop offset="0.6" stopColor="#fff2c4" />
          <stop offset="1" stopColor="#ff9a2e" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      {RINGS.map((r) => (
        <g key={r.rx} transform={`rotate(${r.rot})`} opacity={r.o}>
          <path d={ringPath(r.rx, r.ry, half)} stroke="#ffae3a" strokeOpacity={0.22} strokeWidth={r.w * 5} fill="none" />
          <path d={ringPath(r.rx, r.ry, half)} stroke={`url(#uvg-${half})`} strokeWidth={r.w} fill="none" />
          <path
            className="uv-ring-spark"
            d={ringPath(r.rx, r.ry, half)}
            stroke="#fff6dc"
            strokeOpacity={0.75}
            strokeWidth={r.w * 1.6}
            strokeLinecap="round"
            fill="none"
            pathLength={100}
            strokeDasharray="0.8 24"
            style={{ animationDuration: `${r.speed}s` }}
          />
        </g>
      ))}
    </svg>
  );
}

export const UniverseStage = forwardRef<HTMLDivElement, UniverseStageProps>(function UniverseStage(
  { R, rtl, small = false, onPlanet, interactive = true },
  ref,
) {
  const { t } = useTranslation();
  const core = CORE_D * R;
  return (
    <div className="uv-system" ref={ref} style={{ ['--R' as string]: `${R}px` }}>
      <div className="uv-rings-wrap" style={{ width: 8 * R, height: 4 * R, left: -4 * R, top: -2 * R }}>
        <Rings half="back" rtl={rtl} />
      </div>
      <div className="uv-core uv-core-v3" style={{ width: core, height: core, left: -core / 2, top: -core / 2 }}>
        <span className="uv-core-glow" aria-hidden="true" />
        {/* v3 (owner, 2026-12-18): no planet — only the gold film negatives, with the glossy black-chrome S between them. */}
        <img className="uv-film" src={small ? BRAND.filmstripSmall : BRAND.filmstrip} alt="" draggable={false} decoding="async" {...{ fetchpriority: 'high' }} />
        <span className="uv-chrome" aria-hidden="true">
          <img className="uv-chrome-s" src={small ? BRAND.chromeSSmall : BRAND.chromeS} alt="" draggable={false} decoding="async" />
          <span className="uv-chrome-shine" style={{ ['--mask' as string]: `url(${BRAND.chromeSSmall})` }} />
        </span>
        <span className="uv-core-word" dir="ltr" aria-hidden="true">
          SINA<small>AI STUDIO</small>
        </span>
      </div>
      <div className="uv-rings-wrap" style={{ width: 8 * R, height: 4 * R, left: -4 * R, top: -2 * R }}>
        <Rings half="front" rtl={rtl} />
      </div>
      {WORLDS.map((w, i) => {
        const s = spotOf(w.key, rtl);
        const d = s.d * R;
        const label = t(`cine.planets.${w.key}`);
        return (
          <button
            key={w.key}
            type="button"
            className={`uv-planet uv-planet-${w.key}`}
            style={{ left: s.x * R - d / 2, top: s.y * R - d / 2, width: d, height: d, ['--wc' as string]: w.color, ['--bob' as string]: `${(i % 3) * 1.3}s` }}
            onClick={() => onPlanet?.(w, i)}
            tabIndex={interactive ? 0 : -1}
            aria-label={t('cine.worlds.flyTo', { world: t(`cine.worlds.${w.key}.title`) })}
          >
            <span className="uv-planet-glow" aria-hidden="true" />
            <img src={small ? w.planetSmall : w.planet} alt="" draggable={false} decoding="async" />
            <span className="uv-planet-label">{label}</span>
          </button>
        );
      })}
    </div>
  );
});

export default UniverseStage;
