import React, { useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import SinaAvatar from './SinaAvatar';
import { useTypewriter } from '../hooks/useTypewriter';
import type { GuideTopicId } from '../guide';
import { colors } from '../theme';
import { hasSeenGreeting, markGreetingSeen } from '../firstRun';
import { sound } from '../sound/sounds';
import { speakSina, stopSina } from '../voice/sinaVoice';

const QUICK: GuideTopicId[] = ['game', 'music', 'threeD'];
export const FOLD_AFTER_MS = 9000;

/**
 * SINA floating on Home: it greets once with a short line and three quick
 * picks, then folds into a small glowing orb that opens the full guide.
 */
export default function SinaGuideBubble({
  active,
  onOpenGuide,
  onPickTopic,
  bottom = 16,
}: {
  active: boolean;
  onOpenGuide: () => void;
  onPickTopic: (topic: GuideTopicId) => void;
  bottom?: number;
}) {
  const { t, i18n } = useTranslation();
  const isPersian = i18n.language?.startsWith('fa');
  // null until we know whether this install has already been greeted (no flash of the bubble).
  const [open, setOpen] = useState<boolean | null>(null);
  const [appear] = useState(() => new Animated.Value(active ? 0 : 1));
  const { shown, talking } = useTypewriter(t('guide.greetingShort'), active && open === true);

  useEffect(() => {
    let alive = true;
    void hasSeenGreeting().then((seen) => { if (alive) setOpen((o) => (o === null ? !seen : o)); });
    return () => { alive = false; };
  }, []);

  // SINA introduces itself with its voice (phone TTS) the first time, if sound is on
  const lang: 'en' | 'fa' = isPersian ? 'fa' : 'en';
  const introduce = () => void speakSina(t('guide.voiceIntro'), lang, i18n.getFixedT('en')('guide.voiceIntro'));
  useEffect(() => {
    if (open === true && sound.isEnabled()) introduce();
    return () => {
      void stopSina();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // once folded or closed, later launches start with just the orb
  useEffect(() => {
    if (open === false) void markGreetingSeen();
  }, [open]);

  // fold into the orb a while after the greeting, so it never sits over Home for long
  useEffect(() => {
    // also under reduce motion: the greeting is shown whole, then folds the same way
    if (!open || talking) return undefined;
    const timer = setTimeout(() => setOpen(false), FOLD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [open, talking]);

  useEffect(() => {
    if (!active) {
      appear.setValue(1);
      return;
    }
    Animated.timing(appear, { toValue: 1, duration: 700, delay: 500, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start();
  }, [active, appear]);

  const rtl = isPersian ? styles.rtlText : null;

  return (
    <Animated.View
      pointerEvents="box-none"
      testID="sina-guide-bubble"
      style={[
        styles.wrap,
        isPersian ? { left: 10, flexDirection: 'row' } : { right: 10, flexDirection: 'row-reverse' },
        { bottom },
        { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] },
      ]}
    >
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('guide.open')}
        onPress={onOpenGuide}
        testID="sina-orb"
        style={styles.orb}
      >
        <SinaAvatar size={ORB} talking={talking} active={active} satellite={false} tricks />
      </TouchableOpacity>
      {open === true ? (
        <View style={styles.bubble} testID="sina-greeting">
          <TouchableOpacity accessibilityRole="button" onPress={onOpenGuide} style={styles.bubbleTap} testID="sina-greeting-open">
            <Text style={[styles.name, rtl]}>✦ SINA</Text>
            <Text style={[styles.text, rtl]} numberOfLines={3} accessibilityLabel={t('guide.greetingShort')}>{shown}</Text>
          </TouchableOpacity>
          <View style={[styles.chips, isPersian && styles.rowRtl]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('guide.listen')} onPress={introduce} style={[styles.chip, styles.listenChip]} testID="sina-listen">
              <Text style={styles.chipText}>🔊 {t('guide.listen')}</Text>
            </TouchableOpacity>
            {QUICK.map((id) => (
              <TouchableOpacity key={id} accessibilityRole="button" onPress={() => onPickTopic(id)} style={styles.chip} testID={`sina-quick-${id}`}>
                <Text style={styles.chipText}>{t(`guide.topics.${id}.chip`)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('guide.close')}
            onPress={() => setOpen(false)}
            hitSlop={10}
            style={[styles.close, isPersian ? { left: 6 } : { right: 6 }]}
            testID="sina-greeting-close"
          >
            <Text style={styles.closeText}>×</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </Animated.View>
  );
}

const ORB = 64;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'flex-end', gap: 6, maxWidth: 330 },
  bubble: {
    flexShrink: 1,
    maxWidth: 250,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(143, 243, 255, 0.5)',
    backgroundColor: 'rgba(8, 16, 34, 0.94)',
    shadowColor: '#56D9F5',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  close: { position: 'absolute', top: 2, width: 22, height: 24, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  closeText: { color: colors.muted, fontSize: 18, fontWeight: '700' },
  bubbleTap: { paddingEnd: 14 },
  name: { color: colors.gold, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  text: { color: colors.text, fontSize: 13, lineHeight: 19, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  rowRtl: { flexDirection: 'row-reverse' },
  listenChip: { borderColor: 'rgba(143, 243, 255, 0.6)' },
  chip: { minHeight: 28, paddingHorizontal: 9, borderRadius: 14, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.04)' },
  chipText: { color: colors.text, fontSize: 11, fontWeight: '800' },
  orb: { width: ORB, height: ORB },
  rtlText: { writingDirection: 'rtl', textAlign: 'right', letterSpacing: 0 },
});
