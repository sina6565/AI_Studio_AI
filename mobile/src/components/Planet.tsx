import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { PLANET_ART } from '../cosmosArt';
import SoftGlow from './SoftGlow';
import type { WorldDef } from '../worlds';

/**
 * A planet: the world's own artwork (the same art as the web landing) on a
 * sphere, with a shaded night side, a soft highlight, an atmosphere rim and,
 * for some worlds, a ring. One small image plus plain Views, so it stays cheap
 * to animate. `plain` drops the artwork for the flat colour sphere.
 */
export default function Planet({ world, diameter, plain }: { world: WorldDef; diameter: number; plain?: boolean }) {
  const d = diameter;
  const art = plain ? null : PLANET_ART[world.id];
  if (art) {
    // The painted planets are complete spheres (lit side, night side, atmosphere): only add their glow.
    return (
      <View style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
        <SoftGlow diameter={d * 1.5} color={world.color} strength={0.36} rings={4} style={styles.halo} />
        <Image source={art} style={{ width: d, height: d }} resizeMode="contain" testID={`planet-art-${world.id}`} />
      </View>
    );
  }
  return (
    <View style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
      <SoftGlow diameter={d * 1.45} color={world.color} strength={0.32} rings={4} style={styles.halo} />
      <View
        style={[
          styles.sphere,
          { width: d, height: d, borderRadius: d / 2, backgroundColor: world.color, shadowColor: world.color },
        ]}
      >
        {/* bands give the flat surface some texture */}
        <View style={[styles.band, { top: d * 0.28, height: d * 0.1, backgroundColor: world.light }]} />
        <View style={[styles.band, { top: d * 0.55, height: d * 0.07, backgroundColor: world.shade, opacity: 0.35 }]} />
        <View
          style={[
            styles.shade,
            { width: d * 1.1, height: d * 1.1, borderRadius: d, left: d * 0.32, top: d * 0.3, backgroundColor: world.shade },
          ]}
        />
        <View style={[styles.highlight, { width: d * 0.26, height: d * 0.18, borderRadius: d, left: d * 0.2, top: d * 0.16 }]} />
        <View style={[styles.rim, { borderRadius: d / 2, borderColor: world.light }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    position: 'absolute',
  },
  sphere: {
    overflow: 'hidden',
    shadowOpacity: 0.7,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    opacity: 0.22,
  },
  shade: {
    position: 'absolute',
    opacity: 0.62,
  },
  highlight: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    opacity: 0.3,
  },
  rim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 1.5,
    opacity: 0.7,
  },
});
