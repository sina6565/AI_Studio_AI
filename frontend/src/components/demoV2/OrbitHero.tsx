import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldDef } from '../cinematic/worlds';
import { BRAND } from '../../brand/logo';
import { orbitPoint } from '../glass/orbit';
import { HOME_ORBIT_LAP_SECONDS, HOME_ORBIT_TILT } from './demoV2';
import './demoV2.css';

/**
 * Home universe (promo v2 "IT'S AN ECOSYSTEM" scene, calmer): the golden core
 * with the official chrome S at the centre and the six worlds turning around
 * it on thin elliptical orbit lines over the navy starfield.
 *
 * Light by design: plain <img>s and one rAF loop writing six transforms (no
 * WebGL, no filters on phones). It pauses off-screen, while the tab is hidden
 * and while a planet is hovered or focused; it stands still for reduced motion.
 * `lite` (phones, Data Saver, low-end CPUs) drops blur and halo motion and
 * updates at ~30 fps. A tap on a planet opens that world's page.
 */
export const OrbitHero: React.FC<{
  rtl: boolean;
  reduced: boolean;
  lite: boolean;
  onWorld: (w: WorldDef) => void;
}> = ({ rtl, reduced, lite, onWorld }) => {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const planets = useRef<(HTMLButtonElement | null)[]>([]);
  const held = useRef(false);
  const [rx, setRx] = useState(380);
  const [chosen, setChosen] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    // Phones keep room for the planet names at the ends of the ring.
    const measure = () => setRx(Math.max(120, (el.clientWidth / 2) * (el.clientWidth < 560 ? 0.74 : 0.84)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const place = (time: number) => {
      planets.current.forEach((el, i) => {
        if (!el) return;
        const p = orbitPoint(i, WORLDS.length, time, rx, rtl, HOME_ORBIT_TILT, HOME_ORBIT_LAP_SECONDS);
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${p.scale.toFixed(3)})`;
        el.style.zIndex = p.depth < 0 ? '1' : '4';
        el.style.setProperty('--light', p.light.toFixed(3));
        if (!lite) el.style.setProperty('--blur', `${(p.blur * 0.6).toFixed(2)}px`);
        el.dataset.far = p.depth < -0.2 && Math.abs(p.x) < rx * 0.42 ? 'true' : 'false';
      });
    };
    place(0);
    if (reduced) return undefined;
    let raf = 0;
    let onScreen = true;
    let elapsed = 0;
    let last = performance.now();
    let skip = false;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (onScreen && !document.hidden && !held.current) {
        elapsed += dt;
        // Lite: every other frame is enough for a 96 s lap.
        skip = lite ? !skip : false;
        if (!skip) place(elapsed);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined' && box.current) {
      io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
      io.observe(box.current);
    }
    return () => { cancelAnimationFrame(raf); io?.disconnect(); };
  }, [rx, rtl, reduced, lite]);

  const ry = rx * HOME_ORBIT_TILT;
  const choose = (w: WorldDef) => {
    if (chosen) return;
    if (reduced) { onWorld(w); return; }
    held.current = true;
    setChosen(w.key);
    window.setTimeout(() => onWorld(w), 420);
  };

  const ellipse = (k: number, cls: string) => (
    <ellipse className={cls} cx="0" cy="0" rx={rx * k} ry={ry * k} fill="none" vectorEffect="non-scaling-stroke" />
  );

  return (
    <div
      className={`v2-orbit ${lite ? 'is-lite' : ''} ${reduced ? 'is-still' : ''} ${chosen ? 'is-choosing' : ''}`}
      ref={box}
      style={{ ['--rx' as string]: `${rx}px` }}
      data-testid="home-orbit"
      onPointerLeave={() => { if (!chosen) held.current = false; }}
    >
      <svg className="v2-orbit-lines" viewBox={`${-rx - 6} ${-ry - 6} ${rx * 2 + 12} ${ry * 2 + 12}`} aria-hidden="true" focusable="false">
        {ellipse(1, 'v2-line')}
        {ellipse(0.72, 'v2-line is-faint')}
        <line className="v2-line is-faint" x1={-rx} y1="0" x2={rx} y2="0" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="v2-core" aria-hidden="true">
        <span className="v2-core-halo" />
        <img
          className="v2-core-planet"
          src={BRAND.corePlanetSmall}
          srcSet={`${BRAND.corePlanetSmall} 480w, ${BRAND.corePlanet} 880w`}
          sizes="(max-width: 760px) 42vw, 300px"
          alt=""
          width={480}
          height={480}
          draggable={false}
          {...{ fetchpriority: 'high' }}
        />
        <img
          className="v2-core-s"
          src={BRAND.sEmblemSmall}
          srcSet={`${BRAND.sEmblemSmall} ${BRAND.sEmblemWidths[0]}w, ${BRAND.sEmblem} ${BRAND.sEmblemWidths[1]}w`}
          sizes="(max-width: 760px) 26vw, 190px"
          alt=""
          width={BRAND.sEmblemWidths[0]}
          height={256}
          draggable={false}
        />
      </div>
      {WORLDS.map((w, i) => (
        <button
          key={w.key}
          type="button"
          ref={(el) => { planets.current[i] = el; }}
          className={`v2-planet ${chosen === w.key ? 'is-chosen' : ''}`}
          style={{ ['--wc' as string]: w.color, ['--size' as string]: `${Math.round(rx * (rx < 220 ? 0.36 : 0.32))}px` }}
          data-world={w.key}
          onClick={() => choose(w)}
          onPointerEnter={() => { held.current = true; }}
          onFocus={() => { held.current = true; }}
          onBlur={() => { if (!chosen) held.current = false; }}
          aria-label={t('glass.hero.flyTo', { world: t(`cine.worlds.${w.key}.title`) })}
          data-testid={`orbit-planet-${w.key}`}
        >
          <img src={w.planetSmall} alt="" width={384} height={384} loading="eager" decoding="async" draggable={false} />
          <span className="v2-planet-label">{t(`cine.planets.${w.key}`)}</span>
        </button>
      ))}
    </div>
  );
};

export default OrbitHero;
