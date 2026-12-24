import { hasNativeAdAdapter, showNativeRewarded } from '../nativeAds';
import useScreenAmbience from '../sound/useScreenAmbience';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { ActivityIndicator, Animated, Easing, Image, Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import { PLANET_ART } from '../cosmosArt';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../hooks/usePlan';
import api, { type AdProviderInfo, type CreditBalance, type PlusFeature } from '../services/api';
import { APP_AD_ORDER, pickAppProvider } from '../monetization';
import { getWorld, type WorldId } from '../worlds';
import { colors } from '../theme';
import { WEB_URL } from '../config';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Earn'>;

const PASSES: { feature: PlusFeature; world: WorldId }[] = [
  { feature: 'game_build', world: 'game' },
  { feature: 'website_build', world: 'web' },
  { feature: 'character_3d', world: 'character' },
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errCode = (e: unknown) => (e as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;

/**
 * Reward hall: watch rewarded ads for credits, and spend credits on a pass
 * to a Plus world. Networks are tried in order Tapsell → Adivery → AdMob,
 * each only when its native SDK is in the build; in development the server's
 * test ad (dev-mock) stands in with a visible countdown.
 */
export default function EarnScreen({ navigation, route }: Props) {
  useScreenAmbience('workspace');
  const { t, i18n } = useTranslation();
  const { authenticated } = useAuth();
  const fa = i18n.language?.startsWith('fa');
  const plan = usePlan(authenticated);
  const [balance, setBalance] = useState<CreditBalance | null>(null);
  const [providers, setProviders] = useState<AdProviderInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [test, setTest] = useState<{ total: number; left: number } | null>(null);
  const resolver = useRef<((done: boolean) => void) | null>(null);
  const [bar] = useState(() => new Animated.Value(0));
  const num = (n: number) => (fa ? n.toLocaleString('fa-IR') : String(n));
  const rtl = fa ? styles.rtl : null;

  const refresh = useCallback(async () => {
    if (!authenticated || typeof api.getCreditBalance !== 'function') return;
    const [b, p] = await Promise.all([api.getCreditBalance(), api.getAdProviders()]);
    setBalance(b);
    setProviders(p.providers);
    await plan.refresh();
  }, [authenticated, plan]);

  useEffect(() => {
    if (!authenticated || typeof api.getCreditBalance !== 'function') return undefined;
    let alive = true;
    Promise.all([api.getCreditBalance(), api.getAdProviders()]).then(
      ([b, p]) => {
        if (!alive) return;
        setBalance(b);
        setProviders(p.providers);
      },
      () => {
        if (alive) setMessage({ ok: false, text: t('earn.loadError') });
      },
    );
    return () => {
      alive = false;
    };
  }, [authenticated, t]);

  // Test-ad countdown: one tick per second; the ad "completes" at zero.
  useEffect(() => {
    if (!test) return undefined;
    const id = setTimeout(() => {
      if (test.left <= 1) {
        resolver.current?.(true);
        resolver.current = null;
        setTest(null);
      } else {
        setTest({ ...test, left: test.left - 1 });
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [test]);

  const runTestAd = (seconds: number) => new Promise<boolean>((resolve) => {
    resolver.current = resolve;
    bar.setValue(0);
    Animated.timing(bar, { toValue: 1, duration: seconds * 1000, easing: Easing.linear, useNativeDriver: false }).start();
    setTest({ total: seconds, left: seconds });
  });

  const closeTestAd = () => {
    resolver.current?.(false);
    resolver.current = null;
    setTest(null);
  };

  const provider = pickAppProvider(providers);
  const capReached = balance ? balance.ads.todayCount >= balance.ads.dailyCap : false;

  const watch = async () => {
    if (!provider) return;
    setBusy(true);
    setMessage(null);
    try {
      const session = await api.startAd(provider.id, route.params?.unlock ? `unlock_${route.params.unlock}` : 'earn_credits');
      const started = Date.now();
      let payload: Record<string, unknown> = {};
      if (provider.id === 'dev-mock') {
        if (!(await runTestAd(Math.max(1, session.minWatchSeconds)))) {
          setMessage({ ok: false, text: t('earn.skipped') });
          return;
        }
        payload = { mockCompleted: true };
      } else {
        // Store builds register the network's adapter (see nativeAds.ts).
        const proof = await showNativeRewarded(provider.id);
        if (!proof) {
          setMessage({ ok: false, text: t(hasNativeAdAdapter(provider.id) ? 'earn.skipped' : 'earn.noAd') });
          return;
        }
        payload = proof;
      }
      const wait = session.minWatchSeconds * 1000 - (Date.now() - started);
      if (wait > 0) await sleep(wait + 250);
      const res = await api.completeAd(session.sessionId, session.nonce, payload);
      setMessage({ ok: true, text: t('earn.rewarded', { count: res.credited }) });
      await refresh();
    } catch (e) {
      const code = errCode(e);
      setMessage({ ok: false, text: code === 'AD_DAILY_CAP' ? t('earn.cap') : t('earn.error') });
    } finally {
      setBusy(false);
    }
  };

  const buyPass = async (feature: PlusFeature) => {
    setBusy(true);
    setMessage(null);
    try {
      await api.buyFeaturePass(feature);
      setMessage({ ok: true, text: t('earn.passOk', { world: t(`earn.features.${feature}`) }) });
      await refresh();
    } catch (e) {
      setMessage({ ok: false, text: errCode(e) === 'INSUFFICIENT_CREDITS' ? t('plus.notEnough', { cost: num(plan.info?.featurePass?.costCredits ?? 30) }) : t('earn.error') });
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'));
  const cost = plan.info?.featurePass?.costCredits ?? 30;
  const hours = plan.info?.featurePass?.hours ?? 24;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <CosmosBackdrop tint="#F5A524" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.top, fa ? styles.rowRtl : null]}>
          <TouchableOpacity accessibilityRole="button" onPress={goBack} testID="earn-back">
            <Text style={styles.back}>{fa ? '→' : '←'}  {t('world.back')}</Text>
          </TouchableOpacity>
          <LanguageToggle />
        </View>
        <Text style={styles.kicker}>{t('earn.kicker')}</Text>
        <Text style={[styles.title, rtl]} accessibilityRole="header">{t('earn.title')}</Text>
        <Text style={[styles.sub, rtl]}>{t('earn.subtitle')}</Text>

        {!authenticated ? (
          <TouchableOpacity testID="earn-signin" accessibilityRole="button" style={styles.gold} onPress={() => navigation.navigate('Auth')}>
            <Text style={styles.goldText}>{t('earn.signIn')}</Text>
          </TouchableOpacity>
        ) : (
          <>
            <View style={styles.statRow}>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>{t('earn.balance')}</Text>
                <Text style={styles.statValue} testID="earn-balance">{balance ? num(balance.balance) : '—'}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>{t('earn.today')}</Text>
                <Text style={styles.statValue}>{balance ? `${num(balance.ads.todayCount)}/${num(balance.ads.dailyCap)}` : '—'}</Text>
              </View>
            </View>

            {message ? <Text style={[styles.msg, { color: message.ok ? colors.success : '#FFB4A8' }, rtl]} testID="earn-message">{message.text}</Text> : null}

            <TouchableOpacity testID="earn-watch" accessibilityRole="button" disabled={!provider || busy || capReached} style={[styles.gold, (!provider || capReached) && styles.disabled]} onPress={watch}>
              {busy ? <ActivityIndicator color="#2A1500" /> : <Text style={styles.goldText}>{t('earn.watch', { count: balance?.ads.rewardCredits ?? 5 })}</Text>}
            </TouchableOpacity>
            {provider?.id === 'dev-mock' ? <Text style={[styles.hint, rtl]}>{t('earn.testMode')}</Text> : null}
            {!provider ? <Text style={[styles.hint, rtl]}>{t('earn.noProvider')}</Text> : null}

            {plan.info?.featurePass?.enabled !== false ? (
              <View style={styles.section}>
                <Text style={[styles.h2, rtl]}>{t('earn.passesTitle')}</Text>
                <Text style={[styles.hint, rtl]}>{t('earn.passesBody', { cost: num(cost), hours: num(hours) })}</Text>
                {PASSES.map(({ feature, world }) => {
                  const w = getWorld(world);
                  const active = plan.plan?.passes?.find((p) => p.feature === feature);
                  const target = route.params?.unlock === feature;
                  return (
                    <View key={feature} style={[styles.pass, { borderColor: target ? w.light : 'rgba(255,255,255,0.1)' }]} testID={`earn-pass-${feature}`}>
                      <Image source={PLANET_ART[world]} style={styles.passPlanet} />
                      <Text style={[styles.passName, rtl]}>{t(`earn.features.${feature}`)}</Text>
                      {active ? (
                        <Text style={styles.passOn}>{t('earn.passActive')}</Text>
                      ) : (
                        <TouchableOpacity accessibilityRole="button" disabled={busy || (balance?.balance ?? 0) < cost} onPress={() => buyPass(feature)} style={[styles.passBtn, { borderColor: w.color }]}>
                          <Text style={styles.passBtnText}>{num(cost)} ✦</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={[styles.h2, rtl]}>{t('earn.plusTitle')}</Text>
              <Text style={[styles.hint, rtl]}>{t('earn.plusBody')}</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.ghost} onPress={() => navigation.navigate('Plus')} testID="earn-plus-plans">
                <Text style={styles.ghostText}>{t('plusPricing.seePlans')}</Text>
              </TouchableOpacity>
              {WEB_URL ? (
                <TouchableOpacity accessibilityRole="link" style={styles.ghost} onPress={() => void Linking.openURL(`${WEB_URL}/plus`)} testID="earn-plus-open">
                  <Text style={styles.ghostText}>{t('earn.plusOpen')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </>
        )}

        <View style={styles.section}>
          <Text style={[styles.h2, rtl]}>{t('earn.networksTitle')}</Text>
          {APP_AD_ORDER.map((id) => {
            const p = providers.find((x) => x.id === id);
            if (id === 'dev-mock' && !p) return null;
            return (
              <View key={id} style={[styles.net, fa ? styles.rowRtl : null]} testID={`earn-network-${id}`}>
                <View style={styles.flex}>
                  <Text style={[styles.netName, rtl]}>{t(`earn.networks.${id}.name`)}</Text>
                  <Text style={[styles.netWhere, rtl]}>{t(`earn.networks.${id}.where`)}</Text>
                </View>
                <Text style={[styles.netState, p?.enabled ? styles.netOn : null]}>{p?.enabled ? t('earn.live') : t('earn.soon')}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={Boolean(test)} transparent animationType="fade" onRequestClose={closeTestAd}>
        <View style={styles.modalBack}>
          <View style={styles.modal} testID="earn-test-ad">
            <Text style={styles.kicker}>{t('earn.testAdTitle')}</Text>
            <Text style={[styles.sub, rtl]}>{t('earn.testAdBody')}</Text>
            <View style={styles.track}><Animated.View style={[styles.fill, { width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} /></View>
            <Text style={styles.count}>{t('earn.secondsLeft', { count: test?.left ?? 0 })}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={closeTestAd} style={styles.ghost} testID="earn-test-close">
              <Text style={styles.ghostText}>{t('earn.closeNoReward')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 48 },
  flex: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  rowRtl: { flexDirection: 'row-reverse' },
  back: { color: colors.text, fontSize: 15, fontWeight: '700' },
  kicker: { color: '#FFD36B', fontSize: 11, fontWeight: '900', letterSpacing: 2.6, textAlign: 'center' },
  title: { color: colors.text, fontSize: 28, fontWeight: '900', textAlign: 'center', marginTop: 6 },
  sub: { color: colors.muted, fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 8, marginBottom: 18 },
  rtl: { writingDirection: 'rtl' },
  statRow: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  stat: { flex: 1, padding: 14, borderRadius: 16, backgroundColor: 'rgba(10, 14, 32, 0.8)', borderWidth: 1, borderColor: 'rgba(255, 214, 140, 0.2)', alignItems: 'center' },
  statLabel: { color: colors.muted, fontSize: 12 },
  statValue: { color: '#FFE2A3', fontSize: 28, fontWeight: '900', marginTop: 4 },
  msg: { textAlign: 'center', marginBottom: 10, fontWeight: '700' },
  gold: { paddingVertical: 16, borderRadius: 16, backgroundColor: '#F5A524', alignItems: 'center', shadowColor: '#F5A524', shadowOpacity: 0.5, shadowRadius: 16, elevation: 8 },
  goldText: { color: '#2A1500', fontSize: 16, fontWeight: '900' },
  disabled: { opacity: 0.45 },
  hint: { color: colors.subtle, fontSize: 12.5, lineHeight: 19, marginTop: 8, textAlign: 'center' },
  section: { marginTop: 22, padding: 16, borderRadius: 18, backgroundColor: 'rgba(8, 10, 24, 0.78)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  h2: { color: colors.text, fontSize: 17, fontWeight: '900', textAlign: 'center' },
  pass: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, padding: 10, borderRadius: 14, borderWidth: 1 },
  passPlanet: { width: 44, height: 44 },
  passName: { flex: 1, color: colors.text, fontWeight: '800' },
  passOn: { color: colors.success, fontWeight: '800', fontSize: 12 },
  passBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1 },
  passBtnText: { color: '#FFE2A3', fontWeight: '900' },
  ghost: { marginTop: 12, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(57,168,255,0.45)', alignItems: 'center' },
  ghostText: { color: '#D8ECFF', fontWeight: '700' },
  net: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.03)' },
  netName: { color: colors.text, fontWeight: '800' },
  netWhere: { color: colors.muted, fontSize: 12, marginTop: 2 },
  netState: { color: '#FFD36B', fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,195,77,0.35)', overflow: 'hidden' },
  netOn: { color: colors.success, borderColor: 'rgba(80,220,150,0.4)' },
  modalBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', justifyContent: 'center', padding: 24 },
  modal: { padding: 22, borderRadius: 20, backgroundColor: '#0A1020', borderWidth: 1, borderColor: 'rgba(255,214,140,0.3)' },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden', marginTop: 8 },
  fill: { height: 6, backgroundColor: '#F5A524' },
  count: { color: colors.text, textAlign: 'center', marginTop: 10, fontWeight: '700' },
});
