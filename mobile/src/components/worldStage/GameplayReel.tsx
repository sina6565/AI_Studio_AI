import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PRO_GAMES } from '../../media/showcase';

/**
 * GAME world showcase (owner, 2026-12-21: "show the rally prominently, and
 * games that look professional"). One big glass screen plays the active
 * clip as a muted loop — SINA's desert rally leads — and a rail of five
 * thumbnails (rally, fighting duel, space shooter, 3D arena, 3D runner)
 * switches it; it also moves on by itself. Where video can't play (web
 * preview, tests) the clip's poster frame shows.
 */
type Player = { play: () => void; pause?: () => void; replace?: (src: number) => void; muted: boolean; loop: boolean };
type VideoMod = {
  useVideoPlayer: (src: number, setup?: (p: Player) => void) => Player;
  VideoView: React.ComponentType<Record<string, unknown>>;
};

/** How long each clip stays on the screen; the rally holds for two passes. */
export const holdMs = (id: string): number => (id === 'rally' ? 15000 : 8000);
export const nextGame = (i: number, n = PRO_GAMES.length): number => (i + 1) % n;

let mod: VideoMod | null | undefined;
function loadVideo(): VideoMod | null {
  if (mod !== undefined) return mod;
  if (Platform.OS === 'web') {
    mod = null;
    return mod;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-video') as Partial<VideoMod>;
    mod = m && typeof m.useVideoPlayer === 'function' && m.VideoView ? (m as VideoMod) : null;
  } catch {
    mod = null;
  }
  return mod;
}

function Footage({ video, active, clip }: { video: VideoMod; active: boolean; clip: number }) {
  const player = video.useVideoPlayer(clip, (p) => {
    p.muted = true;
    p.loop = true;
    p.play();
  });
  useEffect(() => {
    try {
      player.replace?.(clip);
      player.loop = true;
      if (active) player.play();
    } catch {
      /* ignore */
    }
  }, [clip, player, active]);
  useEffect(() => {
    try {
      if (active) player.play();
      else player.pause?.();
    } catch {
      /* ignore */
    }
  }, [active, player]);
  const VideoView = video.VideoView;
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsFullscreen={false} />;
}

export default function GameplayReel({ width, color, light, active }: { width: number; color: string; light: string; active: boolean }) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const lang = fa ? 'fa' : 'en';
  const h = Math.round((width * 9) / 16);
  const video = loadVideo();
  const [k, setK] = useState(0);
  const game = PRO_GAMES[k];
  const [blink] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!active) return undefined;
    const id = setTimeout(() => setK((v) => nextGame(v)), holdMs(game.id));
    return () => clearTimeout(id);
  }, [active, k, game.id]);

  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.25, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, blink]);

  const gap = 6;
  const thumbW = Math.floor((width - gap * (PRO_GAMES.length - 1)) / PRO_GAMES.length);
  const rail = fa ? [...PRO_GAMES].reverse() : PRO_GAMES;

  return (
    <View testID="gameplay-reel">
      <View style={[styles.bezel, { borderColor: `${light}66`, shadowColor: color }]} testID="game-screen">
        <View style={{ width: width - 2, height: h, borderRadius: 15, overflow: 'hidden', backgroundColor: '#000' }}>
          {video ? (
            <Footage video={video} active={active} clip={game.clip} />
          ) : (
            <Image source={game.poster} style={StyleSheet.absoluteFill} resizeMode="cover" testID={`game-poster-${game.id}`} />
          )}
          <View pointerEvents="none" style={styles.sheen} />
          <View pointerEvents="none" style={styles.shade} />
          <View style={[styles.liveTag, fa ? { left: undefined, right: 10 } : null]}>
            <Animated.View style={[styles.liveDot, { opacity: blink }]} />
            <Text style={styles.liveText}>{t('world.game.reelLive')}</Text>
          </View>
          <View style={[styles.label, fa ? { alignItems: 'flex-end' } : null]}>
            <Text style={styles.title} numberOfLines={1} testID="game-title">{game.title[lang]}</Text>
            <Text style={[styles.genre, { color: light }]} numberOfLines={1}>{game.genre[lang]}</Text>
          </View>
        </View>
      </View>
      <View style={[styles.rail, { gap }]} testID="game-rail">
        {rail.map((g) => {
          const on = g.id === game.id;
          return (
            <Pressable
              key={g.id}
              testID={`game-thumb-${g.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={g.title[lang]}
              onPress={() => setK(PRO_GAMES.findIndex((x) => x.id === g.id))}
              style={[styles.thumb, { width: thumbW, height: Math.round((thumbW * 9) / 16), borderColor: on ? light : 'rgba(255,255,255,0.18)', opacity: on ? 1 : 0.6 }]}
            >
              <Image source={g.poster} style={StyleSheet.absoluteFill} resizeMode="cover" />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bezel: {
    alignSelf: 'center',
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: 'rgba(6, 8, 18, 0.9)',
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '40%', backgroundColor: 'rgba(255,255,255,0.05)' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 58, backgroundColor: 'rgba(0,0,0,0.45)' },
  liveTag: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF3B4E' },
  liveText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 1.6 },
  label: { position: 'absolute', left: 12, right: 12, bottom: 10 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', letterSpacing: 0.3 },
  genre: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginTop: 2 },
  rail: { flexDirection: 'row', justifyContent: 'center', marginTop: 10 },
  thumb: { borderRadius: 8, borderWidth: 1.5, overflow: 'hidden', backgroundColor: '#05060D' },
});
