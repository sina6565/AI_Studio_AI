import React, { useEffect, useMemo, useState } from 'react';
import Pressable from '../sound/SoundPressable';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Planet from './Planet';
import SoftGlow from './SoftGlow';
import { WORLDS, type WorldDef, type WorldId } from '../worlds';
import CorePlanet from './CorePlanet';
import { useOrbitSound } from '../sound/useOrbitSound';

/**
 * One full turn of the outer orbit. The inner orbit turns twice as fast.
 * Promo v2 (owner, 2026-12-25): "a bit less" than the film — a calmer turn.
 */
const ORBIT_MS = 132000;
const PULSE_MS = 5200;
const TWINKLE_MS = 7400;
/**
 * The orbits are seen from slightly above, like the web landing: the orbit
 * plane is squashed to this height. Planets counter-scale, so they stay round.
 */
export const ORBIT_TILT = 0.6;

/** Height of the stage for a given width: the tilted system plus room for planets and labels. */
export function stageHeight(size: number): number {
  return Math.round(size * (0.8 * ORBIT_TILT + 0.24));
}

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
function makeStars(count: number, width: number, height: number) {
  const stars: { x: number; y: number; r: number; o: number }[] = [];
  let seed = 7;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < count; i += 1) {
    stars.push({ x: rand() * width, y: rand() * height, r: rand() < 0.15 ? 2.2 : 1.2, o: 0.35 + rand() * 0.6 });
  }
  return stars;
}

export interface PlanetPoint {
  x: number;
  y: number;
  d: number;
}

interface Props {
  size: number;
  /** False pauses every loop (screen unfocused, app in background, reduce motion). */
  active: boolean;
  /** `at` is where the tapped planet sits on screen (window coords) and its diameter, for the focus fly-in. */
  onSelectWorld: (id: WorldId, at?: PlanetPoint) => void;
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
  // a breath of air as the planets swing round (muted by default)
  useOrbitSound(active, ORBIT_MS / 4);

  const height = stageHeight(size);
  const center = size / 2;
  // The square orbit plane is centred in the stage, then squashed by ORBIT_TILT.
  const planeTop = (height - size) / 2;
  const radii = [size * 0.28, size * 0.4];
  const coreD = size * 0.4;
  const stars = useMemo(() => makeStars(54, size, height), [size, height]);

  const wave = { inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 0.7, 1, 0.7, 0] };
  const glowScale = pulse.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 1 + v * 0.1) });
  const glowOpacity = pulse.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 0.32 + v * 0.26) });
  const coreScale = pulse.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 1 + v * 0.025) });
  const starOpacity = twinkle.interpolate({ ...wave, outputRange: wave.outputRange.map((v) => 0.55 + v * 0.45) });

  // inner orbit first so the outer ones sit on top
  const planets = (front: boolean, labels = false) => [
    ...WORLDS.filter((w) => w.ring === 0).map((w) => renderPlanet(w, front, labels)),
    ...WORLDS.filter((w) => w.ring === 1).map((w) => renderPlanet(w, front, labels)),
  ];

  /**
   * One planet on its orbit. `labels` draws only its name: names sit in their
   * own layer above every planet, so a planet passing in front never hides
   * another planet's name (they used to vanish or overlap at 360 px, worst in
   * Persian), and a name that meets another stays readable on its dark tag.
   */
  function renderPlanet(world: WorldDef, front: boolean, labels: boolean) {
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
    const box = Math.max(d + 20, 64);
    const radius = radii[world.ring];

    return (
      <Animated.View
        key={labels ? `${world.id}-label` : world.id}
        pointerEvents={labels ? 'none' : 'box-none'}
        accessibilityElementsHidden={front || labels}
        importantForAccessibility={front || labels ? 'no-hide-descendants' : 'auto'}
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: angle }] }]}
      >
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            width: box,
            height: box,
            left: center - box / 2,
            top: center - radius - box / 2,
            // undo the orbit's turn and the plane's tilt, so the planet stays upright and round
            transform: [{ rotate: counter }, { scaleY: 1 / ORBIT_TILT }],
          }}
        >
          {labels ? (
            <View style={{ width: box, height: box }}>
              <View style={[styles.labelWrap, { top: box / 2 + d * 0.12 }]}>
                <Text numberOfLines={1} style={[styles.planetLabel, { fontSize: Math.max(10, Math.round(d * 0.17)) }]}>
                  {label}
                </Text>
              </View>
            </View>
          ) : (
            <Pressable
              testID={front ? `planet-${world.id}-front` : `planet-${world.id}`}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={t('home.planetHint', { world: label })}
              onPress={(e) => {
                const ne = (e as { nativeEvent?: { pageX?: number; pageY?: number } } | undefined)?.nativeEvent;
                const at = ne && typeof ne.pageX === 'number' && typeof ne.pageY === 'number' ? { x: ne.pageX, y: ne.pageY, d } : undefined;
                onSelectWorld(world.id, at);
              }}
              hitSlop={6}
              style={({ pressed }) => [styles.planetHit, pressed && styles.pressed]}
            >
              <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
                <Planet world={world} diameter={d} />
              </View>
            </Pressable>
          )}
        </Animated.View>
      </Animated.View>
    );
  }

  return (
    <View style={{ width: size, height }} testID="orbit-universe">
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

      {/* warm glow behind the core */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: center - coreD * 1.2,
          top: height / 2 - coreD * 1.2,
          opacity: glowOpacity,
          transform: [{ scale: glowScale }],
        }}
      >
        <SoftGlow diameter={coreD * 2.4} color="#FFB547" strength={0.7} rings={7} />
      </Animated.View>

      {/* tilted orbit plane: back half of the paths, then the core, then planets */}
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, top: planeTop, width: size, height: size, transform: [{ scaleY: ORBIT_TILT }] }}
      >
        {radii.map((r, i) => (
          <React.Fragment key={r}>
            <View
              pointerEvents="none"
              style={[
                styles.orbitHalo,
                { width: r * 2 + 10, height: r * 2 + 10, borderRadius: r + 5, left: center - r - 5, top: center - r - 5 },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.orbitPath,
                {
                  width: r * 2,
                  height: r * 2,
                  borderRadius: r,
                  left: center - r,
                  top: center - r,
                  // Promo v2: thin pale orbit lines, as in the films.
                  borderColor: i === 0 ? 'rgba(225, 232, 255, 0.46)' : 'rgba(225, 232, 255, 0.26)',
                },
              ]}
            />
          </React.Fragment>
        ))}
      </View>

      {/*
        Planets: the full set sits behind the core; a second copy, clipped to
        the near half of the orbit, sits in front of it. So a planet passes
        behind the core at the back and in front of it at the front, and is
        tappable wherever it can be seen. Screen readers get only the first set.
      */}
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, top: planeTop, width: size, height: size, transform: [{ scaleY: ORBIT_TILT }] }}
      >
        {planets(false)}
      </View>
      {/* planet names above the planets behind the core (the core still covers the far ones) */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: planeTop, width: size, height: size, transform: [{ scaleY: ORBIT_TILT }] }}
      >
        {planets(false, true)}
      </View>
      {/* the golden core planet with the official S standing on it (owner, 2026-12-19) */}
      <Animated.View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          width: coreD,
          height: coreD,
          left: center - coreD / 2,
          top: height / 2 - coreD / 2,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: coreScale }],
        }}
      >
        <CorePlanet diameter={coreD * 0.8} active={active} />
        <Pressable
          testID="sina-core"
          accessibilityRole={onPressCore ? 'button' : 'image'}
          accessibilityLabel={t('home.coreLabel')}
          disabled={!onPressCore}
          onPress={onPressCore}
          style={[styles.core, { width: coreD * 0.62, height: coreD * 0.62, borderRadius: coreD }]}
        />
      </Animated.View>

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: height / 2, width: size, height: height / 2, overflow: 'hidden' }}>
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 0, top: planeTop - height / 2, width: size, height: size, transform: [{ scaleY: ORBIT_TILT }] }}
        >
          {planets(true)}
        </View>
        {/* and names above the planets in front of the core */}
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: planeTop - height / 2, width: size, height: size, transform: [{ scaleY: ORBIT_TILT }] }}
        >
          {planets(true, true)}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  orbitPath: {
    position: 'absolute',
    borderWidth: 1,
  },
  orbitHalo: {
    position: 'absolute',
    borderWidth: 4,
    borderColor: 'rgba(160, 180, 255, 0.04)',
  },
  core: {
    // touch target is the middle of the core only, so planets beside it stay easy to tap
    position: 'absolute',
    left: '19%',
    top: '19%',
  },
  planetHit: {
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.94 }],
  },
  labelWrap: {
    position: 'absolute',
    left: -24,
    right: -24,
    alignItems: 'center',
  },
  planetLabel: {
    color: '#FFFFFF',
    overflow: 'hidden',
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(5, 7, 15, 0.42)',
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
