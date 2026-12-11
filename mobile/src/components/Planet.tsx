import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { WorldDef } from '../worlds';

/**
 * A planet drawn from plain Views: a lit sphere with a soft highlight, a
 * shaded night side, a thin atmosphere rim and, for some worlds, a ring.
 * No images or native modules, so it costs almost nothing to animate.
 */
export default function Planet({ world, diameter }: { world: WorldDef; diameter: number }) {
  const d = diameter;
  return (
    <View style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={[
          styles.halo,
          {
            width: d * 1.7,
            height: d * 1.7,
            borderRadius: d,
            backgroundColor: world.color,
          },
        ]}
      />
      {world.ringed ? (
        <View
          style={[
            styles.ringBack,
            { width: d * 1.9, height: d * 0.5, borderRadius: d, borderColor: world.light },
          ]}
        />
      ) : null}
      <View
        style={[
          styles.sphere,
          { width: d, height: d, borderRadius: d / 2, backgroundColor: world.color, shadowColor: world.color },
        ]}
      >
        {/* bands give the surface some texture */}
        <View style={[styles.band, { top: d * 0.28, height: d * 0.1, backgroundColor: world.light }]} />
        <View style={[styles.band, { top: d * 0.55, height: d * 0.07, backgroundColor: world.shade, opacity: 0.35 }]} />
        {/* night side */}
        <View
          style={[
            styles.shade,
            {
              width: d * 1.1,
              height: d * 1.1,
              borderRadius: d,
              left: d * 0.32,
              top: d * 0.3,
              backgroundColor: world.shade,
            },
          ]}
        />
        {/* sun-lit highlight */}
        <View
          style={[
            styles.highlight,
            { width: d * 0.26, height: d * 0.18, borderRadius: d, left: d * 0.2, top: d * 0.16 },
          ]}
        />
        <View style={[styles.rim, { borderRadius: d / 2, borderColor: world.light }]} />
      </View>
      {world.ringed ? (
        // Front half of the ring: a clipped window that shows only the lower
        // arc, so the ring passes in front of the planet and behind it.
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: d / 2, width: d * 1.9, height: d * 0.26, overflow: 'hidden' }}
        >
          <View
            style={[
              styles.ringFront,
              { width: d * 1.9, height: d * 0.5, borderRadius: d, borderColor: world.light, top: -d * 0.25 },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    position: 'absolute',
    opacity: 0.08,
  },
  ringBack: {
    position: 'absolute',
    borderWidth: 2,
    opacity: 0.35,
  },
  ringFront: {
    position: 'absolute',
    left: 0,
    borderWidth: 2,
    opacity: 0.85,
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
    borderWidth: 1,
    opacity: 0.5,
  },
});
