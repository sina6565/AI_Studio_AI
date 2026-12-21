import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { WORLDS } from '../cinematic/worlds';
import { isOrbitEnterState, WORLD_ENTRY_MS } from '../glass/orbitFocus';
import './worldEntry.css';

const prefersReduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The other half of the home orbit's fly-in: a world opened from a planet on
 * the home starts with that planet filling the middle of the screen, which
 * then swells past the camera and dissolves into the world (~1 s). Mounted once
 * for the whole app, so every world page gets it without touching the page.
 * The router state is cleared afterwards, so a reload never replays it.
 */
export function WorldEntry() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as unknown;
  const key = isOrbitEnterState(state) ? state.orbitEnter : null;
  const world = key ? WORLDS.find((w) => w.key === key) : undefined;
  const [phase, setPhase] = useState<'in' | 'out' | null>(null);

  // Layout effect: the veil is up before the new page paints its first frame.
  useLayoutEffect(() => {
    if (!world) return undefined;
    if (prefersReduced()) {
      navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null });
      return undefined;
    }
    setPhase('in');
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPhase('out')));
    const done = window.setTimeout(() => {
      setPhase(null);
      navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null });
    }, WORLD_ENTRY_MS + 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(done);
    };
    // Runs once per navigation that carries the state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  if (!world || !phase) return null;
  return (
    <div className={`we is-${phase}`} style={{ ['--wc' as string]: world.color, ['--dur' as string]: `${WORLD_ENTRY_MS}ms` }} aria-hidden="true" data-testid="world-entry" data-world={world.key}>
      <span className="we-veil" />
      <span className="we-planet">
        <span className="we-glow" />
        <img src={world.planet} alt="" draggable={false} />
      </span>
    </div>
  );
}

export default WorldEntry;
