import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';

/**
 * SINA mobile motion tokens (2026-12-25), the same springs as the web (frontend/src/motion):
 * snappy (stiffness 260, damping 20) for presses and pop-ins, soft (170 / 26) for screens and
 * cards. Everything runs on the native driver; with reduce motion the values jump to rest.
 */
export const SPRING_SNAPPY = { stiffness: 260, damping: 20, mass: 1 } as const;
export const SPRING_SOFT = { stiffness: 170, damping: 26, mass: 1 } as const;
export const STAGGER_MS = 70;
export const STAGGER_CAP_MS = 560;
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

export function staggerDelay(i: number, step = STAGGER_MS, cap = STAGGER_CAP_MS): number {
  return Math.min(cap, Math.max(0, i) * step);
}

/**
 * Staggered entrance for `count` items: returns one Animated.Value (0 → 1) per item. Starts when
 * `run` becomes true; with `allowed` false every value is set to 1 at once (reduce motion).
 */
export function useStaggeredEntrance(count: number, run: boolean, allowed: boolean): Animated.Value[] {
  const [values] = useState(() => Array.from({ length: count }, () => new Animated.Value(0)));
  useEffect(() => {
    if (!run) return undefined;
    if (!allowed) {
      values.forEach((v) => v.setValue(1));
      return undefined;
    }
    const anims = values.map((v, i) =>
      Animated.sequence([
        Animated.delay(staggerDelay(i)),
        Animated.spring(v, { toValue: 1, ...SPRING_SNAPPY, useNativeDriver: true }),
      ]),
    );
    const all = Animated.parallel(anims);
    all.start();
    return () => all.stop();
  }, [run, allowed, values]);
  return values;
}

/** Rise + fade + slight scale for an entrance value. */
export function entranceStyle(v: Animated.Value, distance = 22) {
  return {
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [
      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
      { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    ],
  };
}

/** Spring squash for a pressable: call `in` on press-in and `out` on press-out. */
export function pressSpring(v: Animated.Value, allowed: boolean) {
  return {
    in: () => { if (allowed) Animated.spring(v, { toValue: 0.955, ...SPRING_SNAPPY, useNativeDriver: true }).start(); },
    out: () => { if (allowed) Animated.spring(v, { toValue: 1, ...SPRING_SNAPPY, useNativeDriver: true }).start(); },
  };
}
