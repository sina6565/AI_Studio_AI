import React, { useCallback, useContext, useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { NavigationContext } from '@react-navigation/native';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import type { Job, JobStats } from '../types';
import { colors, spacing, statusColor } from '../theme';
import { CineLoader, CommandButton, GamePanel, SectionHero, SectionScreen } from '../components/SectionKit';
import { WORLDS, type WorldId } from '../worlds';
import { WORLD_FX } from '../worldFx';
import { PLANET_ART, WORLD_ART } from '../cosmosArt';
import { friendlyErrorMessage } from '../utils/errors';
import { useAuth } from '../context/AuthContext';

const EMPTY_STATS: JobStats = {
  total: 0,
  queued: 0,
  processing: 0,
  completed: 0,
  failed: 0,
};

export default function DashboardScreen() {
  const { t, i18n } = useTranslation();
  const { signOut, deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const confirmDelete = async () => {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteAccount(deletePassword || undefined);
    } catch {
      setDeleteError(t('auth.deleteAccount.failed'));
      setDeleteBusy(false);
    }
  };
  const nav = useContext(NavigationContext) as unknown as { navigate: (screen: string, params?: object) => void } | undefined;
  // Tabs bubble the navigate up to the root stack, where the World screen lives.
  const openWorld = (world: WorldId) => nav?.navigate('World', { world });
  const isPersian = i18n.language.startsWith('fa');
  const [stats, setStats] = useState<JobStats>(EMPTY_STATS);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [statsResult, jobsResult] = await Promise.all([
        api.getJobStats(),
        api.listJobs(),
      ]);
      setStats(statsResult);
      setJobs(jobsResult);
      setError('');
    } catch (err) {
      setError(friendlyErrorMessage(err, t));
    }
  }, [t]);

  useEffect(() => {
    // Initial fetch: state is only set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const cards: { key: string; label: string; value: number; color: string }[] = [
    { key: 'total', label: t('jobs.total'), value: stats.total, color: colors.primary },
    { key: 'queued', label: t('jobs.queued'), value: stats.queued, color: colors.violet },
    { key: 'processing', label: t('jobs.processing'), value: stats.processing, color: colors.warning },
    { key: 'completed', label: t('jobs.completed'), value: stats.completed, color: colors.success },
    { key: 'failed', label: t('jobs.failed'), value: stats.failed, color: colors.danger },
  ];
  const num = (n: number) => n.toLocaleString(isPersian ? 'fa-IR' : 'en-US');
  const rtl = isPersian ? styles.rtlText : null;

  return (
    <SectionScreen section="dashboard">
      {loading ? (
        <CineLoader section="dashboard" />
      ) : (
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />
        }
      >
        <SectionHero
          section="dashboard"
          eyebrow={t('cine.dash.eyebrow')}
          title={t('cine.dash.title')}
          lead={t('cine.dash.lead')}
          stats={[
            { label: t('jobs.total'), value: num(stats.total) },
            { label: t('jobs.processing'), value: num(stats.processing) },
            { label: t('jobs.completed'), value: num(stats.completed) },
          ]}
        >
          <View style={[styles.heroActions, isPersian && styles.rowReverse]}>
            <CommandButton section="dashboard" ghost label={t('cine.dash.signOut')} accessibilityLabel={t('auth.signOut')} onPress={signOut} />
          </View>
        </SectionHero>

        <View style={styles.deleteBox}>
          {deleting ? (
            <>
              <Text style={[styles.deleteWarn, isPersian && styles.rtlText]}>{t('auth.deleteAccount.warn')}</Text>
              <TextInput
                style={[styles.deleteInput, isPersian && styles.rtlText]}
                secureTextEntry
                autoCapitalize="none"
                value={deletePassword}
                onChangeText={setDeletePassword}
                placeholder={t('auth.deleteAccount.password')}
                placeholderTextColor="#8A8FA8"
                accessibilityLabel={t('auth.deleteAccount.password')}
              />
              {deleteError ? <Text style={[styles.error, isPersian && styles.rtlText]}>{deleteError}</Text> : null}
              <View style={[styles.heroActions, isPersian && styles.rowReverse]}>
                <CommandButton section="dashboard" label={t('auth.deleteAccount.confirm')} accessibilityLabel={t('auth.deleteAccount.confirm')} onPress={confirmDelete} disabled={deleteBusy} />
                <CommandButton section="dashboard" ghost label={t('auth.deleteAccount.cancel')} accessibilityLabel={t('auth.deleteAccount.cancel')} onPress={() => { setDeleting(false); setDeletePassword(''); setDeleteError(''); }} />
              </View>
            </>
          ) : (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('auth.deleteAccount.link')} onPress={() => setDeleting(true)} style={styles.deleteLink}>
              <Text style={styles.deleteLinkText}>{t('auth.deleteAccount.link')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {error ? (
          <View style={styles.errorPanel}>
            <Text style={styles.errorTitle}>{isPersian ? 'اتصال برقرار نشد' : 'Connection interrupted'}</Text>
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}

        <GamePanel section="dashboard" code="W-SEL" title={t('cine.dash.worldsTitle')}>
          <View style={styles.worlds}>
            {WORLDS.map((w) => (
              <TouchableOpacity
                key={w.id}
                accessibilityRole="button"
                accessibilityLabel={t('home.planetHint', { world: t(`planets.${w.id}`) })}
                onPress={() => openWorld(w.id)}
                style={[styles.world, { borderColor: `${w.color}77` }]}
                testID={`dash-world-${w.id}`}
              >
                <Image source={WORLD_ART[w.id]} style={styles.worldArt} resizeMode="cover" />
                <View style={styles.worldShade} />
                <Image source={PLANET_ART[w.id]} style={styles.worldPlanet} />
                <Text style={[styles.worldCode, { color: w.light }]}>{WORLD_FX[w.id].sector}</Text>
                <Text style={[styles.worldName, { textShadowColor: w.color }]}>{t(`planets.${w.id}`)}</Text>
                <View style={[styles.worldRail, { backgroundColor: w.color }]} />
              </TouchableOpacity>
            ))}
          </View>
        </GamePanel>

        <GamePanel section="dashboard" code="PULSE" title={t('cine.dash.pulseTitle')}>
          <View style={styles.grid}>
            {cards.map((card) => (
              <View key={card.key} style={[styles.statCard, { borderStartColor: card.color }]}>
                <Text style={[styles.cardValue, { color: card.color }]}>{num(card.value)}</Text>
                <Text style={[styles.cardLabel, rtl]}>{card.label}</Text>
              </View>
            ))}
          </View>
        </GamePanel>

        <GamePanel section="dashboard" code="LOG" title={t('cine.dash.logTitle')}>
          {jobs.length === 0 ? (
            <View style={styles.emptyPanel}>
              <Text style={styles.emptyIconText}>✦</Text>
              <Text style={styles.emptyTitle}>{t('jobs.empty')}</Text>
              <Text style={styles.emptyCaption}>
                {isPersian ? 'اولین پروژه خلاقانه‌ات را از بخش استودیو آغاز کن.' : 'Start your first creation from the Studio.'}
              </Text>
            </View>
          ) : (
            jobs.slice(0, 5).map((job) => (
              <View key={job.id} style={[styles.jobCard, { borderStartColor: statusColor(job.status) }]}>
                <View style={styles.rowMain}>
                  <Text style={[styles.rowTitle, rtl]}>{job.type.replace(/_/g, ' ')}</Text>
                  <Text style={[styles.muted, rtl]}>{new Date(job.createdAt).toLocaleString(isPersian ? 'fa-IR' : 'en-US')}</Text>
                </View>
                <View style={[styles.statusPill, { borderColor: statusColor(job.status) }]}>
                  <View style={[styles.statusDot, { backgroundColor: statusColor(job.status) }]} />
                  <Text style={[styles.status, { color: statusColor(job.status) }]}>{job.status}</Text>
                </View>
              </View>
            ))
          )}
        </GamePanel>

        <View style={styles.footer}>
          <Text style={styles.footerBrand}>SINA AI STUDIO</Text>
          <Text style={styles.footerTagline}>FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE</Text>
        </View>
      </ScrollView>
      )}
    </SectionScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: spacing.m, paddingTop: spacing.m, paddingBottom: spacing.xxl },
  rtlText: { textAlign: 'right', writingDirection: 'rtl' },
  rowReverse: { flexDirection: 'row-reverse' },
  deleteBox: { marginBottom: spacing.m },
  deleteWarn: { color: '#F5B8C0', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  deleteInput: { borderWidth: 1, borderColor: 'rgba(255,107,121,0.32)', color: '#fff', padding: 10, marginBottom: 8 },
  deleteLink: { minHeight: 44, justifyContent: 'center' },
  deleteLinkText: { color: colors.danger, fontSize: 12, textDecorationLine: 'underline' },
  heroActions: { flexDirection: 'row', marginTop: spacing.m },
  errorPanel: { borderWidth: 1, borderColor: 'rgba(255,107,121,0.32)', backgroundColor: 'rgba(72,25,39,0.38)', padding: spacing.m, marginBottom: spacing.m },
  errorTitle: { color: colors.danger, fontWeight: '700', marginBottom: 4 },
  error: { color: '#F5B8C0', fontSize: 12, lineHeight: 18 },
  worlds: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  world: { width: '48.5%', height: 118, borderWidth: 1, overflow: 'hidden', justifyContent: 'flex-end', padding: 10, backgroundColor: '#05060F' },
  worldArt: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0.85 },
  worldShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '70%', backgroundColor: 'rgba(3,4,12,0.62)' },
  worldPlanet: { position: 'absolute', top: 8, end: 8, width: 40, height: 40 },
  worldCode: { position: 'absolute', top: 10, start: 10, fontSize: 9, fontWeight: '900', letterSpacing: 2, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 6, paddingVertical: 3 },
  worldName: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', letterSpacing: 1.6, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } },
  worldRail: { position: 'absolute', left: 0, bottom: 0, height: 3, width: '45%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  statCard: { width: '48.3%', minHeight: 74, padding: 12, borderWidth: 1, borderColor: colors.border, borderStartWidth: 3, backgroundColor: 'rgba(0,0,0,0.35)', marginBottom: 8 },
  cardValue: { fontSize: 24, fontWeight: '900' },
  cardLabel: { color: colors.muted, fontSize: 11, marginTop: 2 },
  emptyPanel: { alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, padding: spacing.l },
  emptyIconText: { color: colors.gold, fontSize: 23, marginBottom: 8 },
  emptyTitle: { color: colors.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  emptyCaption: { color: colors.muted, fontSize: 11, textAlign: 'center', lineHeight: 18, marginTop: 7 },
  jobCard: { alignItems: 'center', flexDirection: 'row', minHeight: 64, borderWidth: 1, borderColor: colors.border, borderStartWidth: 3, backgroundColor: 'rgba(0,0,0,0.35)', padding: 12, marginBottom: 8 },
  rowMain: { flex: 1 },
  rowTitle: { color: colors.text, fontSize: 12, fontWeight: '700', textTransform: 'capitalize', marginBottom: 5 },
  muted: { color: colors.subtle, fontSize: 10 },
  statusPill: { alignItems: 'center', flexDirection: 'row', gap: 5, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 5, marginStart: 8 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  status: { fontSize: 8, fontWeight: '800', textTransform: 'capitalize' },
  footer: { alignItems: 'center', paddingTop: spacing.l, marginTop: spacing.s, borderTopWidth: 1, borderTopColor: colors.border },
  footerBrand: { color: colors.gold, fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  footerTagline: { color: colors.subtle, fontSize: 7, letterSpacing: 1.1, marginTop: 7, textAlign: 'center' },
});
