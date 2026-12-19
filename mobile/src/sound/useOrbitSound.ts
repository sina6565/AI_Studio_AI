import { useEffect } from 'react';
import { sound } from './sounds';

/**
 * A soft orbit-pass whoosh now and then while something turns on screen
 * (owner, 2026-12-19: "soft whoosh on planet rotation / orbit spin").
 * Silent unless the user turned sound on; the engine also keeps at least
 * ORBIT_GAP_MS between two passes, so it never becomes a pattern you notice.
 */
export function useOrbitSound(active: boolean, everyMs: number): void {
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => {
      sound.play('orbit');
    }, everyMs);
    return () => clearInterval(id);
  }, [active, everyMs]);
}
