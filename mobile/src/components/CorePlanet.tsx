import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { COSMOS_ART, S_MARK_ASPECT } from '../cosmosArt';
import SoftGlow from './SoftGlow';

/**
 * The SINA core (owner, 2026-12-19): the golden core PLANET at the centre of
 * the universe, with the official black-chrome S (gold glow + film reel at its
 * centre) standing in the middle of it. No film-strip "negatives" anywhere.
 *
 * - The S floats a little and a soft gold glint sweeps it; both stop when
 *   `active` is false (screen unfocused, background, reduce motion).
 * - Purely decorative: the caller owns touch handling and labels.
 */
export default function CorePlanet({ diameter, active, testID = 'core-planet' }: { diameter: number; active: boolean; testID?: string }) {
  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 3600, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
        Animated.timing(float, { toValue: 0, duration: 3600, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, float]);

  const d = diameter;
  const sH = d * 0.78;
  const sW = sH * S_MARK_ASPECT;
  const lift = float.interpolate({ inputRange: [0, 1], outputRange: [d * 0.012, -d * 0.03] });
  const glow = float.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0.9] });

  return (
    <View pointerEvents="none" style={{ width: d, height: d }} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={COSMOS_ART.corePlanet} style={{ position: 'absolute', width: d, height: d }} resizeMode="contain" />
      {/* night side, so the S reads in front of a lit sphere */}
      <View style={[styles.shade, { width: d, height: d, borderRadius: d / 2 }]} />
      <Animated.View style={{ position: 'absolute', left: d / 2 - d * 0.42, top: d / 2 - d * 0.42, opacity: glow }}>
        <SoftGlow diameter={d * 0.84} color="#FFC861" strength={0.55} rings={6} />
      </Animated.View>
      <Animated.View
        testID={`${testID}-s`}
        style={{ position: 'absolute', width: sW, height: sH, left: (d - sW) / 2, top: (d - sH) / 2 - d * 0.02, transform: [{ translateY: lift }] }}
      >
        <Image source={COSMOS_ART.sMark} style={{ width: sW, height: sH }} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  shade: { position: 'absolute', left: 0, top: 0, backgroundColor: 'rgba(8, 5, 2, 0.28)' },
});
