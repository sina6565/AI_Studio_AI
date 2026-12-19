import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';

/**
 * A cinematic stills reel (mobile v2, owner 2026-12-19): each shot drifts in a
 * slow Ken Burns push (scale + pan) and crossfades into the next, like the
 * footage-first heroes of Runway / Luma. Used by the VIDEO world screen and as
 * the GAME reel's fallback where video can't play (web export, tests).
 *
 * Freezes on the current shot when `active` is false (reduce motion,
 * unfocused, background). `onShot` reports the shot on air.
 */
export interface ReelShot {
  source: ImageSourcePropType;
  /** Pan direction of the slow drift: -1 left, 1 right. */
  pan?: -1 | 1;
}

export const REEL_HOLD_MS = 4200;
export const REEL_FADE_MS = 1100;

export default function ShowcaseReel({
  shots,
  width,
  height,
  active,
  holdMs = REEL_HOLD_MS,
  onShot,
  testID = 'showcase-reel',
}: {
  shots: ReelShot[];
  width: number;
  height: number;
  active: boolean;
  holdMs?: number;
  onShot?: (index: number) => void;
  testID?: string;
}) {
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [fade] = useState(() => new Animated.Value(1));
  const [drift] = useState(() => new Animated.Value(0));
  const current = useRef(0);
  const onShotRef = useRef(onShot);
  useEffect(() => {
    onShotRef.current = onShot;
  }, [onShot]);

  // advance shots
  useEffect(() => {
    if (!active || shots.length < 2) return undefined;
    const id = setInterval(() => {
      const i = current.current;
      current.current = (i + 1) % shots.length;
      setPrev(i);
      setIndex(current.current);
    }, holdMs);
    return () => clearInterval(id);
  }, [active, holdMs, shots.length]);

  // crossfade + restart the drift on every new shot
  useEffect(() => {
    onShotRef.current?.(index);
    if (!active) {
      fade.setValue(1);
      return undefined;
    }
    fade.setValue(prev === null ? 1 : 0);
    drift.setValue(0);
    const a = Animated.timing(fade, { toValue: 1, duration: REEL_FADE_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const b = Animated.timing(drift, { toValue: 1, duration: holdMs + REEL_FADE_MS, easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, active]);

  const layer = (i: number, on: boolean) => {
    const shot = shots[i];
    const pan = shot.pan ?? (i % 2 ? -1 : 1);
    const scale = on ? drift.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.14] }) : 1.14;
    const tx = on ? drift.interpolate({ inputRange: [0, 1], outputRange: [0, pan * width * 0.035] }) : pan * width * 0.035;
    return (
      <Animated.View key={`${i}-${on ? 'on' : 'off'}`} style={[StyleSheet.absoluteFill, on ? { opacity: fade } : null]}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: tx }, { scale }] }]}>
          <Image source={shot.source} style={{ width, height }} resizeMode="cover" />
        </Animated.View>
      </Animated.View>
    );
  };

  if (!shots.length) return null;
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: '#000' }} testID={testID}>
      {prev !== null && prev !== index ? layer(prev, false) : null}
      {layer(index, true)}
    </View>
  );
}
