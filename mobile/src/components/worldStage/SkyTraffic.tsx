import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { COS_OUT, SIN_OUT, TURN_IN, phased, useLoop } from './useLoop';

/**
 * 3D WORLD ambient life (owner, 2026-12-19): flying cars with light trails
 * cross the sky in both directions, a sky-train glides along a gentle arc
 * and two little robot drones bob between the towers. Plain views on the
 * native driver; frozen when `active` is false.
 */
const CARS = [
  { y: 0.2, dir: 1, ms: 9000, offset: 0, color: '#8FF3FF' },
  { y: 0.34, dir: -1, ms: 12000, offset: 0.4, color: '#FFD36B' },
  { y: 0.5, dir: 1, ms: 7600, offset: 0.7, color: '#B9A8FF' },
];

export default function SkyTraffic({ width, height, active }: { width: number; height: number; active: boolean }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]} testID="sky-traffic" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {CARS.map((c, i) => (
        <Car key={i} width={width} y={height * c.y} dir={c.dir} ms={c.ms} offset={c.offset} color={c.color} active={active} />
      ))}
      <Train width={width} height={height} active={active} />
      <Drone x={width * 0.2} y={height * 0.62} active={active} offset={0} />
      <Drone x={width * 0.74} y={height * 0.7} active={active} offset={0.5} />
    </View>
  );
}

function Car({ width, y, dir, ms, offset, color, active }: { width: number; y: number; dir: number; ms: number; offset: number; color: string; active: boolean }) {
  const t = useLoop(ms, active, offset);
  const from = dir > 0 ? -70 : width + 70;
  const to = dir > 0 ? width + 70 : -70;
  const x = t.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const lift = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [6, -6, 6] });
  return (
    <Animated.View style={[styles.car, { top: y, transform: [{ translateX: x }, { translateY: lift }, { scaleX: dir }] }]}>
      <View style={[styles.trail, { backgroundColor: color }]} />
      <View style={[styles.body, { borderColor: color, shadowColor: color }]}>
        <View style={[styles.light, { backgroundColor: color }]} />
      </View>
    </Animated.View>
  );
}

function Train({ width, height, active }: { width: number; height: number; active: boolean }) {
  const t = useLoop(16000, active, 0.15);
  return (
    <>
      {[0, 1, 2, 3, 4].map((k) => {
        const p = phased(t, -k * 0.056 + 1);
        const x = p.interpolate({ inputRange: [0, 1], outputRange: [width + 40, -140] });
        const y = p.interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v, i) => height * (0.12 + 0.1 * (i / (TURN_IN.length - 1))) + v * 8) });
        return (
          <Animated.View key={k} style={[styles.carriage, k === 0 ? styles.engine : null, { transform: [{ translateX: x }, { translateY: y }] }]}>
            <View style={styles.windows}>
              {[0, 1, 2].map((w) => <View key={w} style={styles.window} />)}
            </View>
          </Animated.View>
        );
      })}
    </>
  );
}

function Drone({ x, y, active, offset }: { x: number; y: number; active: boolean; offset: number }) {
  const t = useLoop(5200, active, offset);
  const bob = t.interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v) => v * 7) });
  const sway = t.interpolate({ inputRange: TURN_IN, outputRange: COS_OUT.map((v) => v * 10) });
  return (
    <Animated.View style={[styles.drone, { left: x, top: y, transform: [{ translateX: sway }, { translateY: bob }] }]}>
      <View style={styles.rotor} />
      <View style={styles.droneBody}>
        <View style={styles.eye} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  car: { position: 'absolute', left: 0, flexDirection: 'row', alignItems: 'center' },
  trail: { width: 70, height: 3, borderRadius: 2, opacity: 0.5, marginRight: -3 },
  body: { width: 28, height: 10, borderRadius: 5, borderWidth: 1, backgroundColor: 'rgba(8, 14, 30, 0.9)', shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 1 },
  light: { width: 6, height: 4, borderRadius: 2 },
  carriage: { position: 'absolute', left: 0, top: 0, width: 30, height: 10, borderRadius: 3, backgroundColor: 'rgba(20, 60, 110, 0.95)', borderWidth: 1, borderColor: '#8FF3FF', shadowColor: '#3FB8FF', shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, justifyContent: 'center' },
  engine: { borderTopLeftRadius: 8, borderBottomLeftRadius: 5, backgroundColor: 'rgba(40, 110, 170, 0.95)' },
  windows: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 3 },
  window: { width: 3, height: 2, backgroundColor: '#E8FBFF' },
  drone: { position: 'absolute', alignItems: 'center' },
  rotor: { width: 28, height: 2, borderRadius: 1, backgroundColor: 'rgba(168, 244, 255, 0.8)' },
  droneBody: { width: 18, height: 15, borderRadius: 8, marginTop: 1, backgroundColor: 'rgba(10, 24, 44, 0.95)', borderWidth: 1, borderColor: '#A8F4FF', alignItems: 'center', justifyContent: 'center' },
  eye: { width: 10, height: 3, borderRadius: 1, backgroundColor: '#5CFFD8' },
});
