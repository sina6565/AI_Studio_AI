import React, { useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity as NativeTouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import api, { type PlusFeature } from '../services/api';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import { colors } from '../theme';

/**
 * A sealed world: shown instead of a Plus builder (game, website, 3D) to a
 * free user while Plus gating is on. Three ways in: SINA Plus, a credit pass,
 * or rewarded ads for the credits.
 */
export interface PlusLockCardProps {
  feature: PlusFeature;
  color: string;
  light: string;
  cost?: number;
  hours?: number;
  passEnabled?: boolean;
  onUnlocked: () => void | Promise<void>;
  onEarn: () => void;
}

export default function PlusLockCard({ feature, color, light, cost = 30, hours = 24, passEnabled = true, onUnlocked, onEarn }: PlusLockCardProps) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa');
  const motion = useMotionAllowed();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [glow] = useState(() => new Animated.Value(0));
  const num = (n: number) => (fa ? n.toLocaleString('fa-IR') : String(n));

  useEffect(() => {
    if (!motion) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [glow, motion]);

  const buyPass = async () => {
    if (typeof api.buyFeaturePass !== 'function') return;
    setBusy(true);
    setError('');
    try {
      await api.buyFeaturePass(feature);
      await onUnlocked();
    } catch (e) {
      const code = (e as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;
      setError(code === 'INSUFFICIENT_CREDITS' ? t('plus.notEnough', { cost: num(cost) }) : t('plus.error'));
    } finally {
      setBusy(false);
    }
  };

  const rtl = fa ? styles.rtl : null;
  return (
    <View style={[styles.card, { borderColor: color }]} testID="plus-lock">
      <Animated.View style={[styles.seal, { shadowColor: color, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }), transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }]}>
        <Text style={styles.sealGlyph}>✦</Text>
      </Animated.View>
      <Text style={[styles.kicker, { color: light }]}>{t('plus.kicker')}</Text>
      <Text style={[styles.title, rtl]} accessibilityRole="header">{t(`plus.features.${feature}.title`)}</Text>
      <Text style={[styles.body, rtl]}>{t(`plus.features.${feature}.body`)}</Text>
      <TouchableOpacity testID="plus-lock-upgrade" accessibilityRole="button" style={styles.gold} onPress={onEarn}>
        <Text style={styles.goldText}>{t('plus.upgrade')}</Text>
      </TouchableOpacity>
      {passEnabled ? (
        <TouchableOpacity testID="plus-lock-pass" accessibilityRole="button" disabled={busy} style={[styles.pass, { borderColor: color }]} onPress={buyPass}>
          <Text style={styles.passText}>{t('plus.pass', { cost: num(cost), hours: num(hours) })}</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity testID="plus-lock-ads" accessibilityRole="button" style={styles.ghost} onPress={onEarn}>
        <Text style={styles.ghostText}>{t('plus.watchAds')}</Text>
      </TouchableOpacity>
      {error ? <Text style={[styles.error, rtl]}>{error}</Text> : null}
      <Text style={[styles.note, rtl]}>{t('plus.note')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 18, padding: 22, paddingTop: 44, borderRadius: 22, borderWidth: 1, backgroundColor: 'rgba(8, 10, 24, 0.88)', alignItems: 'center' },
  seal: { position: 'absolute', top: -30, width: 60, height: 60, borderRadius: 30, backgroundColor: '#1a1530', borderWidth: 1.5, borderColor: '#FFD36B', alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.9, shadowRadius: 18, elevation: 10 },
  sealGlyph: { color: '#FFD36B', fontSize: 26, fontWeight: '900' },
  kicker: { fontSize: 11, fontWeight: '900', letterSpacing: 2.4, marginBottom: 8 },
  title: { color: colors.text, fontSize: 21, fontWeight: '900', textAlign: 'center', marginBottom: 8 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 22, textAlign: 'center', marginBottom: 18 },
  gold: { alignSelf: 'stretch', paddingVertical: 15, borderRadius: 14, backgroundColor: '#F5A524', alignItems: 'center' },
  goldText: { color: '#2A1500', fontSize: 15, fontWeight: '900' },
  pass: { alignSelf: 'stretch', marginTop: 10, paddingVertical: 13, borderRadius: 14, borderWidth: 1, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.04)' },
  passText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  ghost: { alignSelf: 'stretch', marginTop: 10, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(57,168,255,0.45)', alignItems: 'center' },
  ghostText: { color: '#D8ECFF', fontSize: 14, fontWeight: '700' },
  error: { color: '#FFB4A8', marginTop: 10, textAlign: 'center' },
  note: { color: colors.subtle, fontSize: 12, lineHeight: 18, marginTop: 14, textAlign: 'center' },
  rtl: { writingDirection: 'rtl', textAlign: 'center' },
});
