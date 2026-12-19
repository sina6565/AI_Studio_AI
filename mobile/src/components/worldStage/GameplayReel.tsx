import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { GAME_STILLS, GAMEPLAY_REEL } from '../../media/showcase';
import ShowcaseReel from './ShowcaseReel';

/**
 * GAME world showcase (mobile v2, owner 2026-12-19: "real game footage, the
 * site's approach is better"): a cinematic monitor playing SINA's own
 * gameplay reel — the landing's live in-engine scenes plus real builds from
 * the Godot game builder — as a muted loop, with a broadcast "LIVE GAMEPLAY"
 * tag, a soft glass bezel and scanlines. Where video can't play (web
 * preview, tests) the same footage runs as a stills reel.
 */
type VideoMod = {
  useVideoPlayer: (src: number, setup?: (p: { muted: boolean; loop: boolean; play: () => void; pause?: () => void }) => void) => { play: () => void; pause?: () => void };
  VideoView: React.ComponentType<Record<string, unknown>>;
};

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

function Footage({ video, active }: { video: VideoMod; active: boolean }) {
  const player = video.useVideoPlayer(GAMEPLAY_REEL, (p) => {
    p.muted = true;
    p.loop = true;
    p.play();
  });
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
  const { t } = useTranslation();
  const h = Math.round((width * 9) / 16);
  const video = loadVideo();
  const [blink] = useState(() => new Animated.Value(1));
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
  return (
    <View style={[styles.bezel, { borderColor: `${light}66`, shadowColor: color }]} testID="gameplay-reel">
      <View style={{ width: width - 2, height: h, borderRadius: 15, overflow: 'hidden', backgroundColor: '#000' }}>
        {video ? (
          <Footage video={video} active={active} />
        ) : (
          <ShowcaseReel shots={GAME_STILLS.map((source) => ({ source }))} width={width - 2} height={h} active={active} holdMs={3200} testID="gameplay-stills" />
        )}
        {/* broadcast scanlines + bottom shade for the caption */}
        <View pointerEvents="none" style={styles.scan} />
        <View pointerEvents="none" style={styles.shade} />
        <View style={styles.liveTag}>
          <Animated.View style={[styles.liveDot, { opacity: blink }]} />
          <Text style={styles.liveText}>{t('world.game.reelLive')}</Text>
        </View>
        <Text style={[styles.caption, { color: light }]} numberOfLines={1}>{t('world.game.reelCaption')}</Text>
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
    shadowOpacity: 0.55,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  scan: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.06)' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 44, backgroundColor: 'rgba(0,0,0,0.38)' },
  liveTag: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF3B4E' },
  liveText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 1.6 },
  caption: { position: 'absolute', left: 12, right: 12, bottom: 12, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
});
