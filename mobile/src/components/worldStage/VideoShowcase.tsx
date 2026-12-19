import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { VIDEO_SCENES } from '../../media/showcase';
import { VIDEO_WORLD_FILM } from '../../media/worldFilms';
import ShowcaseReel from './ShowcaseReel';
import { useLoop } from './useLoop';

/**
 * VIDEO world v2 (owner, 2026-12-19: "the orange set + 'your film premieres
 * here' box is not good — make it premium"). Footage is the hero, like
 * Runway / Luma:
 *
 * 1. A letterboxed cinema screen plays original sci-fi scenes made for SINA
 *    (a crystal titan in a night city, a starship armada, a hover-car chase,
 *    a red-desert explorer) as a slow Ken Burns reel, with a scene title card
 *    and a running timecode.
 * 2. Under it a film strip glides past a gold playhead. The owner's film is
 *    ONE FRAME of that strip ("YOUR FILM") — part of the reel, not a box over
 *    the art. When the film is supplied (src/media/worldFilms.ts) it plays on
 *    the big screen and its frame reads NOW SHOWING.
 * 3. The six features run as chapters along the timeline, one lit at a time.
 */
type VideoMod = {
  useVideoPlayer: (src: number, setup?: (p: { muted: boolean; loop: boolean; play: () => void }) => void) => unknown;
  VideoView: React.ComponentType<Record<string, unknown>>;
};

function loadVideo(): VideoMod | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-video') as Partial<VideoMod>;
    return m && typeof m.useVideoPlayer === 'function' && m.VideoView ? (m as VideoMod) : null;
  } catch {
    return null;
  }
}

function OwnerFilm({ mod, source }: { mod: VideoMod; source: number }) {
  const player = mod.useVideoPlayer(source, (p) => {
    p.muted = true;
    p.loop = true;
    p.play();
  });
  const VideoView = mod.VideoView;
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsFullscreen={false} />;
}

const FRAME_W = 92;
const FRAME_H = 52;
const FRAME_GAP = 8;
const STRIP_MS = 26000;
const CHAPTER_MS = 2600;

/** "HH:MM:SS:FF" at 24 fps. */
export function timecode(seconds: number): string {
  const s = Math.max(0, seconds);
  const ff = Math.floor((s % 1) * 24);
  const total = Math.floor(s);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(total / 3600))}:${p(Math.floor(total / 60) % 60)}:${p(total % 60)}:${p(ff)}`;
}

export default function VideoShowcase({
  width,
  color,
  light,
  active,
  rtl,
  steps,
  stepsLabel,
  film = VIDEO_WORLD_FILM,
}: {
  width: number;
  color: string;
  light: string;
  active: boolean;
  rtl?: boolean;
  steps: string[];
  stepsLabel: string;
  film?: number | null;
}) {
  const { t } = useTranslation();
  const screenW = Math.min(width - 24, 520);
  const screenH = Math.round((screenW * 9) / 16);
  const bar = Math.round(screenH * 0.09);
  const [shot, setShot] = useState(0);
  const [clock, setClock] = useState(0);
  const [chapter, setChapter] = useState(0);
  const [title] = useState(() => new Animated.Value(1));
  const mod = film ? loadVideo() : null;

  // timecode + chapters tick while on screen
  useEffect(() => {
    if (!active) return undefined;
    const t0 = Date.now() - clock * 1000;
    const id = setInterval(() => setClock((Date.now() - t0) / 1000), 125);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => {
    if (!active || !steps.length) return undefined;
    const id = setInterval(() => setChapter((c) => (c + 1) % steps.length), CHAPTER_MS);
    return () => clearInterval(id);
  }, [active, steps.length]);
  // the title card fades in with each new shot
  useEffect(() => {
    if (!active) return;
    title.setValue(0);
    Animated.timing(title, { toValue: 1, duration: 900, delay: 250, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [shot, active, title]);

  const strip = useLoop(STRIP_MS, active);
  const frames = [
    ...VIDEO_SCENES.slice(0, 2).map((s) => ({ key: s.id, thumb: s.thumb })),
    { key: 'slot', thumb: null },
    ...VIDEO_SCENES.slice(2).map((s) => ({ key: s.id, thumb: s.thumb })),
  ];
  const cycle = frames.length * (FRAME_W + FRAME_GAP);
  const copies = Math.ceil(width / cycle) + 1;
  const shift = strip.interpolate({ inputRange: [0, 1], outputRange: rtl ? [-cycle, 0] : [0, -cycle] });
  const scene = VIDEO_SCENES[shot % VIDEO_SCENES.length];

  return (
    <View style={StyleSheet.absoluteFill} testID="video-showcase">
      {/* 1 · the cinema screen */}
      <View style={[styles.screen, { width: screenW + 2, borderColor: `${light}55`, shadowColor: color }]} testID={film ? 'video-film' : 'video-reel'}>
        <View style={{ width: screenW, height: screenH, overflow: 'hidden', borderRadius: 13, backgroundColor: '#000' }}>
          {film && mod ? (
            <OwnerFilm mod={mod} source={film} />
          ) : (
            <ShowcaseReel shots={VIDEO_SCENES.map((s, i) => ({ source: s.still, pan: i % 2 ? -1 : 1 }))} width={screenW} height={screenH} active={active} onShot={setShot} testID="video-scene-reel" />
          )}
          {/* scope letterbox */}
          <View pointerEvents="none" style={[styles.bar, { top: 0, height: bar }]} />
          <View pointerEvents="none" style={[styles.bar, { bottom: 0, height: bar }]} />
          <Text style={[styles.timecode, { top: Math.max(2, bar / 2 - 6) }]}>{timecode(clock)}</Text>
          {film ? null : (
            <Animated.View style={[styles.titleCard, { bottom: bar + 8, opacity: title }, rtl ? styles.titleCardRtl : null]}>
              <Text style={[styles.sceneNo, { color: light }]}>{`SC ${String((shot % VIDEO_SCENES.length) + 1).padStart(2, '0')}`}</Text>
              <Text style={styles.sceneTitle}>{scene.title}</Text>
            </Animated.View>
          )}
        </View>
      </View>

      {/* 2 · the film strip, gliding past the playhead */}
      <View style={[styles.strip, { top: screenH + 34 }]} testID="video-film-strip" accessible accessibilityLabel={t('world.video.reelLabel')}>
        <View style={styles.perfRow}>{Array.from({ length: Math.ceil(width / 14) }, (_, i) => <View key={i} style={styles.perf} />)}</View>
        <Animated.View style={[styles.frames, { transform: [{ translateX: shift }] }]}>
          {Array.from({ length: copies + 1 }, (_, c) =>
            frames.map((f) =>
              f.thumb ? (
                <Image key={`${c}-${f.key}`} source={f.thumb} style={styles.frame} resizeMode="cover" />
              ) : (
                <View key={`${c}-slot`} style={[styles.frame, styles.slot, { borderColor: light, shadowColor: color }]} testID={c === 0 ? 'video-film-slot' : undefined}>
                  <Text style={[styles.slotGlyph, { color: light }]}>{film ? '▶' : '+'}</Text>
                  <Text style={[styles.slotText, { color: light }]} numberOfLines={1}>{film ? t('world.video.nowShowing') : t('world.video.filmSlot')}</Text>
                </View>
              ),
            ),
          )}
        </Animated.View>
        <View style={styles.perfRow}>{Array.from({ length: Math.ceil(width / 14) }, (_, i) => <View key={i} style={styles.perf} />)}</View>
        <View pointerEvents="none" style={[styles.playhead, { left: width / 2 - 1, backgroundColor: '#FFD36B', shadowColor: '#FFB547' }]} />
      </View>

      {/* 3 · the six features as chapters on the timeline */}
      <View style={[styles.chapters, { top: screenH + 34 + FRAME_H + 40 }, rtl ? styles.rowRtl : null]} testID="world-steps" accessible accessibilityLabel={`${stepsLabel}: ${steps.join(', ')}`}>
        {steps.map((s, i) => {
          const on = i === chapter;
          return (
            <View key={`${i}-${s}`} testID={`world-step-${i}`} style={[styles.chapter, on ? { borderColor: light, backgroundColor: `${color}33` } : null]}>
              <View style={[styles.chapterTick, { backgroundColor: on ? light : 'rgba(255,255,255,0.25)' }]} />
              <Text numberOfLines={1} style={[styles.chapterText, on ? { color: '#FFFFFF' } : null, rtl ? styles.rtlText : null]}>{s}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 18,
    alignSelf: 'center',
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  bar: { position: 'absolute', left: 0, right: 0, backgroundColor: '#000' },
  timecode: { position: 'absolute', right: 12, color: 'rgba(255,255,255,0.75)', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, fontVariant: ['tabular-nums'] },
  titleCard: { position: 'absolute', left: 14 },
  titleCardRtl: { left: undefined, right: 14, alignItems: 'flex-end' },
  sceneNo: { fontSize: 9, fontWeight: '900', letterSpacing: 2.4 },
  sceneTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 3, textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 8 },
  strip: { position: 'absolute', left: 0, right: 0, height: FRAME_H + 28, backgroundColor: 'rgba(4, 5, 10, 0.92)', justifyContent: 'center', overflow: 'hidden', borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  perfRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 4, height: 6, marginVertical: 4 },
  perf: { width: 8, height: 5, borderRadius: 1.5, backgroundColor: 'rgba(255,255,255,0.16)' },
  frames: { flexDirection: 'row', gap: FRAME_GAP, height: FRAME_H, paddingHorizontal: FRAME_GAP / 2 },
  frame: { width: FRAME_W, height: FRAME_H, borderRadius: 3, opacity: 0.9 },
  slot: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 196, 107, 0.08)', shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  slotGlyph: { fontSize: 16, fontWeight: '900', lineHeight: 18 },
  slotText: { fontSize: 8, fontWeight: '900', letterSpacing: 1.4, marginTop: 2 },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, shadowOpacity: 1, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  chapters: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  rowRtl: { flexDirection: 'row-reverse' },
  chapter: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(10, 14, 28, 0.6)' },
  chapterTick: { width: 6, height: 6, borderRadius: 3 },
  chapterText: { color: 'rgba(233,236,245,0.7)', fontSize: 10.5, fontWeight: '800' },
  rtlText: { writingDirection: 'rtl' },
});
