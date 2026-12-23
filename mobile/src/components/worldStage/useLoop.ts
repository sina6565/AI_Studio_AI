import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';

/**
 * A 0→1 value that loops linearly on the native driver while `active`, and
 * freezes where it is when `active` turns false (screen unfocused, app in the
 * background, reduce motion). `start` sets the still frame shown when motion
 * never ran.
 */
export function useLoop(duration: number, active: boolean, start = 0): Animated.Value {
  const [value] = useState(() => new Animated.Value(start));
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    let current: Animated.CompositeAnimation | null = null;
    const run = (from: number) => {
      current = Animated.timing(value, {
        toValue: 1,
        duration: Math.max(16, (1 - from) * duration),
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      });
      current.start(({ finished }) => {
        if (finished && !cancelled) {
          value.setValue(0);
          run(0);
        }
      });
    };
    value.stopAnimation((v) => {
      if (!cancelled) run(typeof v === 'number' && v < 1 ? v : 0);
    });
    return () => {
      cancelled = true;
      current?.stop();
    };
  }, [active, duration, value]);
  return value;
}

/** Sample points of one turn, for interpolating sin/cos on the native driver. */
export const TURN_SAMPLES = 24;
export const TURN_IN = Array.from({ length: TURN_SAMPLES + 1 }, (_, i) => i / TURN_SAMPLES);
export const SIN_OUT = TURN_IN.map((v) => Math.sin(v * Math.PI * 2));
export const COS_OUT = TURN_IN.map((v) => Math.cos(v * Math.PI * 2));

/** Phase-shifted copy of a loop value (wraps at 1). */
export function phased(t: Animated.Value, offset: number) {
  return Animated.modulo(Animated.add(t, offset), 1);
}
