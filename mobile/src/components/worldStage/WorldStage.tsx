import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { PLANET_ART } from '../../cosmosArt';
import type { WorldDef, WorldId } from '../../worlds';
import CharacterTurntable, { TURN_PERIOD } from '../CharacterTurntable';
import SkyTraffic from './SkyTraffic';
import VideoShowcase from './VideoShowcase';
import { COS_OUT, SIN_OUT, TURN_IN, phased, useLoop } from './useLoop';
import { useOrbitSound } from '../../sound/useOrbitSound';

/**
 * A world's feature showcase, built INTO its scene (owner, 2026-12-19: no
 * plain numbered list): a glass holo-platform turns slowly at the foot of
 * the scene, the world's hero stands on it (the heroine for CHARACTER, the
 * film slot for VIDEO, a hologram of the planet elsewhere), the six features
 * orbit it as glass chips, and two small glass read-outs (a live bar chart
 * and a turning gauge) float beside it. The 3D world adds sky traffic.
 *
 * Everything runs on the native driver from a few loops, and freezes in place
 * when `active` is false (reduce motion, unfocused, background).
 */

/** One glyph per feature step, per world (no plain numbers). */
export const FEATURE_GLYPHS: Record<WorldId, string[]> = {
  game: ['✦', '⛰', '♞', '⚙', '▶', '⬇'],
  web: ['✎', '◧', '▦', '⇲', '◉', '⇪'],
  video: ['✦', '▤', '◩', '▶', '✂', '⬇'],
  audio: ['✦', '♫', '◖', '≋', '◎', '⬇'],
  character: ['✦', '◐', '☺', '⟳', '♪', '⬇'],
  threeD: ['✦', '⬢', '◈', '☀', '⟳', '⬇'],
};

/** Small live read-outs on the glass cards (Latin by design, like a HUD). */
export const READOUTS: Record<WorldId, { chart: string; gauge: string; value: string }> = {
  game: { chart: 'FPS', gauge: 'BUILD', value: '60' },
  web: { chart: 'TRAFFIC', gauge: 'SPEED', value: '98' },
  video: { chart: 'RENDER', gauge: 'SCENES', value: '24' },
  audio: { chart: 'LEVELS', gauge: 'MIX', value: '-14' },
  character: { chart: 'POSES', gauge: 'VIEWS', value: '8' },
  threeD: { chart: 'MESH', gauge: 'LIGHT', value: '4K' },
};

const ORBIT_MS = 42000;

export interface WorldStageProps {
  world: WorldDef;
  steps: string[];
  width: number;
  height: number;
  active: boolean;
  rtl?: boolean;
  stepsLabel: string;
}

export function stageLayout(width: number, height: number) {
  const platformY = height - 92;
  const discW = Math.min(width * 0.62, 256);
  const discH = discW * 0.26;
  const rx = Math.min(width * 0.36, 152);
  const ry = Math.min(height * 0.15, 74);
  const cy = platformY - 24;
  const figure = Math.min(height * 0.64, 310, platformY - 24);
  return { platformY, discW, discH, rx, ry, cy, figure };
}

export default function WorldStage({ world, steps, width, height, active, rtl, stepsLabel }: WorldStageProps) {
  const L = stageLayout(width, height);
  const cx = width / 2;
  const [view, setView] = useState(0);
  // a soft orbit pass as the features / platform come round (muted by default)
  useOrbitSound(active && world.id !== 'video', ORBIT_MS / 2);
  // VIDEO (v2): the footage is the whole stage — screen, film strip, chapters. No platform or read-outs.
  if (world.id === 'video') {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="world-stage">
        <VideoShowcase width={width} color={world.color} light={world.light} active={active} rtl={rtl} steps={steps} stepsLabel={stepsLabel} />
      </View>
    );
  }
  const character = world.id === 'character';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="world-stage">
      {world.id === 'threeD' ? <SkyTraffic width={width} height={height * 0.55} active={active} /> : null}
      <DataCard side="left" world={world} active={active} top={height * 0.06} live={character ? view + 1 : undefined} />
      <DataCard side="right" world={world} active={active} top={height * 0.06} live={character ? view + 1 : undefined} />
      {/* the character's disc turns WITH her: one turn per turnaround (owner, 2026-12-19) */}
      <Platform world={world} cx={cx} y={L.platformY} w={L.discW} h={L.discH} active={active} spinMs={character ? TURN_PERIOD * 1000 : undefined} />
      {character ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: L.platformY - L.figure - L.discH * 0.12, height: L.figure, alignItems: 'center' }} testID="character-on-platform">
          <CharacterTurntable height={L.figure} active={active} bare onView={setView} />
        </View>
      ) : (
        <HoloPlanet world={world} cx={cx} y={L.platformY} size={Math.min(width * 0.3, 128)} active={active} />
      )}
      <FeatureOrbit world={world} steps={steps} cx={cx} cy={L.cy} rx={L.rx} ry={L.ry} active={active} rtl={rtl} label={stepsLabel} />
    </View>
  );
}

/** A read-out number that counts up to its value, then breathes around it (pure, for tests). */
export function countFrame(target: number, ms: number): number {
  const rise = 1400;
  if (ms < rise) {
    const k = ms / rise;
    return Math.round(target * (1 - (1 - k) * (1 - k) * (1 - k)));
  }
  const wobble = Math.sin((ms - rise) / 900) * 0.06 + Math.sin((ms - rise) / 2300) * 0.04;
  return Math.round(target * (1 + wobble));
}

function useCount(target: number | null, active: boolean): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (target === null || !active) return undefined;
    const t0 = Date.now();
    const id = setInterval(() => setN(countFrame(target, Date.now() - t0)), 90);
    return () => clearInterval(id);
  }, [target, active]);
  // still (reduce motion / unfocused) or before the first tick: the plain value
  return target === null || !active || n === null ? target : n;
}

/** Glass holo-platform: a lit disc with two dashed rings turning opposite ways. */
function Platform({ world, cx, y, w, h, active, spinMs }: { world: WorldDef; cx: number; y: number; w: number; h: number; active: boolean; spinMs?: number }) {
  const t = useLoop(spinMs ?? 26000, active);
  const spin = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const back = t.interpolate({ inputRange: [0, 1], outputRange: spinMs ? ['0deg', '360deg'] : ['0deg', '-720deg'] });
  const pulse = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0.55, 0.9, 0.55, 0.9, 0.55] });
  const ring = (d: number, color: string, dashed: boolean, rotate: Animated.AnimatedInterpolation<string>, width = 1.5) => (
    <View style={{ position: 'absolute', left: cx - d / 2, top: y - d / 2, width: d, height: d, transform: [{ scaleY: h / w }] }}>
      <Animated.View style={{ width: d, height: d, borderRadius: d / 2, borderWidth: width, borderColor: color, borderStyle: dashed ? 'dashed' : 'solid', transform: [{ rotate }] }} />
    </View>
  );
  return (
    <View style={StyleSheet.absoluteFill} testID="world-platform">
      {/* light pool under the disc */}
      <Animated.View style={{ position: 'absolute', left: cx - w * 0.62, top: y - h * 0.7, width: w * 1.24, height: h * 1.4, borderRadius: w, backgroundColor: world.color, opacity: Animated.multiply(pulse, 0.18) }} />
      <View style={{ position: 'absolute', left: cx - w / 2, top: y - h / 2, width: w, height: h, borderRadius: w, backgroundColor: 'rgba(12, 20, 40, 0.55)', borderWidth: 1.5, borderColor: world.light, shadowColor: world.color, shadowOpacity: 0.9, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 8 }} />
      {/* glass sheen on the top face */}
      <View style={{ position: 'absolute', left: cx - w * 0.34, top: y - h * 0.38, width: w * 0.5, height: h * 0.22, borderRadius: w, backgroundColor: 'rgba(255,255,255,0.16)' }} />
      {ring(w * 0.82, `${world.light}CC`, true, spin)}
      {ring(w * 0.58, `${world.color}AA`, true, back, 1)}
      {ring(w * 0.34, 'rgba(255,255,255,0.45)', false, spin, 1)}
      {spinMs ? (
        <View style={{ position: 'absolute', left: cx - w * 0.47, top: y - w * 0.47, width: w * 0.94, height: w * 0.94, transform: [{ scaleY: h / w }] }}>
          <Animated.View style={{ width: w * 0.94, height: w * 0.94, transform: [{ rotate: spin }] }}>
            {Array.from({ length: 12 }, (_, i) => (
              <View key={i} style={{ position: 'absolute', left: w * 0.47 - 1.5, top: 0, width: 3, height: w * 0.94, transform: [{ rotate: `${i * 30}deg` }] }}>
                <View style={{ width: 3, height: i % 3 === 0 ? 10 : 6, borderRadius: 2, backgroundColor: i % 3 === 0 ? world.light : `${world.light}88` }} />
              </View>
            ))}
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

/** The world's planet as a slowly turning hologram above the platform, with a soft light beam. */
function HoloPlanet({ world, cx, y, size, active }: { world: WorldDef; cx: number; y: number; size: number; active: boolean }) {
  const t = useLoop(9000, active, 0.25);
  const bob = t.interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v) => v * 6) });
  const spin = useLoop(60000, active).interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const top = y - size - 34;
  return (
    <View style={StyleSheet.absoluteFill} testID="world-holo">
      <View style={{ position: 'absolute', left: cx - size * 0.32, top: top + size * 0.5, width: size * 0.64, height: y - top - size * 0.5, backgroundColor: world.light, opacity: 0.08, borderTopLeftRadius: size, borderTopRightRadius: size }} />
      <View style={{ position: 'absolute', left: cx - size * 0.16, top: top + size * 0.5, width: size * 0.32, height: y - top - size * 0.5, backgroundColor: world.light, opacity: 0.08 }} />
      <Animated.View style={{ position: 'absolute', left: cx - size / 2, top, width: size, height: size, opacity: 0.92, transform: [{ translateY: bob }] }}>
        <Animated.Image source={PLANET_ART[world.id]} style={{ width: size, height: size, transform: [{ rotate: spin }] }} resizeMode="contain" />
        <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: `${world.light}88` }} />
      </Animated.View>
    </View>
  );
}

/** The six features as glass chips orbiting the platform; nearer ones are larger and brighter. */
function FeatureOrbit({ world, steps, cx, cy, rx, ry, active, rtl, label }: { world: WorldDef; steps: string[]; cx: number; cy: number; rx: number; ry: number; active: boolean; rtl?: boolean; label: string }) {
  const t = useLoop(ORBIT_MS, active, 0.04);
  const pulse = useLoop(2400, active);
  const glyphs = FEATURE_GLYPHS[world.id];
  const chipW = 128;
  const n = Math.max(steps.length, 1);
  return (
    <View style={StyleSheet.absoluteFill} testID="world-steps" accessible accessibilityLabel={`${label}: ${steps.join(', ')}`}>
      {steps.map((step, i) => {
        const p = phased(t, i / n);
        const x = p.interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v) => cx + v * rx - chipW / 2) });
        const y = p.interpolate({ inputRange: TURN_IN, outputRange: COS_OUT.map((v) => cy + v * ry - 17) });
        const scale = p.interpolate({ inputRange: TURN_IN, outputRange: COS_OUT.map((v) => 0.8 + (v + 1) * 0.11) });
        const opacity = p.interpolate({ inputRange: TURN_IN, outputRange: COS_OUT.map((v) => 0.5 + (v + 1) * 0.25) });
        return (
          <Animated.View
            key={`${i}-${step}`}
            testID={`world-step-${i}`}
            style={[styles.chip, { width: chipW, borderColor: `${world.light}99`, shadowColor: world.color, opacity, transform: [{ translateX: x }, { translateY: y }, { scale }] }, rtl ? styles.rowRtl : null]}
          >
            <Animated.View style={[styles.glyph, { backgroundColor: `${world.color}55`, borderColor: world.light, transform: [{ scale: phased(pulse, i / n).interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.18, 1] }) }] }]}>
              <Text style={[styles.glyphText, { color: world.light }]}>{glyphs[i % glyphs.length]}</Text>
            </Animated.View>
            <Text numberOfLines={2} style={[styles.chipText, rtl ? styles.rtlText : null]}>{step}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Glass read-outs: a live bar chart on one side, a turning gauge on the other. */
function DataCard({ side, world, active, top, live }: { side: 'left' | 'right'; world: WorldDef; active: boolean; top: number; /** A value fed live (e.g. the character's current view). */ live?: number }) {
  const t = useLoop(side === 'left' ? 4200 : 7000, active, 0.3);
  const drift = useLoop(11000, active, side === 'left' ? 0 : 0.5).interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v) => v * 5) });
  const r = READOUTS[world.id];
  const numeric = /^-?\d+$/.test(r.value) ? Number(r.value) : null;
  const counted = useCount(live === undefined ? numeric : null, active);
  const shownValue = live !== undefined ? `${live}/${r.value}` : counted !== null ? String(counted) : r.value;
  const pos = side === 'left' ? { left: 12 } : { right: 12 };
  if (side === 'left') {
    const bars = [0.55, 0.85, 0.4, 1, 0.7];
    return (
      <Animated.View style={[styles.card, pos, { top, borderColor: `${world.light}77`, transform: [{ translateY: drift }] }]} testID="world-chart">
        <Text style={[styles.cardLabel, { color: world.light }]}>{r.chart}</Text>
        <View style={styles.bars}>
          {bars.map((b, i) => (
            <Animated.View
              key={i}
              style={[
                styles.bar,
                {
                  backgroundColor: i % 2 ? world.light : world.color,
                  transform: [{ scaleY: phased(t, i * 0.2).interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v) => Math.max(0.2, b * (0.65 + v * 0.35))) }) }],
                },
              ]}
            />
          ))}
        </View>
      </Animated.View>
    );
  }
  const spin = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={[styles.card, pos, { top, borderColor: `${world.light}77`, transform: [{ translateY: drift }] }]} testID="world-gauge">
      <Text style={[styles.cardLabel, { color: world.light }]}>{r.gauge}</Text>
      <View style={styles.gaugeRow}>
        <View style={styles.gauge}>
          <View style={[styles.gaugeTrack, { borderColor: `${world.light}33` }]} />
          <Animated.View style={[styles.gaugeArc, { borderTopColor: world.light, borderRightColor: world.color, transform: [{ rotate: spin }] }]} />
        </View>
        <Text style={styles.gaugeValue} testID="world-gauge-value">{shownValue}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    position: 'absolute',
    left: 0,
    top: 0,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 5,
    paddingHorizontal: 7,
    borderRadius: 17,
    borderWidth: 1,
    backgroundColor: 'rgba(10, 16, 34, 0.72)',
    shadowOpacity: 0.7,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  rowRtl: { flexDirection: 'row-reverse' },
  glyph: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  glyphText: { fontSize: 11, fontWeight: '900' },
  chipText: { flex: 1, color: '#F2F5FF', fontSize: 11, lineHeight: 14, fontWeight: '800' },
  rtlText: { writingDirection: 'rtl', textAlign: 'right' },
  card: {
    position: 'absolute',
    width: 96,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(10, 16, 34, 0.6)',
  },
  cardLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 1.6 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 30, marginTop: 5 },
  bar: { flex: 1, height: 30, borderRadius: 2, transformOrigin: 'bottom' },
  gaugeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  gauge: { width: 30, height: 30 },
  gaugeTrack: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 3 },
  gaugeArc: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: 'transparent' },
  gaugeValue: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
});
