import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { VIDEO_WORLD_FILM } from '../../media/worldFilms';

/**
 * VIDEO world screen: a glass 16:9 "cinema screen" standing on the platform.
 * It plays the owner's film from VIDEO_WORLD_FILM (src/media/worldFilms.ts,
 * one asset path) as a muted loop, or shows a clean placeholder until the
 * film is supplied. expo-video is required lazily (no native module → placeholder).
 */
type VideoMod = {
  useVideoPlayer: (src: number, setup?: (p: { muted: boolean; loop: boolean; play: () => void }) => void) => unknown;
  VideoView: React.ComponentType<Record<string, unknown>>;
};

function loadVideo(): VideoMod | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-video') as Partial<VideoMod>;
    return m && typeof m.useVideoPlayer === 'function' && m.VideoView ? (m as VideoMod) : null;
  } catch {
    return null;
  }
}

function Film({ mod, source }: { mod: VideoMod; source: number }) {
  const player = mod.useVideoPlayer(source, (p) => {
    p.muted = true;
    p.loop = true;
    p.play();
  });
  const VideoView = mod.VideoView;
  return <VideoView player={player} style={styles.fill} contentFit="cover" nativeControls={false} allowsFullscreen={false} />;
}

export default function VideoFilmSlot({ width, color, light, active, rtl, film = VIDEO_WORLD_FILM }: { width: number; color: string; light: string; active: boolean; rtl?: boolean; film?: number | null }) {
  const { t } = useTranslation();
  const h = (width * 9) / 16;
  const [scan] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!active || film) return undefined;
    const loop = Animated.loop(Animated.timing(scan, { toValue: 1, duration: 3800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active, film, scan]);
  const mod = film ? loadVideo() : null;
  return (
    <View style={[styles.frame, { width, height: h, borderColor: light, shadowColor: color }]} testID={film ? 'video-film' : 'video-film-slot'}>
      {film && mod ? (
        <Film mod={mod} source={film} />
      ) : (
        <View style={styles.placeholder}>
          <Animated.View style={[styles.scan, { backgroundColor: light, transform: [{ translateY: scan.interpolate({ inputRange: [0, 1], outputRange: [0, h] }) }] }]} />
          <View style={[styles.play, { borderColor: light }]}>
            <Text style={[styles.playGlyph, { color: light }]}>▶</Text>
          </View>
          <Text style={[styles.title, rtl ? styles.rtl : null]}>{t('world.video.filmSlot')}</Text>
          <Text style={styles.meta}>16:9 · SLOT 01</Text>
        </View>
      )}
      <View style={[styles.corner, styles.tl, { borderColor: light }]} />
      <View style={[styles.corner, styles.tr, { borderColor: light }]} />
      <View style={[styles.corner, styles.bl, { borderColor: light }]} />
      <View style={[styles.corner, styles.br, { borderColor: light }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  frame: { borderRadius: 14, borderWidth: 1, overflow: 'hidden', backgroundColor: 'rgba(6, 8, 18, 0.82)', shadowOpacity: 0.85, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 10 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scan: { position: 'absolute', left: 0, right: 0, top: 0, height: 1, opacity: 0.35 },
  play: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  playGlyph: { fontSize: 15, marginLeft: 3 },
  title: { color: '#F2F5FF', fontSize: 12, fontWeight: '800', marginTop: 8, letterSpacing: 0.4 },
  rtl: { writingDirection: 'rtl' },
  meta: { color: 'rgba(242,245,255,0.5)', fontSize: 8, fontWeight: '800', letterSpacing: 2, marginTop: 3 },
  corner: { position: 'absolute', width: 12, height: 12 },
  tl: { top: 6, left: 6, borderTopWidth: 2, borderLeftWidth: 2 },
  tr: { top: 6, right: 6, borderTopWidth: 2, borderRightWidth: 2 },
  bl: { bottom: 6, left: 6, borderBottomWidth: 2, borderLeftWidth: 2 },
  br: { bottom: 6, right: 6, borderBottomWidth: 2, borderRightWidth: 2 },
});
