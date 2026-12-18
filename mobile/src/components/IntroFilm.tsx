import React, { useCallback, useEffect, useRef, useState } from 'react';
import Pressable from '../sound/SoundPressable';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { Animated, Easing, Image, Pressable as NativePressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { sound } from '../sound/sounds';

/**
 * Opening logo film (v3), once per app launch before Home: the owner's
 * official 12 s SINA intro (vertical 720×1280 cut), with the founder credit
 * "Founder & Creative Director: M. Safarpour" fading in near the end.
 *
 * - Starts muted (no surprise sound); "Sound on" unmutes it.
 * - Skip button, or a tap on the film. It also leaves on its own when the film
 *   ends, fails, or after a safety timeout, so it never holds the app.
 * - expo-video is required lazily: without the native module (tests, old
 *   builds) the poster plays the same timed credit and leaves on time.
 * - The caller never shows it with reduce motion.
 */
export const INTRO_FILM_SECONDS = 12;
export const CREDIT_AT = 7.6;
export const INTRO_SAFETY_MS = (INTRO_FILM_SECONDS + 2.5) * 1000;

const SOURCE = require('../../assets/intro/sina-intro-vertical.mp4');
const POSTER = require('../../assets/intro/sina-intro-poster-vertical.webp');

type VideoMod = {
  useVideoPlayer: (src: number, setup?: (p: VideoPlayerLike) => void) => VideoPlayerLike;
  VideoView: React.ComponentType<Record<string, unknown>>;
};
type VideoPlayerLike = {
  muted: boolean;
  volume: number;
  play: () => void;
  addListener?: (ev: string, fn: (...a: unknown[]) => void) => { remove: () => void };
};

let videoMod: VideoMod | null | undefined;
function loadVideo(): VideoMod | null {
  if (videoMod !== undefined) return videoMod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-video') as Partial<VideoMod>;
    videoMod = m && typeof m.useVideoPlayer === 'function' && m.VideoView ? (m as VideoMod) : null;
  } catch {
    videoMod = null;
  }
  return videoMod;
}

function Film({ mod, onEnd, playerRef }: { mod: VideoMod; onEnd: () => void; playerRef: React.MutableRefObject<VideoPlayerLike | null> }) {
  const player = mod.useVideoPlayer(SOURCE, (p) => {
    p.muted = true;
    p.play();
  });
  useEffect(() => {
    playerRef.current = player;
  }, [player, playerRef]);
  useEffect(() => {
    const a = player.addListener?.('playToEnd', onEnd);
    const b = player.addListener?.('statusChange', (payload: unknown) => {
      if ((payload as { status?: string })?.status === 'error') onEnd();
    });
    return () => {
      a?.remove();
      b?.remove();
    };
  }, [player, onEnd]);
  const VideoView = mod.VideoView;
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsFullscreen={false} />;
}

export default function IntroFilm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [credit, setCredit] = useState(false);
  const [muted, setMuted] = useState(true);
  const doneRef = useRef(false);
  const playerRef = useRef<VideoPlayerLike | null>(null);
  const [fade] = useState(() => new Animated.Value(1));
  const [creditO] = useState(() => new Animated.Value(0));
  const mod = loadVideo();

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    sound.play('whoosh');
    Animated.timing(fade, { toValue: 0, duration: 600, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => onDone());
  }, [fade, onDone]);

  useEffect(() => {
    const c = setTimeout(() => setCredit(true), CREDIT_AT * 1000);
    const s = setTimeout(finish, INTRO_SAFETY_MS);
    return () => {
      clearTimeout(c);
      clearTimeout(s);
    };
  }, [finish]);

  useEffect(() => {
    if (credit) Animated.timing(creditO, { toValue: 1, duration: 900, useNativeDriver: true }).start();
  }, [credit, creditO]);

  const unmute = () => {
    const p = playerRef.current;
    if (p) {
      p.muted = false;
      p.volume = 0.85;
    }
    setMuted(false);
    void sound.setEnabled(true);
  };

  return (
    <Animated.View style={[styles.root, { opacity: fade }]} testID="intro-film" accessibilityViewIsModal accessibilityLabel={t('intro.label')}>
      <Pressable style={StyleSheet.absoluteFill} onPress={finish} accessibilityRole="button" accessibilityLabel={t('intro.skip')}>
        <Image source={POSTER} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no" />
        {mod ? <Film mod={mod} onEnd={finish} playerRef={playerRef} /> : null}
      </Pressable>
      <View pointerEvents="none" style={styles.vignette} />
      <Animated.View pointerEvents="none" style={[styles.credit, { opacity: creditO }]} testID="intro-credit">
        <Text style={styles.role}>{t('intro.role')}</Text>
        <Text style={styles.name}>{t('intro.name')}</Text>
      </Animated.View>
      <View style={styles.controls}>
        {muted && mod ? (
          <TouchableOpacity testID="intro-sound" accessibilityRole="button" onPress={unmute} style={styles.btn}>
            <Text style={styles.btnText}>{t('intro.soundOn')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity testID="intro-skip" accessibilityRole="button" onPress={finish} style={styles.btn}>
          <Text style={styles.btnText}>{t('intro.skip')}</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', zIndex: 100 },
  vignette: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 40, borderColor: 'rgba(0,0,0,0.25)' },
  credit: { position: 'absolute', left: 24, right: 24, bottom: 120, alignItems: 'center' },
  role: { color: '#F3D9A4', fontSize: 12, fontWeight: '700', letterSpacing: 1.6, textAlign: 'center' },
  name: {
    color: '#FFD36B',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 2,
    marginTop: 4,
    textAlign: 'center',
    textShadowColor: 'rgba(255, 170, 60, 0.6)',
    textShadowRadius: 12,
  },
  controls: { position: 'absolute', top: 54, right: 16, flexDirection: 'row', gap: 8 },
  btn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  btnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
