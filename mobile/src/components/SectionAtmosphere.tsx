import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import { particleSeeds, type Weather } from '../worldFx';

/**
 * A section's or world's weather: embers rise, data falls, film dust drifts,
 * rings pulse, bokeh floats, wire cubes climb. Plain Animated views on the
 * native driver, a dozen at most; nothing renders when motion is reduced or
 * the app is backgrounded.
 */
export interface SectionAtmosphereProps {
  weather: Weather;
  color: string;
  light: string;
  height: number;
  /** 0..1 overall opacity (sections are quieter than worlds). */
  intensity?: number;
  seed?: number;
  count?: number;
  testID?: string;
}

export default function SectionAtmosphere({ weather, color, light, height, intensity = 1, seed = 7, count, testID }: SectionAtmosphereProps) {
  const motion = useMotionAllowed();
  const seeds = useMemo(() => particleSeeds(count ?? (weather === 'waves' ? 4 : 12), seed), [count, seed, weather]);
  const [t] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!motion) return undefined;
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [motion, t]);

  if (!motion) return null;
  const rising = weather === 'embers' || weather === 'bokeh' || weather === 'voxels';
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: intensity }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={testID ?? `weather-${weather}`}>
      {seeds.map((p, i) => {
        const phase = Animated.modulo(Animated.add(t, p.delay), 1);
        if (weather === 'waves') {
          const scale = phase.interpolate({ inputRange: [0, 1], outputRange: [0.2, 2.6] });
          const opacity = phase.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.55, 0] });
          return <Animated.View key={i} style={[styles.ring, { borderColor: light, top: height * 0.38, opacity, transform: [{ scale }] }]} />;
        }
        const size = weather === 'bokeh' ? 14 + p.size * 26 : weather === 'voxels' ? 8 + p.size * 10 : weather === 'datarain' ? 2 : 2 + p.size * 4;
        const travel = rising ? [height + 20, -40] : [-40, height + 20];
        const translateY = phase.interpolate({ inputRange: [0, 1], outputRange: travel });
        const peak = weather === 'bokeh' ? 0.35 : 0.9;
        const opacity = phase.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, peak, peak, 0] });
        const style = weather === 'datarain'
          ? { width: 2, height: 22 + p.size * 30, backgroundColor: light }
          : weather === 'voxels'
            ? { width: size, height: size, borderWidth: 1, borderColor: light, transform: [{ translateY }, { rotate: `${Math.round(p.size * 90)}deg` }] }
            : { width: size, height: size, borderRadius: size / 2, backgroundColor: i % 3 === 0 ? light : color };
        return (
          <Animated.View
            key={i}
            style={[styles.p, { left: `${Math.round(p.x * 96)}%`, opacity, shadowColor: color }, style, weather === 'voxels' ? null : { transform: [{ translateY }] }]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  p: { position: 'absolute', top: 0, shadowOpacity: 0.9, shadowRadius: 6 },
  ring: { position: 'absolute', alignSelf: 'center', width: 160, height: 160, borderRadius: 80, borderWidth: 1.5 },
});
