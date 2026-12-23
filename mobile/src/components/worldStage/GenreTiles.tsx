import React from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CASUAL_GENRES, GENRE_SHOTS } from '../../media/showcase';
import TouchableOpacity from '../../sound/SoundTouchableOpacity';
import type { GameGenreInfo } from '../../services/api';
import { SIN_OUT, TURN_IN, phased, useLoop } from './useLoop';

/**
 * GAME world (owner, 2026-12-19): the game types SINA really builds, as
 * glass tiles that each play a tiny live preview of their genre. The list is
 * the builder's genre registry; a type the server adds later (e.g. maze)
 * appears with its own preview when known, or a generic one. Tapping a tile
 * picks that type for the builder below.
 */
export const KNOWN_GENRES: GameGenreInfo[] = [
  { id: 'arena3d', label: { en: '3D collect-them-all', fa: 'جمع‌آوری سه‌بعدی' }, summary: { en: '', fa: '' } },
  { id: 'platformer2d', label: { en: '2D platformer', fa: 'پلتفرمر دوبعدی' }, summary: { en: '', fa: '' } },
  { id: 'topdown_shooter2d', label: { en: 'Top-down shooter', fa: 'تیراندازی از بالا' }, summary: { en: '', fa: '' } },
  { id: 'runner2d', label: { en: '2D endless runner', fa: 'دونده‌ی دوبعدی' }, summary: { en: '', fa: '' } },
  { id: 'runner3d', label: { en: '3D lane runner', fa: 'دونده‌ی سه‌بعدی' }, summary: { en: '', fa: '' } },
  { id: 'match3', label: { en: 'Match-3 puzzle', fa: 'پازل جورچین سه‌تایی' }, summary: { en: '', fa: '' } },
  { id: 'flyer2d', label: { en: 'Endless flyer', fa: 'پرواز بی‌پایان' }, summary: { en: '', fa: '' } },
  { id: 'quiz', label: { en: 'Quiz / trivia', fa: 'کوئیز و مسابقه‌ی اطلاعات' }, summary: { en: '', fa: '' } },
  { id: 'racing2d', label: { en: 'Top-down racing', fa: 'مسابقه‌ی ماشین از بالا' }, summary: { en: '', fa: '' } },
  { id: 'tower_defense2d', label: { en: 'Tower defense', fa: 'دفاع از برج' }, summary: { en: '', fa: '' } },
  { id: 'slide_puzzle', label: { en: 'Sliding puzzle', fa: 'پازل لغزنده' }, summary: { en: '', fa: '' } },
];

/** The registry's genres first (server order), then any known one the server did not list yet. */
export function mergeGenres(server: GameGenreInfo[]): GameGenreInfo[] {
  if (!server.length) return KNOWN_GENRES;
  const ids = new Set(server.map((g) => g.id));
  return [...server, ...KNOWN_GENRES.filter((g) => !ids.has(g.id))];
}

const CARD_W = 104;
const SHOT_H = 138;
const PREVIEW_H = 58;

/**
 * GAME world v2 (owner, 2026-12-19): the game types as a horizontal shelf of
 * "cartridges", each showing a real capture from SINA's game builder (an
 * animated preview where no capture exists yet). Tapping one picks that type
 * for the builder below.
 */
export default function GenreTiles({
  genres,
  selected,
  onSelect,
  color,
  light,
  active,
  persian,
}: {
  genres: GameGenreInfo[];
  selected?: string;
  onSelect?: (id: string) => void;
  color: string;
  light: string;
  active: boolean;
  persian?: boolean;
  /** Kept for callers; the shelf scrolls horizontally. */
  width?: number;
}) {
  const t = useLoop(2600, active, 0.3);
  // Owner 2026-12-21: action types get cartridges; casual ones are text only, de-emphasised.
  const pro = genres.filter((g) => !CASUAL_GENRES.includes(g.id));
  const casual = genres.filter((g) => CASUAL_GENRES.includes(g.id));
  const list = persian ? [...pro].reverse() : pro;
  const casualGroup = casual.length ? (
    <View key="casual" style={styles.casual} testID="genre-casual">
      <Text style={[styles.casualHead, persian ? styles.rtl : null]}>{persian ? '+ ژانرهای سبک' : '+ casual genres'}</Text>
      {casual.map((g) => {
        const on = g.id === selected;
        return (
          <TouchableOpacity
            key={g.id}
            testID={`genre-tile-${g.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onSelect?.(g.id)}
            activeOpacity={0.8}
          >
            <Text numberOfLines={1} style={[styles.casualItem, on ? { color: light } : null, persian ? styles.rtl : null]}>{persian ? g.label.fa : g.label.en}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  ) : null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.shelf}
      testID="genre-tiles"
    >
      {persian ? casualGroup : null}
      {list.map((g, i) => {
        const on = g.id === selected;
        const shot = GENRE_SHOTS[g.id];
        return (
          <TouchableOpacity
            key={g.id}
            testID={`genre-tile-${g.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={persian ? g.label.fa : g.label.en}
            onPress={() => onSelect?.(g.id)}
            activeOpacity={0.85}
            style={[styles.card, { borderColor: on ? light : 'rgba(255,255,255,0.12)', shadowColor: on ? color : '#000' }, on ? styles.cardOn : null]}
          >
            <View style={styles.shot}>
              {shot ? (
                <Image source={shot} style={styles.shotImg} resizeMode="cover" />
              ) : (
                <View style={[styles.motifBox, { borderColor: `${light}22` }]}>
                  <Motif id={g.id} t={phased(t, (i % 5) * 0.17)} color={color} light={light} w={CARD_W - 2} />
                </View>
              )}
              <View pointerEvents="none" style={styles.shotShade} />
            </View>
            <Text numberOfLines={2} style={[styles.label, on ? { color: light } : null, persian ? styles.rtl : null]}>
              {persian ? g.label.fa : g.label.en}
            </Text>
          </TouchableOpacity>
        );
      })}
      {persian ? null : casualGroup}
    </ScrollView>
  );
}

type T = ReturnType<typeof phased>;

/** A tiny looping preview per genre, from a handful of views. */
function Motif({ id, t, color, light, w }: { id: string; t: T; color: string; light: string; w: number }) {
  const H = PREVIEW_H;
  const dot = (size: number, c = light) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: c });
  const lerp = (a: number, b: number) => t.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const hop = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -14, 0, -14, 0] });
  const wave = (amp: number) => t.interpolate({ inputRange: TURN_IN, outputRange: SIN_OUT.map((v) => v * amp) });
  switch (id) {
    case 'arena3d':
      return (
        <>
          <Animated.View style={[styles.abs, { left: w / 2 - 12, top: H / 2 - 12, width: 24, height: 24, borderWidth: 2, borderColor: light, transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]} />
          {[0, 1, 2].map((k) => (
            <Animated.View key={k} style={[styles.abs, dot(6, '#FFD36B'), { left: 8 + k * (w / 3), top: H - 14, opacity: phased(t as Animated.Value, k / 3).interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.3, 1, 0.3] }) }]} />
          ))}
        </>
      );
    case 'platformer2d':
      return (
        <>
          {[0, 1, 2].map((k) => <View key={k} style={[styles.abs, { left: 6 + k * (w / 3), bottom: 6 + k * 8, width: w / 4, height: 5, borderRadius: 2, backgroundColor: color }]} />)}
          <Animated.View style={[styles.abs, dot(9), { bottom: 12, transform: [{ translateX: lerp(8, w - 18) }, { translateY: hop }] }]} />
        </>
      );
    case 'topdown_shooter2d':
      return (
        <>
          <View style={[styles.abs, { left: w / 2 - 7, bottom: 6, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 12, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: light }]} />
          {[0, 0.33, 0.66].map((o, k) => (
            <Animated.View key={k} style={[styles.abs, { left: w / 2 - 1, width: 2, height: 7, backgroundColor: '#FFD36B', transform: [{ translateY: phased(t as Animated.Value, o).interpolate({ inputRange: [0, 1], outputRange: [H - 20, -8] }) }] }]} />
          ))}
          <Animated.View style={[styles.abs, dot(10, color), { top: 6, transform: [{ translateX: lerp(10, w - 20) }] }]} />
        </>
      );
    case 'runner2d':
      return (
        <>
          <View style={[styles.abs, { left: 0, right: 0, bottom: 8, height: 2, backgroundColor: `${light}88` }]} />
          <Animated.View style={[styles.abs, { bottom: 10, width: 8, height: 12, backgroundColor: color, transform: [{ translateX: lerp(w, -10) }] }]} />
          <Animated.View style={[styles.abs, dot(10), { left: w * 0.3, bottom: 10, transform: [{ translateY: t.interpolate({ inputRange: [0, 0.55, 0.7, 0.85, 1], outputRange: [0, 0, -16, 0, 0] }) }] }]} />
        </>
      );
    case 'runner3d':
      return (
        <>
          {[-1, 0, 1].map((k) => <View key={k} style={[styles.abs, { left: w / 2 + k * 14 - 1, top: 4, bottom: 4, width: 2, backgroundColor: `${light}55`, transform: [{ rotate: `${k * 18}deg` }] }]} />)}
          <Animated.View style={[styles.abs, dot(10), { left: w / 2 - 5, bottom: 8, transform: [{ translateX: t.interpolate({ inputRange: [0, 0.3, 0.35, 0.65, 0.7, 1], outputRange: [-16, -16, 0, 0, 16, 16] }) }] }]} />
          <Animated.View style={[styles.abs, { left: w / 2 - 4, width: 8, height: 6, backgroundColor: color, transform: [{ translateY: lerp(4, H) }, { scale: lerp(0.5, 1.4) }] }]} />
        </>
      );
    case 'match3': {
      const gem = ['#FF5FC1', '#38A8FF', '#FFD36B'];
      return (
        <View style={[styles.abs, { left: w / 2 - 27, top: H / 2 - 27, width: 54, flexDirection: 'row', flexWrap: 'wrap', gap: 3 }]}>
          {Array.from({ length: 9 }, (_, k) => (
            <Animated.View key={k} style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: gem[(k + Math.floor(k / 3)) % 3], opacity: Math.floor(k / 3) === 1 ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.25, 1] }) : 1, transform: Math.floor(k / 3) === 1 ? [{ scale: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.7, 1] }) }] : [] }} />
          ))}
        </View>
      );
    }
    case 'flyer2d':
      return (
        <>
          {[0, 0.5].map((o, k) => (
            <Animated.View key={k} style={[styles.abs, { top: 0, bottom: 0, width: 10, transform: [{ translateX: phased(t as Animated.Value, o).interpolate({ inputRange: [0, 1], outputRange: [w, -12] }) }] }]}>
              <View style={{ height: 14 + k * 8, backgroundColor: color, borderRadius: 2 }} />
              <View style={{ flex: 1 }} />
              <View style={{ height: 18 - k * 6, backgroundColor: color, borderRadius: 2 }} />
            </Animated.View>
          ))}
          <Animated.View style={[styles.abs, dot(10, '#FFD36B'), { left: w * 0.28, top: H / 2 - 5, transform: [{ translateY: wave(8) }] }]} />
        </>
      );
    case 'quiz':
      return (
        <>
          <Animated.Text style={[styles.abs, styles.quizQ, { color: light, left: 6, top: 4, transform: [{ scale: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.18, 1] }) }] }]}>?</Animated.Text>
          {[0, 1, 2].map((k) => (
            <View key={k} style={[styles.abs, { left: 28, right: 6, top: 8 + k * 15, height: 9, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' }]}>
              <Animated.View style={{ width: '100%', height: 9, backgroundColor: k === 1 ? '#5CFFB0' : color, transformOrigin: 'left', transform: [{ scaleX: phased(t as Animated.Value, k * 0.2).interpolate({ inputRange: [0, 1], outputRange: [0.1, k === 1 ? 1 : 0.6] }) }] }} />
            </View>
          ))}
        </>
      );
    case 'racing2d':
      return (
        <>
          <View style={[styles.abs, { left: w / 2 - 22, width: 44, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.06)' }]} />
          {[0, 0.33, 0.66].map((o, k) => (
            <Animated.View key={k} style={[styles.abs, { left: w / 2 - 1, width: 2, height: 10, backgroundColor: light, transform: [{ translateY: phased(t as Animated.Value, o).interpolate({ inputRange: [0, 1], outputRange: [-10, H] }) }] }]} />
          ))}
          <Animated.View style={[styles.abs, { left: w / 2 - 6, bottom: 8, width: 12, height: 18, borderRadius: 3, backgroundColor: color, transform: [{ translateX: wave(12) }] }]} />
        </>
      );
    case 'tower_defense2d':
      return (
        <>
          <View style={[styles.abs, { left: 0, right: 0, top: H / 2 - 2, height: 4, backgroundColor: `${light}44` }]} />
          <View style={[styles.abs, { left: w / 2 - 7, top: 4, width: 14, height: 16, backgroundColor: light, borderRadius: 2 }]} />
          {[0, 0.33, 0.66].map((o, k) => (
            <Animated.View key={k} style={[styles.abs, dot(8, color), { top: H / 2 - 4, transform: [{ translateX: phased(t as Animated.Value, o).interpolate({ inputRange: [0, 1], outputRange: [-8, w] }) }] }]} />
          ))}
        </>
      );
    case 'slide_puzzle':
      return (
        <View style={[styles.abs, { left: w / 2 - 25, top: H / 2 - 25, width: 50, height: 50 }]}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={[styles.abs, { width: 23, height: 23, borderRadius: 4, backgroundColor: k === 1 ? light : color, left: (k % 2) * 27, top: Math.floor(k / 2) * 27 }]} />
          ))}
          <Animated.View style={[styles.abs, { width: 23, height: 23, borderRadius: 4, backgroundColor: '#FFD36B', top: 27, left: 0, transform: [{ translateX: t.interpolate({ inputRange: [0, 0.4, 0.5, 0.9, 1], outputRange: [0, 0, 27, 27, 0] }) }] }]} />
        </View>
      );
    case 'maze':
      return (
        <>
          <View style={[styles.abs, { left: 8, right: 8, top: 6, bottom: 6, borderWidth: 2, borderColor: `${light}88`, borderRadius: 3 }]} />
          <View style={[styles.abs, { left: w * 0.35, top: 6, width: 2, height: H * 0.55, backgroundColor: `${light}88` }]} />
          <View style={[styles.abs, { left: w * 0.62, bottom: 6, width: 2, height: H * 0.55, backgroundColor: `${light}88` }]} />
          <Animated.View style={[styles.abs, dot(8, '#FFD36B'), { left: 14, top: H / 2 - 4, transform: [{ translateX: lerp(0, w - 36) }, { translateY: wave(10) }] }]} />
        </>
      );
    default:
      return <Animated.Text style={[styles.abs, styles.quizQ, { color: light, left: w / 2 - 8, top: H / 2 - 14, opacity: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 1, 0.4] }) }]}>✦</Animated.Text>;
  }
}

const styles = StyleSheet.create({
  casual: { justifyContent: 'center', paddingHorizontal: 8, gap: 3, minWidth: 104 },
  casualHead: { color: 'rgba(255,255,255,0.5)', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 2 },
  casualItem: { color: 'rgba(255,255,255,0.38)', fontSize: 10, fontWeight: '600' },
  shelf: { gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  card: {
    width: CARD_W,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: 'rgba(10, 14, 28, 0.8)',
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  cardOn: { transform: [{ translateY: -3 }] },
  shot: { width: CARD_W - 2, height: SHOT_H, backgroundColor: '#05070F' },
  shotImg: { width: CARD_W - 2, height: SHOT_H },
  shotShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 28, backgroundColor: 'rgba(5,7,15,0.35)' },
  motifBox: { position: 'absolute', left: 0, right: 0, top: (SHOT_H - PREVIEW_H) / 2, height: PREVIEW_H, borderTopWidth: 1, borderBottomWidth: 1, overflow: 'hidden' },
  label: { color: '#E9ECF5', fontSize: 10.5, lineHeight: 13, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 7, textAlign: 'center', minHeight: 40 },
  rtl: { writingDirection: 'rtl' },
  abs: { position: 'absolute' },
  quizQ: { fontSize: 22, fontWeight: '900' },
});
