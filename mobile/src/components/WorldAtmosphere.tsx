import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import { WORLD_FX, particleSeeds } from '../worldFx';
import type { WorldDef } from '../worlds';

/**
 * The world's weather over its scene: embers rise in GAME, data falls in WEB,
 * film dust drifts in VIDEO, rings pulse in AUDIO, bokeh floats in CHARACTER,
 * wire cubes climb in 3D. Plain Animated views on the native driver, a dozen
 * at most; nothing renders when motion is reduced or the app is backgrounded.
 */
export default function WorldAtmosphere({ world, height }: { world: WorldDef; height: number }) {
  const motion = useMotionAllowed();
  const fx = WORLD_FX[world.id];
  const seeds = useMemo(() => particleSeeds(fx.weather === 'waves' ? 4 : 12, world.id.length * 13), [fx.weather, world.id]);
  const [t] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!motion) return undefined;
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [motion, t]);

  if (!motion) return null;
  const rising = fx.weather === 'embers' || fx.weather === 'bokeh' || fx.weather === 'voxels';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`world-weather-${fx.weather}`}>
      {seeds.map((p, i) => {
        // each particle runs the shared clock with its own phase
        const phase = Animated.modulo(Animated.add(t, p.delay), 1);
        if (fx.weather === 'waves') {
          const scale = phase.interpolate({ inputRange: [0, 1], outputRange: [0.2, 2.6] });
          const opacity = phase.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.55, 0] });
          return <Animated.View key={i} style={[styles.ring, { borderColor: world.light, top: height * 0.38, opacity, transform: [{ scale }] }]} />;
        }
        const size = fx.weather === 'bokeh' ? 14 + p.size * 26 : fx.weather === 'voxels' ? 8 + p.size * 10 : fx.weather === 'datarain' ? 2 : 2 + p.size * 4;
        const travel = rising ? [height + 20, -40] : [-40, height + 20];
        const translateY = phase.interpolate({ inputRange: [0, 1], outputRange: travel });
        const opacity = phase.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, fx.weather === 'bokeh' ? 0.35 : 0.9, fx.weather === 'bokeh' ? 0.35 : 0.9, 0] });
        const style = fx.weather === 'datarain'
          ? { width: 2, height: 22 + p.size * 30, backgroundColor: world.light }
          : fx.weather === 'voxels'
            ? { width: size, height: size, borderWidth: 1, borderColor: world.light, transform: [{ translateY }, { rotate: `${Math.round(p.size * 90)}deg` }] }
            : { width: size, height: size, borderRadius: size / 2, backgroundColor: i % 3 === 0 ? world.light : world.color };
        return (
          <Animated.View
            key={i}
            style={[styles.p, { left: `${Math.round(p.x * 96)}%`, opacity, shadowColor: world.color }, style, fx.weather === 'voxels' ? null : { transform: [{ translateY }] }]}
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
