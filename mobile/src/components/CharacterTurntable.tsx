import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

/**
 * CHARACTER world (v3, same art and timing as the web): the heroine stands on
 * a holo-turntable and turns with it. The turn is an 8-view turnaround sprite
 * (1200×320, 150×320 per view) crossfaded in step with the platform angle.
 * She stands low in the hero so her head always stays inside the frame.
 * Still (front view) when motion is off.
 */
export const TURN_FRAMES = 8;
export const TURN_PERIOD = 9.6;
const SPRITE = require('../../assets/cosmos/character-turntable.webp');
const FRAME_ASPECT = 150 / 320;
const TICK_MS = 80;

/** Sprite frames to show for an angle in degrees, and how far to blend into the next one. */
export function turnFrame(deg: number, frames = TURN_FRAMES): { a: number; b: number; mix: number } {
  const step = 360 / frames;
  const d = ((deg % 360) + 360) % 360;
  const a = Math.floor(d / step) % frames;
  const f = (d - a * step) / step;
  const k = Math.max(0, (f - 0.65) / 0.35);
  const mix = k * k * (3 - 2 * k);
  return { a, b: (a + 1) % frames, mix };
}

export default function CharacterTurntable({ height, active, bare = false }: { height: number; active: boolean; /** No own disc: the caller draws the platform (World stage). */ bare?: boolean }) {
  const [deg, setDeg] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const t0 = Date.now();
    const id = setInterval(() => setDeg((((Date.now() - t0) / 1000) / TURN_PERIOD) * 360), TICK_MS);
    return () => clearInterval(id);
  }, [active]);
  const shown = active ? deg : 0;
  const { a, b, mix } = turnFrame(shown);
  const figH = height;
  const figW = figH * FRAME_ASPECT;
  const view = (frame: number, opacity: number, key: string) => (
    <View key={key} style={[styles.window, { width: figW, height: figH, opacity }]}>
      <Image source={SPRITE} style={{ width: figW * TURN_FRAMES, height: figH, transform: [{ translateX: -frame * figW }] }} resizeMode="stretch" />
    </View>
  );
  const discW = figW * 2.1;
  return (
    <View pointerEvents="none" style={[bare ? styles.bareRoot : styles.root, { width: discW, height: bare ? figH : figH + discW * 0.18 }]} testID="character-turntable" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bare ? null : <View style={[styles.disc, { width: discW, height: discW * 0.26, borderRadius: discW / 2 }]} />}
      {bare ? null : <View style={[styles.ring, { width: discW * 0.8, height: discW * 0.2, borderRadius: discW / 2, bottom: discW * 0.03, left: discW * 0.1, transform: [{ rotate: `${(shown * 0.5) % 360}deg` }, { scaleY: 1 }] }]} />}
      <View style={[styles.figure, { left: (discW - figW) / 2, bottom: bare ? 0 : discW * 0.1 }]}>
        {view(a, 1 - mix, 'a')}
        {view(b, mix, 'b')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', alignSelf: 'center', bottom: 24 },
  bareRoot: { position: 'relative', alignSelf: 'center' },
  window: { position: 'absolute', left: 0, bottom: 0, overflow: 'hidden' },
  figure: { position: 'absolute', width: 1, height: 1 },
  disc: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(120, 230, 255, 0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(159, 243, 255, 0.8)',
    shadowColor: '#56D9F5',
    shadowOpacity: 0.8,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  ring: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255, 95, 193, 0.6)', borderStyle: 'dashed' },
});
