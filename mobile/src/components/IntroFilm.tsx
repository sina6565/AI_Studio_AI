import React, { useCallback, useEffect, useRef, useState } from 'react';
import Pressable from '../sound/SoundPressable';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { sound } from '../sound/sounds';

/**
 * Opening logo film (v4, owner feedback 2026-12-19), once per app launch
 * before Home: the owner's official 12 s SINA intro, in its full 16:9 frame
 * (the old vertical cut was a centre crop that cut the titles off).
 *
 * 1. It opens ZOOMED OUT: the whole film frame floats small in deep space
 *    under a title card "Founder: M. Safarpur" (+ Persian line).
 * 2. The title card fades and the camera pushes in SLOWLY until the film
 *    fills the screen.
 * 3. A final, smooth push-in fades to black, and only then Home appears.
 *
 * - Starts muted (no surprise sound); "Sound on" unmutes it.
 * - Skip button, or a tap on the film, runs the final push at once. It also
 *   leaves on its own when the film ends, fails, or after a safety timeout.
 * - expo-video is required lazily: without the native module (tests, old
 *   builds, web) the poster plays the same choreography.
 * - The caller never shows it with reduce motion.
 */
export const INTRO_FILM_SECONDS = 12;
/** Title card is up from the first frame, alone on the zoomed-out film. */
export const CREDIT_AT = 0;
export const TITLE_SECONDS = 2.8;
/** The slow push-in from the zoomed-out frame to full screen. */
export const ZOOM_SECONDS = 7.6;
/** Final camera push into Home. */
export const PUSH_MS = 1400;
/** Film scale (of a full-width 16:9 frame) while zoomed out, and at the end of the push-in into the scene. */
export const ZOOM_FROM = 0.88;
export const ZOOM_TO = 2.05;
export const INTRO_SAFETY_MS = (INTRO_FILM_SECONDS + 3) * 1000;
/** Founder spelling on screen (owner, 2026-12-19): Latin "M. Safarpur" plus the Persian line. */
export const FOUNDER_LATIN = 'M. Safarpur';
export const FOUNDER_PERSIAN = 'بنیان‌گذار: م. صفارپور';

const SOURCE = require('../../assets/intro/sina-intro-wide.mp4');
const POSTER = require('../../assets/intro/sina-intro-poster.webp');
const STARS = require('../../assets/cosmos/backdrop.webp');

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
  // Web export (screenshots / previews only): the <video> ignores the scaled
  // camera box, so the poster plays the same choreography there.
  if (Platform.OS === 'web') {
    videoMod = null;
    return videoMod;
  }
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
  return <VideoView player={player} style={styles.fill} contentFit="contain" nativeControls={false} allowsFullscreen={false} />;
}

export default function IntroFilm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const [muted, setMuted] = useState(true);
  const doneRef = useRef(false);
  const playerRef = useRef<VideoPlayerLike | null>(null);
  const [fade] = useState(() => new Animated.Value(1));
  const [zoom] = useState(() => new Animated.Value(ZOOM_FROM));
  const [title] = useState(() => new Animated.Value(0));
  const [rim] = useState(() => new Animated.Value(1));
  const mod = loadVideo();

  // the film keeps its own 16:9 shape; the camera scales it
  const filmW = width;
  const filmH = (width * 9) / 16;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    sound.play('whoosh');
    // Home always arrives, even if the push animation is interrupted.
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      onDone();
    };
    setTimeout(leave, PUSH_MS + 700);
    zoom.stopAnimation((v) => {
      const from = typeof v === 'number' ? v : ZOOM_TO;
      Animated.parallel([
        Animated.timing(zoom, { toValue: Math.max(from, ZOOM_TO) * 1.22, duration: PUSH_MS, easing: Easing.bezier(0.55, 0, 0.25, 1), useNativeDriver: true }),
        Animated.timing(title, { toValue: 0, duration: 400, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: PUSH_MS, delay: PUSH_MS * 0.25, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start(leave);
    });
  }, [fade, onDone, title, zoom]);

  useEffect(() => {
    const seq = Animated.sequence([
      Animated.timing(title, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(TITLE_SECONDS * 1000 - 900),
      Animated.parallel([
        Animated.timing(title, { toValue: 0, duration: 1100, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(rim, { toValue: 0, duration: ZOOM_SECONDS * 600, useNativeDriver: true }),
        Animated.timing(zoom, { toValue: ZOOM_TO, duration: ZOOM_SECONDS * 1000, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      ]),
    ]);
    seq.start(({ finished }) => {
      if (finished) setTimeout(finish, 900);
    });
    const s = setTimeout(finish, INTRO_SAFETY_MS);
    return () => {
      seq.stop();
      clearTimeout(s);
    };
  }, [finish, rim, title, zoom]);

  const unmute = () => {
    const p = playerRef.current;
    if (p) {
      p.muted = false;
      p.volume = 0.85;
    }
    setMuted(false);
    void sound.setEnabled(true);
  };

  const titleRise = title.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });

  return (
    <Animated.View style={[styles.root, { opacity: fade }]} testID="intro-film" accessibilityViewIsModal accessibilityLabel={t('intro.label')}>
      <Image source={STARS} style={styles.fill} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no" />
      <Pressable style={StyleSheet.absoluteFill} onPress={finish} accessibilityRole="button" accessibilityLabel={t('intro.skip')}>
        <View style={styles.center} pointerEvents="none">
          <Animated.View testID="intro-camera" style={{ width: filmW, height: filmH, transform: [{ scale: zoom }] }}>
            <View style={styles.film}>
              <Image source={POSTER} style={styles.fill} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no" />
              {mod ? <Film mod={mod} onEnd={finish} playerRef={playerRef} /> : null}
            </View>
            <Animated.View style={[styles.rim, { opacity: rim }]} />
          </Animated.View>
        </View>
      </Pressable>
      <Animated.View pointerEvents="none" style={[styles.titleCard, { top: Math.max(96, height / 2 - filmH * ZOOM_FROM * 0.5 - 190), opacity: title, transform: [{ translateY: titleRise }] }]} testID="intro-credit">
        <Text style={styles.studio}>SINA AI STUDIO</Text>
        <View style={styles.rule} />
        <Text style={styles.role} testID="intro-title">FOUNDER</Text>
        <Text style={styles.name}>{FOUNDER_LATIN}</Text>
        <Text style={styles.persian}>{FOUNDER_PERSIAN}</Text>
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
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#02030A', zIndex: 100 },
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  film: { flex: 1, overflow: 'hidden', borderRadius: 22, backgroundColor: '#000' },
  rim: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 211, 107, 0.75)',
    shadowColor: '#FFB547',
    shadowOpacity: 0.7,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 0 },
  },
  titleCard: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 26,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 211, 107, 0.45)',
    backgroundColor: 'rgba(8, 10, 22, 0.62)',
  },
  studio: { color: '#F3D9A4', fontSize: 10, fontWeight: '800', letterSpacing: 4 },
  rule: { width: 48, height: 1, backgroundColor: 'rgba(255, 211, 107, 0.7)', marginVertical: 10 },
  role: { color: '#F3D9A4', fontSize: 12, fontWeight: '700', letterSpacing: 3, textAlign: 'center' },
  name: {
    color: '#FFD36B',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 2,
    marginTop: 4,
    textAlign: 'center',
    textShadowColor: 'rgba(255, 170, 60, 0.6)',
    textShadowRadius: 14,
  },
  persian: { color: '#F7E6BF', fontSize: 15, fontWeight: '700', marginTop: 6, textAlign: 'center', writingDirection: 'rtl' },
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
