import { useEffect, useRef } from 'react';
import { noCanvas } from './canvasLoop';

/**
 * CHARACTER world: the heroine stands on a rotating holo-turntable and turns
 * with it. The turn is an 8-view turnaround sprite (front → ¾ → profile →
 * back …, painted for the project; see docs/SOUND_DESIGN.md §art) crossfaded
 * in sync with the platform's angle. She stands low enough that her head is
 * always inside the frame.
 */
export const TURN_FRAMES = 8;
export const TURN_PERIOD = 9.6;

/** Sprite frames to show for an angle in degrees, and how far to blend into the next one. */
export function turnFrame(deg: number, frames = TURN_FRAMES): { a: number; b: number; mix: number } {
  const step = 360 / frames;
  const d = ((deg % 360) + 360) % 360;
  const a = Math.floor(d / step) % frames;
  const f = (d - a * step) / step;
  // Hold each view, blend only in the last 35 % of its slot.
  const k = Math.max(0, (f - 0.65) / 0.35);
  const mix = k * k * (3 - 2 * k);
  return { a, b: (a + 1) % frames, mix };
}

export function CharacterTurntable({ small = false, inline = false, rtl = false }: { small?: boolean; inline?: boolean; rtl?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const aRef = useRef<HTMLSpanElement>(null);
  const bRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || noCanvas()) return undefined;
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paint = (deg: number) => {
      const { a, b, mix } = turnFrame(deg);
      root.style.setProperty('--turn', `${deg.toFixed(1)}deg`);
      if (aRef.current) {
        aRef.current.style.backgroundPositionX = `${(a / (TURN_FRAMES - 1)) * 100}%`;
        aRef.current.style.opacity = String(1 - mix);
      }
      if (bRef.current) {
        bRef.current.style.backgroundPositionX = `${(b / (TURN_FRAMES - 1)) * 100}%`;
        bRef.current.style.opacity = String(mix);
      }
    };
    if (reduced) {
      paint(0);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      if (!root.closest('[data-visible="false"]')) paint((((now - t0) / 1000) / TURN_PERIOD) * 360);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const sprite = small ? '/brand/universe/character-turntable-sm.webp' : '/brand/universe/character-turntable.webp';
  return (
    <div ref={rootRef} className={`ct ${inline ? 'is-inline' : 'is-staged'} ${rtl ? 'is-rtl' : ''}`} aria-hidden="true" style={{ ['--sprite' as string]: `url(${sprite})` }}>
      <div className="ct-figure">
        <span ref={aRef} className="ct-view" />
        <span ref={bRef} className="ct-view ct-view-b" />
        <span className="ct-scan" />
      </div>
      <div className="ct-table">
        <span className="ct-disc" />
        <span className="ct-ring ct-ring-1" />
        <span className="ct-ring ct-ring-2" />
        <span className="ct-beam" />
      </div>
    </div>
  );
}

export default CharacterTurntable;
