import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import Pressable from '../sound/SoundPressable';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { COSMOS_ART } from '../cosmosArt';
import { SPRING_SOFT } from '../motion';
import { sound } from '../sound/sounds';

/**
 * The entry (owner, 2026-12-25), once per launch before Home, the same design as the web:
 * deep navy, gold dust and two light sweeps, the official S rising out of light with a glint,
 * "SINA AI STUDIO" letter by letter, the tagline in English and Persian, the founder line,
 * then a push-through into Home.
 *
 * - Music: the 12 s orchestral score starts with the reveal when sound is already on (the user
 *   chose it before); otherwise "Enter with sound" turns sound on and starts it in sync.
 * - Skip button or a tap anywhere; a safety timer always ends it.
 * - Reduce motion: a still logo card for ENTRY_STILL_MS, no movement, no music.
 */
export const ENTRY_MUTED_MS = 9000;
export const ENTRY_WITH_SCORE_MS = 11200;
export const ENTRY_STILL_MS = 1400;
export const ENTRY_EXIT_MS = 900;
const WORD = 'SINA AI STUDIO';

export default function EntrySplash({ onDone, reduceMotion = false }: { onDone: () => void; reduceMotion?: boolean }) {
  const { t, i18n } = useTranslation();
  const fa = i18n.getFixedT('fa');
  const en = i18n.getFixedT('en');
  const { width, height } = useWindowDimensions();
  // Sound already on (the user's earlier choice): the score opens with the reveal.
  const [withSound, setWithSound] = useState(() => !reduceMotion && sound.isEnabled());
  const startedAt = useRef(0);
  const done = useRef(false);
  const [mark] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [glint] = useState(() => new Animated.Value(0));
  const [sweepA] = useState(() => new Animated.Value(0));
  const [sweepB] = useState(() => new Animated.Value(0));
  const [copy] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [push] = useState(() => new Animated.Value(0));
  const [exit] = useState(() => new Animated.Value(1));
  const [letters] = useState(() => WORD.split('').map(() => new Animated.Value(reduceMotion ? 1 : 0)));

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    sound.stopIntroScore(1600);
    if (reduceMotion) { onDone(); return; }
    sound.play('whoosh');
    let left = false;
    const leave = () => { if (!left) { left = true; onDone(); } };
    setTimeout(leave, ENTRY_EXIT_MS + 500);
    Animated.parallel([
      Animated.timing(push, { toValue: 1, duration: ENTRY_EXIT_MS, easing: Easing.bezier(0.7, 0, 0.2, 1), useNativeDriver: true }),
      Animated.timing(exit, { toValue: 0, duration: ENTRY_EXIT_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start(leave);
  }, [exit, onDone, push, reduceMotion]);

  useEffect(() => {
    startedAt.current = Date.now();
    if (!reduceMotion && sound.isEnabled()) sound.startIntroScore(0);
  }, [reduceMotion]);

  // Choreography.
  useEffect(() => {
    if (reduceMotion) return undefined;
    const seq = Animated.parallel([
      Animated.timing(sweepA, { toValue: 1, duration: 2600, delay: 350, easing: Easing.bezier(0.45, 0, 0.2, 1), useNativeDriver: true }),
      Animated.sequence([Animated.delay(600), Animated.spring(mark, { toValue: 1, ...SPRING_SOFT, useNativeDriver: true })]),
      Animated.sequence([Animated.delay(2100), Animated.timing(glint, { toValue: 1, duration: 1500, easing: Easing.bezier(0.5, 0, 0.3, 1), useNativeDriver: true })]),
      Animated.stagger(55, letters.map((v) => Animated.sequence([Animated.delay(2300), Animated.spring(v, { toValue: 1, stiffness: 260, damping: 20, mass: 1, useNativeDriver: true })]))),
      Animated.sequence([Animated.delay(3300), Animated.timing(copy, { toValue: 1, duration: 1000, easing: Easing.out(Easing.cubic), useNativeDriver: true })]),
      Animated.timing(sweepB, { toValue: 1, duration: 3200, delay: 3100, easing: Easing.bezier(0.45, 0, 0.2, 1), useNativeDriver: true }),
    ]);
    seq.start();
    return () => seq.stop();
  }, [copy, glint, letters, mark, reduceMotion, sweepA, sweepB]);

  // Safety / end timer (longer once the score plays, so its phrase lands).
  useEffect(() => {
    const total = reduceMotion ? ENTRY_STILL_MS : withSound ? ENTRY_WITH_SCORE_MS : ENTRY_MUTED_MS;
    const id = setTimeout(finish, Math.max(400, total - (Date.now() - startedAt.current)));
    return () => clearTimeout(id);
  }, [finish, reduceMotion, withSound]);

  useEffect(() => () => sound.stopIntroScore(0), []);

  const soundOn = () => {
    void sound.setEnabled(true).then(() => {
      if (sound.startIntroScore(Math.max(0, (Date.now() - startedAt.current) / 1000 - 0.2))) setWithSound(true);
    });
  };

  const markSize = Math.min(width * 0.42, 200);
  const sweep = (v: Animated.Value, angle: string) => ({
    opacity: v.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
    transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.9, width * 1.2] }) }, { rotate: angle }],
  });

  return (
    <Animated.View style={[styles.root, { opacity: exit }]} testID="entry-splash" accessibilityViewIsModal accessibilityLabel={t('pro.entry.label')}>
      <Image source={COSMOS_ART.backdrop} style={[StyleSheet.absoluteFill, styles.sky]} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no" />
      <View style={styles.glow} pointerEvents="none" />
      {!reduceMotion && (
        <>
          <Animated.View pointerEvents="none" style={[styles.sweep, { height: height * 1.6, top: -height * 0.3 }, sweep(sweepA, '18deg')]} />
          <Animated.View pointerEvents="none" style={[styles.sweep, styles.sweepThin, { height: height * 1.6, top: -height * 0.3 }, sweep(sweepB, '-14deg')]} />
        </>
      )}
      <Pressable style={StyleSheet.absoluteFill} onPress={finish} accessibilityRole="button" accessibilityLabel={t('pro.entry.skip')}>
        <Animated.View
          style={[styles.stage, { transform: [{ scale: push.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }]}
          pointerEvents="none"
        >
          <Animated.View
            testID="entry-mark"
            style={{
              width: markSize, height: markSize * 1.1,
              opacity: mark,
              transform: [{ scale: mark.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) }, { translateY: mark.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
            }}
          >
            <View style={[styles.halo, { width: markSize * 1.8, height: markSize * 1.8, borderRadius: markSize, left: -markSize * 0.4, top: -markSize * 0.3 }]} />
            <Image source={COSMOS_ART.brandMark} style={styles.fill} resizeMode="contain" />
            {!reduceMotion && (
              <Animated.View
                style={[styles.glint, {
                  height: markSize * 1.2,
                  opacity: glint.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 0.9, 0.9, 0] }),
                  transform: [{ translateX: glint.interpolate({ inputRange: [0, 1], outputRange: [-markSize * 0.6, markSize * 1.1] }) }, { rotate: '20deg' }],
                }]}
              />
            )}
          </Animated.View>
          <View style={styles.wordRow} accessible accessibilityRole="header" accessibilityLabel={WORD}>
            {WORD.split('').map((c, i) => (
              <Animated.Text
                key={i}
                style={[styles.letter, {
                  opacity: letters[i],
                  transform: [{ translateY: letters[i].interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale: letters[i].interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
                }]}
              >
                {c === ' ' ? '\u00a0' : c}
              </Animated.Text>
            ))}
          </View>
          <Animated.View style={{ opacity: copy, alignItems: 'center', transform: [{ translateY: copy.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
            <View style={styles.rule} />
            <Text style={styles.tag}>{en('pro.entry.tagline')}</Text>
            <Text style={[styles.tag, styles.tagFa]}>{fa('pro.entry.tagline')}</Text>
            <Text style={styles.founder}>{en('pro.entry.founder')}</Text>
          </Animated.View>
        </Animated.View>
      </Pressable>
      <View style={styles.barTop} pointerEvents="none" />
      <View style={styles.barBottom} pointerEvents="none" />
      <View style={styles.controls}>
        {!withSound && !reduceMotion ? (
          <TouchableOpacity testID="entry-sound" accessibilityRole="button" onPress={soundOn} style={[styles.btn, styles.btnGold]}>
            <Text style={styles.btnGoldText}>♪  {t('pro.entry.soundOn')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity testID="entry-skip" accessibilityRole="button" onPress={finish} style={styles.btn}>
          <Text style={styles.btnText}>{t('pro.entry.skip')}</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#03050D', zIndex: 100 },
  sky: { opacity: 0.55 },
  glow: { position: 'absolute', left: '10%', right: '10%', top: '22%', height: '40%', borderRadius: 400, backgroundColor: 'rgba(255, 190, 90, 0.10)' },
  sweep: { position: 'absolute', left: 0, width: 110, backgroundColor: 'rgba(255, 220, 150, 0.16)' },
  sweepThin: { width: 60, backgroundColor: 'rgba(255, 236, 200, 0.12)' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  fill: { width: '100%', height: '100%' },
  halo: { position: 'absolute', backgroundColor: 'rgba(255, 196, 92, 0.16)' },
  glint: { position: 'absolute', top: -10, left: 0, width: 26, backgroundColor: 'rgba(255, 250, 230, 0.55)' },
  wordRow: { flexDirection: 'row', marginTop: 22 },
  letter: { color: '#F5C451', fontSize: 26, fontWeight: '900', letterSpacing: 3, textShadowColor: 'rgba(255, 170, 60, 0.6)', textShadowRadius: 14 },
  rule: { width: 180, height: 1, backgroundColor: 'rgba(255, 205, 110, 0.85)', marginTop: 16, marginBottom: 12 },
  tag: { color: '#F3DFB0', fontSize: 15, textAlign: 'center' },
  tagFa: { marginTop: 4, writingDirection: 'rtl', color: '#E9D3A1' },
  founder: { marginTop: 16, color: 'rgba(243, 217, 164, 0.72)', fontSize: 10, letterSpacing: 3, fontWeight: '700' },
  barTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 44, backgroundColor: '#000' },
  barBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 44, backgroundColor: '#000' },
  controls: { position: 'absolute', bottom: 64, left: 16, right: 16, flexDirection: 'row', justifyContent: 'center', gap: 10 },
  btn: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.32)', backgroundColor: 'rgba(6, 10, 24, 0.6)' },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  btnGold: { backgroundColor: '#F5B83D', borderColor: '#FFE08A', shadowColor: '#F5B83D', shadowOpacity: 0.6, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  btnGoldText: { color: '#1B1205', fontSize: 13, fontWeight: '900' },
});
