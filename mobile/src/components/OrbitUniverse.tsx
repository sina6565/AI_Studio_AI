import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Planet from './Planet';
import { WORLDS, type WorldDef, type WorldId } from '../worlds';
import { colors } from '../theme';

/** One full turn of the outer orbit. The inner orbit turns twice as fast. */
const ORBIT_MS = 96000;
const PULSE_MS = 5200;
const TWINKLE_MS = 7400;

/**
 * Runs `value` from where it stopped to 1 and loops from 0, on the native
 * driver. When `active` turns false the animation stops in place, so the
 * universe freezes instead of jumping when it resumes.
 */
function useNativeLoop(value: Animated.Value, duration: number, active: boolean) {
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
}

/** Deterministic star field, so every render (and test) is the same. */
function makeStars(count: number, size: number) {
  const stars: { x: number; y: number; r: number; o: number }[] = [];
  let seed = 7;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < count; i += 1) {
    stars.push({ x: rand() * size, y: rand() * size, r: rand() < 0.15 ? 2.2 : 1.2, o: 0.35 + rand() * 0.6 });
  }
  return stars;
}

interface Props {
  size: number;
  /** False pauses every loop (screen unfocused, app in background, reduce motion). */
  active: boolean;
  onSelectWorld: (id: WorldId) => void;
  onPressCore?: () => void;
}

export default function OrbitUniverse({ size, active, onSelectWorld, onPressCore }: Props) {
  const { t } = useTranslation();
  const [orbit] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [twinkle] = useState(() => new Animated.Value(0));

  useNativeLoop(orbit, ORBIT_MS, active);
  useNativeLoop(pulse, PULSE_MS, active);
  useNativeLoop(twinkle, TWINKLE_MS, active);

  const center = size / 2;
  const radii = [size * 0.29, size * 0.43];
  const coreD = size * 0.23;
  const stars = useMemo(() => makeStars(46, size), [size]);

  const wave = { inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 0.7, 1, 0.7, 0] };
  const glowScale = pulse.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 1 + v * 0.12) });
  const glowOpacity = pulse.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 0.22 + v * 0.22) });
  const coreScale = pulse.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 1 + v * 0.03) });
  const starOpacity = twinkle.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 0.55 + v * 0.45) });

  const renderPlanet = (world: WorldDef) => {
    const turns = world.ring === 0 ? 2 : 1;
    const angle = orbit.interpolate({
      inputRange: [0, 1],
      outputRange: [`${world.phase}deg`, `${world.phase + 360 * turns}deg`],
    });
    const counter = orbit.interpolate({
      inputRange: [0, 1],
      outputRange: [`${-world.phase}deg`, `${-(world.phase + 360 * turns)}deg`],
    });
    const d = Math.round(size * world.size);
    const label = t(`planets.${world.id}`);
    const box = Math.max(d + 28, 64);
    const radius = radii[world.ring];

    return (
      <Animated.View
        key={world.id}
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: angle }] }]}
      >
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            width: box,
            height: box + 18,
            left: center - box / 2,
            top: center - radius - box / 2,
            transform: [{ rotate: counter }],
          }}
        >
          <Pressable
            testID={`planet-${world.id}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={t('home.planetHint', { world: label })}
            onPress={() => onSelectWorld(world.id)}
            hitSlop={6}
            style={({ pressed }) => [styles.planetHit, pressed && styles.pressed]}
          >
            <View style={{ height: box, alignItems: 'center', justifyContent: 'center' }}>
              <Planet world={world} diameter={d} />
            </View>
            <Text numberOfLines={1} style={[styles.planetLabel, { color: world.light }]}>
              {label}
            </Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    );
  };

  return (
    <View style={{ width: size, height: size }} testID="orbit-universe">
      {/* stars */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: starOpacity }]}>
        {stars.map((s, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: s.x,
              top: s.y,
              width: s.r,
              height: s.r,
              borderRadius: s.r,
              backgroundColor: i % 5 === 0 ? '#FFE7B0' : '#CFE8FF',
              opacity: s.o,
            }}
          />
        ))}
      </Animated.View>

      {/* orbit paths */}
      {radii.map((r, i) => (
        <View
          key={r}
          pointerEvents="none"
          style={[
            styles.orbitPath,
            {
              width: r * 2,
              height: r * 2,
              borderRadius: r,
              left: center - r,
              top: center - r,
              borderColor: i === 0 ? 'rgba(231, 189, 114, 0.22)' : 'rgba(120, 170, 255, 0.16)',
            },
          ]}
        />
      ))}

      {/* glowing gold SINA core */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            width: coreD * 2.4,
            height: coreD * 2.4,
            borderRadius: coreD * 1.2,
            left: center - coreD * 1.2,
            top: center - coreD * 1.2,
            opacity: glowOpacity,
            transform: [{ scale: glowScale }],
          },
        ]}
      >
        <View style={[styles.glowInner, { borderRadius: coreD }]} />
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          width: coreD,
          height: coreD,
          left: center - coreD / 2,
          top: center - coreD / 2,
          transform: [{ scale: coreScale }],
        }}
      >
        <Pressable
          testID="sina-core"
          accessibilityRole={onPressCore ? 'button' : 'image'}
          accessibilityLabel={t('home.coreLabel')}
          disabled={!onPressCore}
          onPress={onPressCore}
          style={[styles.core, { borderRadius: coreD / 2 }]}
        >
          <View
            style={[
              styles.coreShade,
              { width: coreD, height: coreD, borderRadius: coreD / 2, left: coreD * 0.28, top: coreD * 0.3 },
            ]}
          />
          <View
            style={[
              styles.coreHighlight,
              { width: coreD * 0.3, height: coreD * 0.2, borderRadius: coreD, left: coreD * 0.2, top: coreD * 0.14 },
            ]}
          />
          <View
            style={[
              styles.coreRim,
              { width: coreD * 0.84, height: coreD * 0.84, borderRadius: coreD, left: coreD * 0.08, top: coreD * 0.08 },
            ]}
          />
          <Text style={[styles.coreText, { fontSize: coreD * 0.2 }]}>SINA</Text>
        </Pressable>
      </Animated.View>

      {/* planets: inner orbit first so the outer ones sit on top */}
      {WORLDS.filter((w) => w.ring === 0).map(renderPlanet)}
      {WORLDS.filter((w) => w.ring === 1).map(renderPlanet)}
    </View>
  );
}

const styles = StyleSheet.create({
  orbitPath: {
    position: 'absolute',
    borderWidth: 1,
  },
  glow: {
    position: 'absolute',
    backgroundColor: 'rgba(231, 168, 64, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowInner: {
    width: '62%',
    height: '62%',
    backgroundColor: 'rgba(255, 196, 92, 0.26)',
  },
  core: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderWidth: 1.5,
    borderColor: '#FFE2A3',
    shadowColor: '#FFB547',
    shadowOpacity: 0.9,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 0 },
    elevation: 16,
  },
  coreShade: {
    position: 'absolute',
    backgroundColor: '#9A6420',
    opacity: 0.45,
  },
  coreHighlight: {
    position: 'absolute',
    backgroundColor: '#FFF6DC',
    opacity: 0.55,
  },
  coreRim: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(255, 240, 200, 0.35)',
  },
  coreText: {
    color: '#2A1704',
    fontWeight: '900',
    letterSpacing: 2,
  },
  planetHit: {
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.94 }],
  },
  planetLabel: {
    marginTop: -6,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
    textShadowColor: '#000000',
    textShadowRadius: 6,
  },
});
