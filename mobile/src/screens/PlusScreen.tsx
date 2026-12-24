import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import PlusBadge from '../components/PlusBadge';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../hooks/usePlan';
import api, { type PlanPrice, type PlusPlanId, type PricingInfo, type QuotaMetric } from '../services/api';
import { colors } from '../theme';
import type { RootStackParamList } from '../navigation/types';
import useScreenAmbience from '../sound/useScreenAmbience';

type Props = NativeStackScreenProps<RootStackParamList, 'Plus'>;

const BUILD_ROWS: QuotaMetric[] = ['websites', 'apk_exports', 'characters_3d', 'games', 'website_exports', 'game_exports'];
const MEDIA_ROWS: QuotaMetric[] = ['images', 'music', 'tts_minutes', 'assets_3d', 'storyboards'];
// Plus-only builders (owner rule 2026-12-23): websites, games, 3D characters.
const PLUS_ONLY: Partial<Record<QuotaMetric, true>> = { websites: true, games: true, characters_3d: true };
const HUE: Record<PlusPlanId, string> = { plus_monthly: '#38A8FF', plus_quarterly: '#FF5FC1', plus_yearly: '#FFD36B' };

/** The number alone (no currency word): toman grouped, USD as $x or $x.yy. */
export function formatAmount(currency: PlanPrice['currency'], value: number, fa: boolean): string {
  if (currency === 'IRT') return value.toLocaleString(fa ? 'fa-IR' : 'en-US');
  const dollars = value / 100;
  const text = Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2);
  return `$${fa ? text.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]).replace('.', '٫') : text}`;
}

export function formatPrice(currency: PlanPrice['currency'], value: number, fa: boolean): string {
  const amount = formatAmount(currency, value, fa);
  return currency === 'IRT' ? `${amount} ${fa ? 'تومان' : 'Toman'}` : amount;
}

/**
 * SINA Plus: three plans priced by the server (New Year promo as struck-through
 * list price), what each gives per month, and the Plus-only features. Buying
 * stays "coming soon" until a gateway is live (dev builds: the mock gateway).
 */
export default function PlusScreen({ navigation }: Props) {
  useScreenAmbience('studio');
  const { t, i18n } = useTranslation();
  const fa = Boolean(i18n.language?.startsWith('fa'));
  const { authenticated } = useAuth();
  const plan = usePlan(authenticated);
  const [pricing, setPricing] = useState<PricingInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<PlusPlanId | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const awaiting = useRef<PlusPlanId | null>(null);
  const rtl = fa ? styles.rtl : null;
  const num = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US');

  useEffect(() => {
    if (typeof api.getPricing !== 'function') return undefined;
    let alive = true;
    Promise.resolve()
      .then(() => api.getPricing(fa ? 'fa' : 'en'))
      .then(
        (p) => {
          if (!alive) return;
          setFailed(!p);
          if (p) setPricing(p);
        },
        () => alive && setFailed(true),
      );
    return () => {
      alive = false;
    };
  }, [fa]);

  // After the browser payment page (Zarinpal/…) the user comes back to the app:
  // re-read the plan from the server, which verifies the payment before activating.
  const { refresh } = plan;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const want = awaiting.current;
      if (state !== 'active' || !want) return;
      Promise.resolve(refresh()).then(
        () => setMessage({ ok: true, text: t('plusPricing.returned') }),
        () => undefined,
      );
    });
    return () => sub.remove();
  }, [refresh, t]);

  const gateway = plan.info?.gateways?.find((g) => g.implemented && g.configured);
  const canBuy = Boolean(plan.info?.purchasesAvailable && gateway);
  const currentPlan = plan.plan?.planId ?? null;
  useEffect(() => {
    if (awaiting.current && currentPlan === awaiting.current) {
      awaiting.current = null;
      setMessage({ ok: true, text: t('plusPricing.activated') });
    }
  }, [currentPlan, t]);

  const buy = async (planId: PlusPlanId) => {
    if (!authenticated) {
      navigation.navigate('Auth');
      return;
    }
    if (!gateway) return;
    setBusy(planId);
    setMessage(null);
    try {
      const session = await api.checkout(gateway.id, planId);
      if (gateway.id === 'mock') {
        await api.confirmMockPayment(session.reference);
        await plan.refresh();
        setMessage({ ok: true, text: t('plusPricing.mockDone') });
      } else {
        awaiting.current = planId;
        await Linking.openURL(session.redirectUrl);
      }
    } catch {
      setMessage({ ok: false, text: t('plusPricing.comingSoon') });
    } finally {
      setBusy(null);
    }
  };

  const goBack = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'));
  const quota = (m: QuotaMetric, n: number) => (m === 'tts_minutes' ? t('plusPricing.minutes', { n: num(n) }) : num(n));

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <CosmosBackdrop tint="#F5A524" />
      <ScrollView contentContainerStyle={styles.content} testID="plus-screen">
        <View style={[styles.top, fa ? styles.rowRtl : null]}>
          <TouchableOpacity accessibilityRole="button" onPress={goBack} testID="plus-back">
            <Text style={styles.back}>{fa ? '→' : '←'}  {t('world.back')}</Text>
          </TouchableOpacity>
          <LanguageToggle />
        </View>
        <Text style={[styles.kicker, rtl]}>{t('plusPricing.kicker')}</Text>
        <Text style={[styles.title, rtl]} accessibilityRole="header">{t('plusPricing.title')}</Text>
        <Text style={[styles.sub, rtl]}>{t('plusPricing.lead')}</Text>

        {pricing?.promo.active ? (
          <View style={styles.promo} testID="plus-promo">
            <Text style={styles.promoText}>✦ {fa ? pricing.promo.label.fa : pricing.promo.label.en}</Text>
          </View>
        ) : null}
        {message ? <Text style={[styles.msg, { color: message.ok ? colors.success : '#FFB4A8' }, rtl]}>{message.text}</Text> : null}

        {failed ? <Text style={[styles.msg, rtl]}>{t('plusPricing.loadFailed')}</Text> : null}
        {!pricing && !failed ? <ActivityIndicator color="#FFD36B" style={styles.loader} /> : null}

        {pricing?.plans.map((p) => {
          const current = currentPlan === p.id;
          return (
            <View key={p.id} style={[styles.plan, { borderColor: p.id === 'plus_yearly' ? '#FFD36B' : `${HUE[p.id]}99`, shadowColor: HUE[p.id] }]} testID={`plan-${p.id}`}>
              <View style={[styles.planBar, { backgroundColor: HUE[p.id] }]} />
              {p.id === 'plus_yearly' ? <Text style={[styles.best, fa ? styles.bestRtl : styles.bestLtr]}>{t('plusPricing.best')}</Text> : null}
              <View style={[styles.planHead, fa ? styles.rowRtl : null]}>
                <Text style={[styles.planName, rtl]}>{t(`plusPricing.plans.${p.id}.name`)}</Text>
                <PlusBadge />
              </View>
              <Text style={[styles.period, { color: HUE[p.id] }, rtl]}>{t(`plusPricing.plans.${p.id}.period`)}</Text>
              <View style={[styles.priceRow, fa ? styles.rowRtl : null]}>
                {p.price.discounted ? <Text style={styles.was}>{formatPrice(p.price.currency, p.price.original, fa)}</Text> : null}
                <Text style={styles.price}>{formatPrice(p.price.currency, p.price.amount, fa)}</Text>
              </View>
              <Text style={[styles.hl, rtl]}>• {t('plusPricing.hl.websites', { n: num(p.quotas.websites) })}</Text>
              <Text style={[styles.hl, rtl]}>• {t('plusPricing.hl.games', { n: num(p.quotas.games) })}</Text>
              <Text style={[styles.hl, rtl]}>• {t('plusPricing.hl.exports', { w: num(p.quotas.website_exports), g: num(p.quotas.game_exports), a: num(p.quotas.apk_exports) })}</Text>
              <Text style={[styles.hl, rtl]}>• {t('plusPricing.hl.characters', { n: num(p.quotas.characters_3d) })}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                testID={`buy-${p.id}`}
                disabled={current || !canBuy || busy !== null}
                onPress={() => buy(p.id)}
                style={[styles.buy, (current || !canBuy) && styles.buyOff]}
              >
                {busy === p.id ? (
                  <ActivityIndicator color="#2A1500" />
                ) : (
                  <Text style={[styles.buyText, (current || !canBuy) && styles.buyOffText]}>
                    {current ? t('plusPricing.current') : canBuy ? t('plusPricing.buy') : t('plusPricing.comingSoon')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          );
        })}

        {pricing ? (
          <View style={styles.table} testID="plus-compare">
            <Text style={[styles.h2, rtl]}>{t('plusPricing.compare')}</Text>
            <View style={[styles.tr, fa ? styles.rowRtl : null]}>
              <Text style={[styles.th, styles.thLabel, rtl]}>{t('plusPricing.perMonth')}</Text>
              {pricing.plans.map((p) => (
                <Text key={p.id} style={[styles.th, { color: HUE[p.id] }]}>{t(`plusPricing.plans.${p.id}.short`)}</Text>
              ))}
            </View>
            <View style={[styles.tr, fa ? styles.rowRtl : null]}>
              <Text style={[styles.td, styles.tdLabel, rtl]}>{t('plusPricing.price')}</Text>
              {pricing.plans.map((p) => (
                <View key={p.id} style={styles.tdCell}>
                  {p.price.discounted ? <Text style={styles.tdWas}>{formatAmount(p.price.currency, p.price.original, fa)}</Text> : null}
                  <Text style={styles.tdPrice}>{formatAmount(p.price.currency, p.price.amount, fa)}</Text>
                  {p.price.currency === 'IRT' ? <Text style={styles.tdUnit}>{t('plusPricing.toman')}</Text> : null}
                </View>
              ))}
            </View>
            {[
              ['groupBuild', BUILD_ROWS],
              ['groupMedia', MEDIA_ROWS],
            ].map(([group, rows]) => (
              <View key={group as string}>
                <Text style={[styles.group, rtl]}>{t(`plusPricing.${group}`)}</Text>
                {(rows as QuotaMetric[]).map((m) => (
                  <View key={m} style={[styles.tr, fa ? styles.rowRtl : null]}>
                    <View style={[styles.tdLabelWrap, fa ? styles.rowRtl : null]}>
                      <Text style={[styles.td, styles.tdLabelText, rtl]}>{t(`plusPricing.metrics.${m}`)}</Text>
                      {PLUS_ONLY[m] ? <PlusBadge small /> : null}
                    </View>
                    {pricing.plans.map((p) => (
                      <Text key={p.id} style={styles.td}>{quota(m, p.quotas[m])}</Text>
                    ))}
                  </View>
                ))}
              </View>
            ))}
            <View style={[styles.tr, fa ? styles.rowRtl : null]}>
              <Text style={[styles.td, styles.tdLabel, rtl]}>{t('plusPricing.metrics.video_render')}</Text>
              <Text style={[styles.td, styles.gpu, rtl]}>{t('plusPricing.needsGpu')}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.notes}>
          <Text style={[styles.note, rtl]}>{t('plusPricing.freeNote')}</Text>
          <Text style={[styles.note, styles.noteSmall, rtl]}>{t('plusPricing.resetNote')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 18, paddingBottom: 56 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  rowRtl: { flexDirection: 'row-reverse' },
  back: { color: colors.text, fontSize: 15, fontWeight: '700' },
  rtl: { writingDirection: 'rtl' },
  kicker: { color: '#FFD36B', fontSize: 11, fontWeight: '900', letterSpacing: 2.4, textAlign: 'center' },
  title: { color: '#FFF4DA', fontSize: 27, fontWeight: '900', textAlign: 'center', marginTop: 6, textShadowColor: 'rgba(255,196,90,0.45)', textShadowRadius: 14 },
  sub: { color: colors.muted, fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 8 },
  promo: { alignSelf: 'center', marginTop: 14, paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, backgroundColor: '#FF9A2E', shadowColor: '#FF5FC1', shadowOpacity: 0.7, shadowRadius: 16, elevation: 6 },
  promoText: { color: '#1B0D00', fontWeight: '900', fontSize: 14 },
  msg: { textAlign: 'center', marginTop: 12, fontWeight: '700', color: colors.muted },
  loader: { marginTop: 30 },
  plan: { marginTop: 18, padding: 18, paddingTop: 20, borderRadius: 22, borderWidth: 1, backgroundColor: 'rgba(10, 13, 32, 0.9)', shadowOpacity: 0.35, shadowRadius: 18, elevation: 6, overflow: 'visible' },
  planBar: { position: 'absolute', top: 0, left: '25%', right: '25%', height: 2, borderRadius: 2 },
  best: { position: 'absolute', top: -11, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', backgroundColor: '#F5A524', color: '#1B0D00', fontSize: 12, fontWeight: '900' },
  bestLtr: { right: 16 },
  bestRtl: { left: 16 },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  planName: { color: colors.text, fontSize: 20, fontWeight: '900' },
  period: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 10, marginTop: 8, marginBottom: 8 },
  was: { color: '#9AA6C8', fontSize: 14, textDecorationLine: 'line-through', textDecorationColor: '#FF5FC1' },
  price: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  hl: { color: '#D7DEF6', fontSize: 14, lineHeight: 22 },
  buy: { marginTop: 14, paddingVertical: 13, borderRadius: 14, backgroundColor: '#F5A524', alignItems: 'center' },
  buyOff: { backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,211,107,0.55)' },
  buyText: { color: '#2A1500', fontSize: 15, fontWeight: '900' },
  buyOffText: { color: '#EEF0FF' },
  table: { marginTop: 24, padding: 12, borderRadius: 20, backgroundColor: 'rgba(8, 10, 26, 0.9)', borderWidth: 1, borderColor: 'rgba(255, 211, 107, 0.25)' },
  h2: { color: '#FFE2A3', fontSize: 16, fontWeight: '900', marginBottom: 8 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.07)' },
  th: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '900' },
  thLabel: { flex: 1.6, textAlign: 'auto', color: '#9AA6C8', fontWeight: '700' },
  td: { flex: 1, textAlign: 'center', color: '#FFFFFF', fontSize: 12.5 },
  tdLabel: { flex: 1.6, textAlign: 'auto', color: '#D7DEF6', fontWeight: '700' },
  tdLabelWrap: { flex: 1.6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  tdLabelText: { flex: 1, textAlign: 'auto', color: '#D7DEF6', fontWeight: '700' },
  tdCell: { flex: 1, alignItems: 'center' },
  tdWas: { color: '#9AA6C8', fontSize: 10, textDecorationLine: 'line-through', textDecorationColor: '#FF5FC1' },
  tdUnit: { color: '#C9B48A', fontSize: 10 },
  tdPrice: { color: '#FFE2A3', fontSize: 11.5, fontWeight: '800', textAlign: 'center' },
  group: { color: '#FFD36B', fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginTop: 14, marginBottom: 2 },
  gpu: { flex: 3, color: '#9AA6C8', fontStyle: 'italic' },
  notes: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: 'rgba(8, 10, 26, 0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  note: { color: '#D7DEF6', fontSize: 13.5, lineHeight: 21, textAlign: 'center' },
  noteSmall: { fontSize: 12.5, marginTop: 6, color: '#B9C3E3' },
});
