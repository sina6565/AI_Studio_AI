import React, { Suspense, forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorldDef, WorldKey } from './worlds';
import { GameDemoOverlay } from './LandingParts';

const GameDiorama = React.lazy(() => import('./game/GameDiorama'));

/**
 * One world's content, living *inside* the world instead of on a card:
 * each theme lays its six steps out on its own diegetic structure —
 * a level path, holographic windows, a film strip, a waveform, a
 * constellation, or a blueprint lattice.
 */

type Pt = [number, number];
type Side = 't' | 'b' | 'l' | 'r';

interface Layout {
  desk: Pt[];
  mob: Pt[];
  deskSide: Side[];
  mobSide: Side[];
}

const ring = (cx: number, cy: number, rx: number, ry: number, degs: number[]): Pt[] =>
  degs.map((d) => [cx + rx * Math.cos((d * Math.PI) / 180), cy + ry * Math.sin((d * Math.PI) / 180)]);

const sideOut = (pts: Pt[], cx = 50, cy = 50): Side[] =>
  pts.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    if (Math.abs(dy) > Math.abs(dx) * 0.9) return dy < 0 ? 't' : 'b';
    return dx < 0 ? 'l' : 'r';
  });

const HEX = [-90, -30, 30, 90, 150, 210];
const STAR = [-150, -95, -35, 30, 95, 150];

const LAYOUTS: Record<WorldKey, Layout> = {
  // Checkpoints sit on the island itself (the 3D diorama re-projects them onto its pads).
  game: {
    desk: [[29, 70], [37, 46], [49, 66], [60, 50], [70, 60], [67, 24]],
    mob: [[22, 62], [36, 44], [50, 64], [64, 48], [80, 58], [70, 28]],
    deskSide: ['l', 'l', 'b', 'r', 'r', 'r'],
    mobSide: ['b', 't', 'b', 't', 'b', 't'],
  },
  web: {
    desk: [[13, 20], [32, 4], [70, 5], [89, 26], [12, 72], [87, 76]],
    mob: [[25, 46], [75, 46], [25, 66], [75, 66], [25, 86], [75, 86]],
    deskSide: ['t', 't', 't', 't', 't', 't'],
    mobSide: ['t', 't', 't', 't', 't', 't'],
  },
  video: {
    desk: [[11, 78], [27, 78], [43, 78], [59, 78], [75, 78], [91, 78]],
    mob: [[50, 36], [50, 48], [50, 60], [50, 72], [50, 84], [50, 96]],
    deskSide: ['t', 't', 't', 't', 't', 't'],
    mobSide: ['t', 't', 't', 't', 't', 't'],
  },
  audio: {
    desk: [[9, 62], [25, 40], [41, 68], [59, 40], [75, 64], [91, 44]],
    mob: [[33, 40], [67, 51], [33, 62], [67, 73], [33, 84], [67, 95]],
    deskSide: ['b', 't', 'b', 't', 'b', 't'],
    mobSide: ['l', 'r', 'l', 'r', 'l', 'r'],
  },
  character: (() => {
    const desk = ring(50, 49, 41, 37, STAR);
    // Phones: a tall zig-zag constellation so labels alternate sides and never collide.
    const mob: Pt[] = [[50, 5], [82, 22], [18, 39], [82, 57], [18, 74], [50, 92]];
    return { desk, mob, deskSide: sideOut(desk, 50, 49), mobSide: ['b', 'l', 'r', 'l', 'r', 't'] as Side[] };
  })(),
  threeD: (() => {
    const desk = ring(50, 50, 38, 40, HEX);
    const mob: Pt[] = [[50, 5], [82, 24], [80, 66], [50, 92], [20, 76], [18, 34]];
    return { desk, mob, deskSide: sideOut(desk), mobSide: ['b', 'l', 'l', 't', 'r', 'r'] as Side[] };
  })(),
};

const mirror = (pts: Pt[], rtl: boolean): Pt[] => (rtl ? pts.map(([x, y]) => [100 - x, y] as Pt) : pts);
const flipSide = (s: Side, rtl: boolean): Side => (!rtl ? s : s === 'l' ? 'r' : s === 'r' ? 'l' : s);

/** Smooth Catmull-Rom path through points (in a 0..100 viewBox). */
function smoothPath(pts: Pt[]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function Decor({ kind, pts, mob = false }: { kind: WorldKey; pts: Pt[]; mob?: boolean }) {
  const common = { vectorEffect: 'non-scaling-stroke' as const };
  if (kind === 'game') {
    const d = smoothPath(pts);
    return (
      <>
        <path d={d} className="ws-path-glow" {...common} />
        <path d={d} className="ws-path" {...common} />
      </>
    );
  }
  if (kind === 'web') {
    return (
      <>
        {pts.map(([x, y], i) => (
          <line key={i} x1={x} y1={y} x2={50} y2={50} className="ws-beam" {...common} />
        ))}
      </>
    );
  }
  if (kind === 'character') {
    return (
      <>
        <ellipse cx={50} cy={mob ? 52 : 49} rx={mob ? 34 : 41} ry={mob ? 43 : 37} className="ws-orbit" {...common} />
        <polyline points={(mob ? pts : [...pts, pts[0]]).map((p) => p.join(',')).join(' ')} className="ws-const" {...common} />
      </>
    );
  }
  if (kind === 'threeD') {
    return (
      <>
        {pts.map(([x, y], i) => (
          <line key={i} x1={x} y1={y} x2={50} y2={50} className="ws-wire" {...common} />
        ))}
        <polygon points={pts.map((p) => p.join(',')).join(' ')} className="ws-wire ws-wire-hex" {...common} />
      </>
    );
  }
  return null;
}

interface WorldSceneProps {
  world: WorldDef;
  index: number;
  onEnter: (world: WorldDef) => void;
  mode: 'cinematic' | 'static';
  style?: React.CSSProperties;
}

/** Mirrors the page's data-visible flag on a world section into React state. */
function useSectionVisible(el: HTMLElement | null, mode: 'cinematic' | 'static'): boolean {
  const [v, setV] = useState(false);
  useEffect(() => {
    if (!el || mode !== 'cinematic' || typeof MutationObserver === 'undefined') return;
    const read = () => setV(el.dataset.visible === 'true');
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ['data-visible'] });
    return () => mo.disconnect();
  }, [el, mode]);
  return v;
}

const WorldScene = forwardRef<HTMLElement, WorldSceneProps>(({ world, index, onEnter, mode, style }, ref) => {
  const { t, i18n } = useTranslation();
  const isGame = world.key === 'game';
  const [section, setSection] = useState<HTMLElement | null>(null);
  const setRefs = useCallback(
    (el: HTMLElement | null) => {
      setSection(el);
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLElement | null>).current = el;
    },
    [ref],
  );
  const visible = useSectionVisible(isGame ? section : null, mode);
  const [armed, setArmed] = useState(false);
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(false);
  const stepEls = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    if (visible) setArmed(true);
  }, [visible]);
  const onReady = useCallback(() => setReady(true), []);
  const narrow = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 899px)').matches;
  const rtl = i18n.language.startsWith('fa');
  const k = world.key;
  const stepsRaw = t(`cine.worlds.${k}.steps`, { returnObjects: true });
  const steps = Array.isArray(stepsRaw) ? (stepsRaw as string[]) : [];
  const other = i18n.getFixedT(rtl ? 'en' : 'fa');
  const layout = LAYOUTS[k];
  const desk = mirror(layout.desk, rtl);
  const mob = mirror(layout.mob, rtl);
  const num = (n: number) => (rtl ? n.toLocaleString('fa-IR') : String(n)).padStart(2, rtl ? '۰' : '0');

  return (
    <section
      ref={setRefs}
      className={`world-scene ws-${k} ws-${mode}${ready ? ' has-diorama' : ''}`}
      id={`world-${k}`}
      aria-labelledby={`world-${k}-title`}
      data-visible={mode === 'static' ? 'true' : 'false'}
      style={{ ['--wc' as string]: world.color, ['--wa' as string]: world.accent, ...style }}
    >
      <div className="ws-horizon" aria-hidden="true" />
      <header className="ws-head">
        <span className="ws-kicker">
          <span className="ws-kicker-num">{num(index + 1)}</span>
          {other(`cine.worlds.${k}.title`)}
        </span>
        <h2 className="ws-title" id={`world-${k}-title`}>{t(`cine.worlds.${k}.title`)}</h2>
        <p className="ws-tagline">{t(`cine.worlds.${k}.tagline`)}</p>
      </header>

      <div className="ws-stage">
        {isGame && <div className="ws-halo" aria-hidden="true" />}
        {isGame && mode === 'cinematic' && armed && (
          <Suspense fallback={null}>
            <GameDiorama stepEls={stepEls} active={visible} mobile={narrow} onReady={onReady} />
          </Suspense>
        )}
        {k === 'threeD' && <div className="ws-blueprint" aria-hidden="true" />}
        <img className="ws-island" src={world.island} alt="" loading="lazy" decoding="async" />
        {k === 'threeD' && (
          <svg className="ws-cube" viewBox="0 0 100 100" aria-hidden="true">
            <path d="M50 12 L84 30 L84 70 L50 88 L16 70 L16 30 Z M50 12 L50 52 M16 30 L50 52 L84 30 M50 52 L50 88" />
          </svg>
        )}
        <svg className="ws-decor ws-decor-desk" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <Decor kind={k} pts={desk} />
        </svg>
        <svg className="ws-decor ws-decor-mob" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <Decor kind={k} pts={mob} mob />
        </svg>

        {k === 'video' && (
          <div className="ws-film" aria-hidden="true">
            <div className="ws-film-track" />
          </div>
        )}
        {k === 'audio' && (
          <div className="ws-eq" aria-hidden="true">
            {Array.from({ length: 56 }, (_, i) => {
              const h = 0.22 + 0.78 * Math.abs(Math.sin(i * 0.37) * 0.6 + Math.sin(i * 0.11 + 1.3) * 0.4);
              return <span key={i} style={{ ['--h' as string]: h.toFixed(3), ['--d' as string]: `${(i % 9) * 0.11}s` }} />;
            })}
          </div>
        )}

        <ol className="ws-steps">
          {steps.map((label, i) => (
            <li
              key={label}
              ref={(el) => {
                stepEls.current[i] = el;
              }}
              className="ws-step"
              data-ds={flipSide(layout.deskSide[i], rtl)}
              data-ms={flipSide(layout.mobSide[i], rtl)}
              style={{
                ['--x' as string]: `${desk[i][0]}%`,
                ['--y' as string]: `${desk[i][1]}%`,
                ['--mx' as string]: `${mob[i][0]}%`,
                ['--my' as string]: `${mob[i][1]}%`,
                ['--i' as string]: i,
              }}
            >
              <span className="ws-node" aria-hidden="true">
                <span className="ws-node-num">{num(i + 1)}</span>
              </span>
              <span className="ws-label">
                <span className="visually-hidden">{t('cine.worlds.stepLabel')} {i + 1}: </span>
                {label}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="ws-enter-row">
        {isGame && (
          <button type="button" className="ws-build-game" onClick={() => setDemo(true)} aria-haspopup="dialog">
            <span className="ws-build-ic" aria-hidden="true">✦</span>
            <span>{t('cine.worlds.game.build')}</span>
            <span className="ws-build-tag">{t('cine.worlds.game.demoTag')}</span>
          </button>
        )}
        <button type="button" className={`ws-enter ws-enter-${k}`} onClick={() => onEnter(world)}>
          {k === 'game' && <span className="ws-hud-tag" aria-hidden="true">{t('cine.worlds.game.hud')}</span>}
          {k === 'web' && <span className="ws-url" aria-hidden="true">🔒 {t('cine.worlds.web.url')}</span>}
          {k === 'video' && <span className="ws-clap" aria-hidden="true" />}
          {k === 'audio' && <span className="ws-play" aria-hidden="true" />}
          {k === 'character' && <span className="ws-spark" aria-hidden="true">✦</span>}
          {k === 'threeD' && <span className="ws-hex" aria-hidden="true" />}
          <span className="ws-enter-text">{t(`cine.worlds.${k}.enter`)}</span>
          {k === 'video' && <span className="ws-take" aria-hidden="true">{t('cine.worlds.video.take')}</span>}
        </button>
      </div>
      {isGame && <GameDemoOverlay open={demo} onClose={() => setDemo(false)} />}
    </section>
  );
});

WorldScene.displayName = 'WorldScene';
export default WorldScene;
