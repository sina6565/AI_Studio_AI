import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldDef } from '../cinematic/worlds';
import { BRAND } from '../../brand/logo';
import { sfx } from '../cinematic/fx/sfx';
import { ORBIT_TILT, orbitPoint } from './orbit';
import { focusTarget, ORBIT_FADE_MS, ORBIT_FOCUS_EASE, ORBIT_FOCUS_MS, type Rect } from './orbitFocus';

interface Focus { world: WorldDef; from: Rect; phase: 'start' | 'go' | 'fade' }

/**
 * The tapped planet, lifted out of the ring into a fixed layer: it travels
 * slowly to the middle of the screen while everything behind it dims, then
 * fades as the world opens (the same beat as the mobile Home).
 */
function FocusLayer({ focus, label }: { focus: Focus; label: string }) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const tgt = focusTarget(focus.from, vw, vh);
  const moved = focus.phase !== 'start';
  const transform = moved
    ? `translate3d(${tgt.dx.toFixed(1)}px, ${tgt.dy.toFixed(1)}px, 0) scale(${(tgt.scale * (focus.phase === 'fade' ? 1.18 : 1)).toFixed(3)})`
    : 'translate3d(0, 0, 0) scale(1)';
  return createPortal(
    <div className={`gl-focus is-${focus.phase}`} style={{ ['--wc' as string]: focus.world.color, ['--dur' as string]: `${ORBIT_FOCUS_MS}ms`, ['--fade' as string]: `${ORBIT_FADE_MS}ms`, ['--ease' as string]: ORBIT_FOCUS_EASE }} data-testid="orbit-focus" role="status" aria-live="polite">
      <span className="gl-focus-dim" aria-hidden="true" />
      <span
        className="gl-focus-planet"
        aria-hidden="true"
        style={{ left: focus.from.left, top: focus.from.top, width: focus.from.width, height: focus.from.height, transform }}
      >
        <span className="gl-focus-glow" />
        <img src={focus.world.planet} alt="" draggable={false} />
      </span>
      <span className="gl-focus-label">{label}</span>
    </div>,
    document.body,
  );
}

/**
 * Hero art (landing v3): the golden core planet at the centre with the SINA
 * "S" emblem standing on it, and the six worlds orbiting on a tilted ring.
 * The far half of the ring and the far planets pass behind the core (smaller,
 * dimmer, slightly out of focus); the near half crosses in front. One rAF loop writes six transforms; it
 * pauses off-screen, and stands still for reduced motion or low-tier devices.
 */
export function GlassOrbit({ animate, rtl, onWorld, reduced = false }: {
  animate: boolean;
  rtl: boolean;
  /** Called when the visitor has chosen a world — after the planet's fly-in (at once with reduced motion). */
  onWorld: (w: WorldDef) => void;
  /** prefers-reduced-motion: no fly-in, the world opens at once. */
  reduced?: boolean;
}) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const planetRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [rx, setRx] = useState(480);
  const [focus, setFocus] = useState<Focus | null>(null);
  const frozen = useRef(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const choose = (w: WorldDef, i: number) => {
    if (frozen.current) return;
    const img = planetRefs.current[i]?.querySelector('img');
    const r = img?.getBoundingClientRect();
    if (reduced || !r || r.width < 2) {
      sfx.cue('transition');
      onWorld(w);
      return;
    }
    // Only the chosen planet moves; the ring stops where it is.
    frozen.current = true;
    sfx.cue('whoosh');
    setFocus({ world: w, from: { left: r.left, top: r.top, width: r.width, height: r.height }, phase: 'start' });
    // Two frames so the start position paints before the slow push begins.
    requestAnimationFrame(() => requestAnimationFrame(() => setFocus((f) => (f ? { ...f, phase: 'go' } : f))));
    timers.current.push(window.setTimeout(() => {
      sfx.cue('transition');
      setFocus((f) => (f ? { ...f, phase: 'fade' } : f));
    }, ORBIT_FOCUS_MS));
    timers.current.push(window.setTimeout(() => {
      onWorld(w);
      // If the page stays (e.g. the route is the same), give the ring back.
      timers.current.push(window.setTimeout(() => { frozen.current = false; setFocus(null); }, 600));
    }, ORBIT_FOCUS_MS + ORBIT_FADE_MS));
  };

  // Measured before the first paint (layout effect), so the core planet and its
  // halo never resize after they appear (Lighthouse CLS 0.36 → 0 on the hero).
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    // The box leaves room for the planets at the ends of the ring.
    const measure = () => setRx(Math.max(120, (el.clientWidth / 2) * 0.82));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const place = (time: number) => {
      planetRefs.current.forEach((el, i) => {
        if (!el) return;
        const p = orbitPoint(i, WORLDS.length, time, rx, rtl);
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${p.scale.toFixed(3)})`;
        el.style.zIndex = p.depth < 0 ? '1' : '4';
        el.style.setProperty('--blur', `${p.blur.toFixed(2)}px`);
        el.style.setProperty('--light', p.light.toFixed(3));
        el.dataset.far = p.depth < -0.15 ? 'true' : 'false';
        // Every world is named, as on the app — except one passing right behind the core.
        el.dataset.label = p.depth < -0.2 && Math.abs(p.x) < rx * 0.5 ? 'false' : 'true';
      });
    };
    place(0);
    if (!animate) return undefined;
    let raf = 0;
    let onScreen = true;
    let elapsed = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (onScreen && !document.hidden && !frozen.current) {
        elapsed += dt;
        place(elapsed);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined' && boxRef.current) {
      io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
      io.observe(boxRef.current);
    }
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
    };
  }, [animate, rx, rtl]);

  const ry = rx * ORBIT_TILT;
  const ring = (half: 'back' | 'front') => (
    <svg className={`gl-ring gl-ring-${half}`} viewBox={`${-rx - 4} ${-ry - 4} ${rx * 2 + 8} ${ry * 2 + 8}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`gl-ring-${half}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#ffcf7a" stopOpacity="0" />
          <stop offset=".25" stopColor="#ffcf7a" stopOpacity={half === 'front' ? '.95' : '.45'} />
          <stop offset=".5" stopColor="#fff3d6" stopOpacity={half === 'front' ? '1' : '.5'} />
          <stop offset=".75" stopColor="#7fd8ff" stopOpacity={half === 'front' ? '.8' : '.35'} />
          <stop offset="1" stopColor="#7fd8ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={half === 'back' ? `M ${-rx} 0 A ${rx} ${ry} 0 0 1 ${rx} 0` : `M ${-rx} 0 A ${rx} ${ry} 0 0 0 ${rx} 0`}
        fill="none"
        stroke={`url(#gl-ring-${half})`}
        strokeWidth={half === 'front' ? 2.2 : 1.4}
      />
      <path
        d={half === 'back' ? `M ${-rx * 0.86} ${-ry * 0.12} A ${rx * 0.88} ${ry * 0.88} 0 0 1 ${rx * 0.86} ${-ry * 0.12}` : `M ${-rx * 0.86} ${ry * 0.12} A ${rx * 0.88} ${ry * 0.88} 0 0 0 ${rx * 0.86} ${ry * 0.12}`}
        fill="none"
        stroke={`url(#gl-ring-${half})`}
        strokeWidth=".8"
        strokeDasharray="2 10"
        opacity=".7"
      />
    </svg>
  );

  return (
    <div className={`gl-orbit ${focus ? 'is-focusing' : ''}`} ref={boxRef} style={{ ['--rx' as string]: `${rx}px` }}>
      {ring('back')}
      <div className="gl-core" aria-hidden="true">
        <span className="gl-core-halo" />
        <span className="gl-core-planet">
          <img
            src={BRAND.corePlanet}
            srcSet={`${BRAND.corePlanetSmall} 480w, ${BRAND.corePlanet} 880w`}
            sizes="(max-width: 640px) 60vw, 380px"
            alt=""
            draggable={false}
            decoding="async"
            {...{ fetchpriority: 'high' }}
          />
          <span className="gl-core-shade" />
        </span>
      </div>
      {ring('front')}
      <div className="gl-emblem" aria-hidden="true">
        <span className="gl-emblem-shadow" />
        <span className="gl-emblem-float">
          <img
            className="gl-emblem-s"
            src={BRAND.sEmblem}
            srcSet={`${BRAND.sEmblemSmall} ${BRAND.sEmblemWidths[0]}w, ${BRAND.sEmblem} ${BRAND.sEmblemWidths[1]}w`}
            sizes="(max-width: 640px) 40vw, 260px"
            alt=""
            draggable={false}
            decoding="async"
            {...{ fetchpriority: 'high' }}
          />
          <span className="gl-emblem-glint" style={{ ['--mask' as string]: `url(${BRAND.sEmblemSmall})` }} />
        </span>
      </div>
      {WORLDS.map((w, i) => (
        <button
          key={w.key}
          type="button"
          className={`gl-planet ${focus?.world.key === w.key ? 'is-chosen' : ''}`}
          ref={(el) => { planetRefs.current[i] = el; }}
          data-world={w.key}
          style={{ ['--wc' as string]: w.color, ['--size' as string]: `${Math.round(rx * 0.4)}px` }}
          onClick={() => choose(w, i)}
          aria-label={t('glass.hero.flyTo', { world: t(`cine.worlds.${w.key}.title`) })}
        >
          <img src={w.planetSmall} alt="" draggable={false} loading="eager" />
          <span className="gl-planet-label">{t(`cine.planets.${w.key}`)}</span>
        </button>
      ))}
      {focus && <FocusLayer focus={focus} label={t('glass.hero.entering', { world: t(`cine.worlds.${focus.world.key}.title`) })} />}
    </div>
  );
}

export default GlassOrbit;
