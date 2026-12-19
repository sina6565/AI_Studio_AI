import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { COSMOS_ART, PLANET_ART } from '../cosmosArt';
import SoftGlow from './SoftGlow';
import { sound } from '../sound/sounds';

/**
 * SINA — the face of SINA AI STUDIO. An original orb character built from the
 * studio's own painted art: the gold film-reel core is its body (seen through
 * a round lens), a dark glass visor carries two light-blue eyes that blink and
 * glance around, and a gold "voice" equaliser moves while it talks. A small
 * painted planet circles it on a tilted gold orbit, like the Home universe.
 *
 * Plain Animated on the native driver, Views and Images only (no new
 * dependency). Every loop stops when `active` is false (screen unfocused, app
 * in the background, or reduce motion), leaving a still, readable pose.
 */
export interface SinaAvatarProps {
  size: number;
  /** True while it is speaking: the voice bars move and the glow brightens. */
  talking?: boolean;
  /** False freezes every loop (reduce motion / off screen). */
  active?: boolean;
  /** Show the circling planet (off for very small avatars). */
  satellite?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** v3 robot tricks every few seconds (hands grab & spin the ring, ride the orbit, flip). */
  tricks?: boolean;
}

/**
 * v3 tricks, same cycle as the web guide (frontend SinaOrb):
 *   spin   two floating light hands fly in, grab the orbit ring and spin it
 *   orbit  SINA rides its own orbit once around
 *   flip   a happy somersault
 * Each plays the robot servo sound (silent unless sound is on).
 */
export const ORB_TRICKS = ['spin', 'orbit', 'flip'] as const;
export type OrbTrick = (typeof ORB_TRICKS)[number];
export const TRICK_EVERY_MS = 8000;
export const TRICK_LENGTH_MS = 2600;
export const trickAt = (n: number): OrbTrick => ORB_TRICKS[((n % ORB_TRICKS.length) + ORB_TRICKS.length) % ORB_TRICKS.length];

function useTrick(enabled: boolean) {
  const [state, setState] = useState<{ name: OrbTrick | null; value: Animated.Value }>(() => ({ name: null, value: new Animated.Value(0) }));
  useEffect(() => {
    if (!enabled) return undefined;
    let n = 0;
    const id = setInterval(() => {
      const name = trickAt(n);
      n += 1;
      const value = new Animated.Value(0);
      setState({ name, value });
      sound.play('servo');
      Animated.timing(value, { toValue: 1, duration: TRICK_LENGTH_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false }).start(
        ({ finished }) => {
          if (finished) setState((s) => (s.value === value ? { name: null, value } : s));
        },
      );
    }, TRICK_EVERY_MS);
    return () => clearInterval(id);
  }, [enabled]);
  return enabled ? state : { name: null, value: state.value };
}

const BOB_MS = 3600;
const BLINK_MS = 4200;
const GLANCE_MS = 7800;
const ORBIT_MS = 9000;
const TALK_MS = 520;
const BARS = [0.55, 0.9, 1, 0.8, 0.5];

function useLoop(duration: number, active: boolean, easing: (v: number) => number = Easing.linear) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!active) {
      value.stopAnimation();
      value.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true, isInteraction: false }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, duration, easing, value]);
  return value;
}

/** Sine-like sampling of a 0..1 loop, so interpolations stay smooth without a math driver. */
const SINE_IN = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
const SINE = SINE_IN.map((x) => Math.sin(x * Math.PI * 2));
const COSINE = SINE_IN.map((x) => Math.cos(x * Math.PI * 2));

export default function SinaAvatar({ size, talking = false, active = true, satellite = true, style, testID, tricks = false }: SinaAvatarProps) {
  const trick = useTrick(tricks && active);
  const bob = useLoop(BOB_MS, active);
  const blink = useLoop(BLINK_MS, active);
  const glance = useLoop(GLANCE_MS, active);
  const orbit = useLoop(ORBIT_MS, active && satellite);
  const talk = useLoop(TALK_MS, active && talking);

  const [voice] = useState(() => new Animated.Value(talking ? 1 : 0));
  useEffect(() => {
    Animated.timing(voice, {
      toValue: talking ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [talking, voice]);

  const D = size;
  const body = D * 0.74;
  // core-planet.webp is 440×440 with the sphere centred at (220, 220), radius ~218.
  const artScale = (body / 2 / 218) * 1.08;
  const artW = 440 * artScale;
  const artH = 440 * artScale;
  const artLeft = body / 2 - 220 * artScale;
  const artTop = body / 2 - 220 * artScale;

  const translateY = bob.interpolate({ inputRange: SINE_IN, outputRange: SINE.map((v) => v * D * 0.025) });
  const tilt = bob.interpolate({ inputRange: SINE_IN, outputRange: COSINE.map((v) => `${v * 2.2}deg`) });
  const auraScale = bob.interpolate({ inputRange: SINE_IN, outputRange: SINE.map((v) => 1 + v * 0.05) });
  const auraBright = voice.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] });
  // a quick blink near the end of each cycle, and a double blink every other glance
  const eyeScale = blink.interpolate({ inputRange: [0, 0.9, 0.93, 0.96, 1], outputRange: [1, 1, 0.12, 1, 1] });
  const eyeShift = glance.interpolate({
    inputRange: [0, 0.18, 0.3, 0.55, 0.68, 0.85, 1],
    outputRange: [0, 0, D * 0.03, D * 0.03, -D * 0.028, -D * 0.028, 0],
  });

  const visorW = body * 0.7;
  const visorH = body * 0.36;
  const eyeW = visorW * 0.14;
  const eyeH = visorH * 0.38;
  const barW = Math.max(2, visorW * 0.045);
  const barH = visorH * 0.3;

  const ringW = D * 0.98;
  const ringH = D * 0.3;
  const satD = Math.max(10, D * 0.15);
  const satX = orbit.interpolate({ inputRange: SINE_IN, outputRange: SINE.map((v) => v * (ringW / 2)) });
  const satY = orbit.interpolate({ inputRange: SINE_IN, outputRange: COSINE.map((v) => v * (ringH / 2)) });
  // in front of the body on the near half of the orbit, faded behind it on the far half
  const satFront = orbit.interpolate({ inputRange: [0, 0.24, 0.26, 0.74, 0.76, 1], outputRange: [1, 1, 0, 0, 1, 1] });
  const satBack = orbit.interpolate({ inputRange: [0, 0.24, 0.26, 0.74, 0.76, 1], outputRange: [0, 0, 0.75, 0.75, 0, 0] });
  const satScale = orbit.interpolate({ inputRange: SINE_IN, outputRange: COSINE.map((v) => 0.8 + v * 0.2) });

  // trick transforms (identity when no trick is playing)
  const tv = trick.value;
  const ringSpin = trick.name === 'spin' ? tv.interpolate({ inputRange: [0, 0.28, 0.85, 1], outputRange: ['0deg', '0deg', '360deg', '360deg'] }) : '0deg';
  const handsO = trick.name === 'spin' ? tv.interpolate({ inputRange: [0, 0.18, 0.86, 1], outputRange: [0, 1, 1, 0] }) : 0;
  const handsIn = tv.interpolate({ inputRange: [0, 0.25, 1], outputRange: [D * 0.22, 0, 0] });
  const handsInNeg = Animated.multiply(handsIn, -1);
  const rideX = trick.name === 'orbit' ? tv.interpolate({ inputRange: SINE_IN, outputRange: SINE.map((v) => v * D * 0.32) }) : 0;
  const rideY = trick.name === 'orbit' ? tv.interpolate({ inputRange: SINE_IN, outputRange: COSINE.map((v) => (v - 1) * -D * 0.06) }) : 0;
  const flip = trick.name === 'flip' ? tv.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: ['0deg', '0deg', '360deg', '360deg'] }) : '0deg';
  const handD = Math.max(8, D * 0.1);
  const hand = (side: -1 | 1) => (
    <Animated.View
      key={`hand${side}`}
      testID={`sina-hand-${side < 0 ? 'a' : 'b'}`}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: D / 2 + side * (ringW / 2) - handD / 2,
        top: D * 0.6 - handD / 2,
        width: handD,
        height: handD,
        opacity: handsO,
        transform: [{ translateX: side < 0 ? handsInNeg : handsIn }],
      }}
    >
      <SoftGlow diameter={handD * 1.8} color="#8FF3FF" strength={0.6} rings={3} style={{ position: 'absolute', left: -handD * 0.4, top: -handD * 0.4 }} />
      <View style={[styles.hand, { width: handD, height: handD, borderRadius: handD / 2 }]} />
    </Animated.View>
  );

  const satellitePlanet = (opacity: Animated.AnimatedInterpolation<number>, key: string) => (
    <Animated.View
      key={key}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: D / 2 - satD / 2,
        top: D * 0.6 - satD / 2,
        width: satD,
        height: satD,
        opacity,
        transform: [{ translateX: satX }, { translateY: satY }, { scale: satScale }],
      }}
    >
      <Image source={PLANET_ART.audio} style={{ width: satD, height: satD }} resizeMode="contain" />
    </Animated.View>
  );

  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[{ width: D, height: D }, style]}
    >
      {/* aura: warm gold glow with a cool rim, brighter while talking */}
      <Animated.View
        style={[styles.center, { opacity: auraBright, transform: [{ scale: auraScale }] }]}
      >
        <SoftGlow diameter={D} color="#FFB547" strength={0.42} rings={6} />
      </Animated.View>
      <View style={styles.center}>
        <SoftGlow diameter={D * 0.86} color="#56D9F5" strength={0.12} rings={4} />
      </View>

      {/* far half of the orbit, behind the body */}
      <Animated.View pointerEvents="none" style={[styles.center, { transform: [{ rotate: ringSpin }] }]}>
      {satellite ? (
        <View
          pointerEvents="none"
          style={[styles.ring, { width: ringW, height: ringW, borderRadius: ringW / 2, left: (D - ringW) / 2, top: D * 0.6 - ringW / 2, transform: [{ scaleY: ringH / ringW }] }]}
        />
      ) : null}
      {satellite ? satellitePlanet(satBack, 'back') : null}
      </Animated.View>

      <Animated.View testID="sina-body" style={[styles.center, { transform: [{ translateX: rideX }, { translateY: rideY }, { rotate: flip }] }]}>
      <Animated.View style={[styles.center, { transform: [{ translateY }, { rotate: tilt }] }]}>
        {/* body: the painted gold core seen through a round lens */}
        <View style={[styles.body, { width: body, height: body, borderRadius: body / 2 }]}>
          <Image
            source={COSMOS_ART.corePlanet}
            style={{ position: 'absolute', width: artW, height: artH, left: artLeft, top: artTop }}
            resizeMode="contain"
          />
          {/* soft night side and a glass highlight, so it reads as a sphere */}
          <View style={[styles.shade, { width: body * 1.2, height: body * 1.2, borderRadius: body, left: body * 0.28, top: body * 0.34 }]} />
          <View style={[styles.highlight, { width: body * 0.32, height: body * 0.2, borderRadius: body, left: body * 0.16, top: body * 0.1 }]} />
          <View style={[styles.rim, { borderRadius: body / 2 }]} />
        </View>

        {/* visor with eyes and the voice equaliser */}
        <View
          style={[
            styles.visor,
            { width: visorW, height: visorH, borderRadius: visorH / 2, top: D / 2 - visorH * 0.62, left: D / 2 - visorW / 2 },
          ]}
        >
          <View style={[styles.visorSheen, { borderRadius: visorH / 2 }]} />
          <Animated.View style={[styles.eyes, { transform: [{ translateX: eyeShift }] }]}>
            {[0, 1].map((i) => (
              <View key={i} style={{ width: eyeW * 2, height: eyeH * 1.8, alignItems: 'center', justifyContent: 'center' }}>
                <SoftGlow diameter={eyeW * 2.2} color="#8FF3FF" strength={0.5} rings={3} style={StyleSheet.absoluteFill} />
                <Animated.View
                  style={[styles.eye, { width: eyeW, height: eyeH, borderRadius: eyeW / 2, transform: [{ scaleY: eyeScale }] }]}
                />
              </View>
            ))}
          </Animated.View>
          <View style={[styles.voice, { height: barH, gap: barW * 0.7 }]}>
            {BARS.map((peak, i) => {
              const phase = i / BARS.length;
              const wave = talk.interpolate({
                inputRange: [0, 0.25, 0.5, 0.75, 1].map((x) => x),
                outputRange: [0, 0.25, 0.5, 0.75, 1].map((x) => 0.35 + 0.65 * peak * Math.abs(Math.sin((x + phase) * Math.PI * 2))),
              });
              const scaleY = Animated.add(Animated.multiply(voice, wave), voice.interpolate({ inputRange: [0, 1], outputRange: [0.22, 0] }));
              return (
                <Animated.View
                  key={i}
                  style={[styles.bar, { width: barW, height: barH, borderRadius: barW / 2, transform: [{ scaleY }] }]}
                />
              );
            })}
          </View>
        </View>
      </Animated.View>

      </Animated.View>

      {/* near half of the orbit, in front — with the hands that grab and spin it */}
      <Animated.View pointerEvents="none" style={[styles.center, { transform: [{ rotate: ringSpin }] }]}>
      {satellite ? (
        <View pointerEvents="none" style={[styles.ringFront, { width: ringW, height: ringH / 2, left: (D - ringW) / 2, top: D * 0.6 }]}>
          <View style={[styles.ring, { width: ringW, height: ringW, borderRadius: ringW / 2, top: -ringW / 2, left: 0, transform: [{ scaleY: ringH / ringW }] }]} />
        </View>
      ) : null}
      {satellite ? satellitePlanet(satFront, 'front') : null}
      {tricks && satellite ? hand(-1) : null}
      {tricks && satellite ? hand(1) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  body: {
    overflow: 'hidden',
    backgroundColor: '#2A1A05',
    shadowColor: '#FFB547',
    shadowOpacity: 0.7,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  shade: { position: 'absolute', backgroundColor: '#05070F', opacity: 0.38 },
  highlight: { position: 'absolute', backgroundColor: '#FFF6DA', opacity: 0.22 },
  rim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1.5, borderColor: 'rgba(255, 226, 163, 0.75)' },
  visor: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5, 9, 22, 0.86)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 214, 140, 0.85)',
    shadowColor: '#56D9F5',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  visorSheen: {
    position: 'absolute',
    top: 2,
    left: '12%',
    right: '38%',
    height: '28%',
    backgroundColor: 'rgba(180, 230, 255, 0.12)',
  },
  eyes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: '-4%' },
  eye: { backgroundColor: '#C9FBFF', shadowColor: '#8FF3FF', shadowOpacity: 1, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  voice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: '-2%' },
  bar: { backgroundColor: '#FFD37A', shadowColor: '#FFB547', shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  // drawn as a circle squashed by scaleY, so the border is thicker than it looks
  ring: { position: 'absolute', borderWidth: 5, borderColor: 'rgba(255, 214, 140, 0.85)' },
  ringFront: { position: 'absolute', overflow: 'hidden' },
  hand: { backgroundColor: '#C9FBFF', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.9)' },
});
