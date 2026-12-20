import React, { useCallback, useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import type { Job } from '../types';
import { colors, spacing, statusColor } from '../theme';
import { friendlyErrorMessage } from '../utils/errors';
import { CineLoader, SectionHero, SectionScreen } from '../components/SectionKit';

const CANCELLABLE = ['queued', 'pending', 'processing'];
const POLL_MS = 5000;

export default function JobsScreen() {
  const { t } = useTranslation();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setJobs(await api.listJobs());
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

  // Live progress: while any job is queued/processing, quietly re-poll every 5 s.
  const hasActive = jobs.some((j) => CANCELLABLE.includes(j.status));
  useEffect(() => {
    if (!hasActive) return undefined;
    const timer = setInterval(() => {
      load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [hasActive, load]);

  const retry = useCallback(async () => {
    setLoading(true);
    await load();
    setLoading(false);
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const cancel = useCallback(
    async (jobId: string) => {
      setCancelling(jobId);
      setError('');
      try {
        await api.cancelJob(jobId);
        await load();
      } catch (err) {
        setError(friendlyErrorMessage(err, t));
      } finally {
        setCancelling(null);
      }
    },
    [load, t],
  );

  const { i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const rtlText = rtl ? styles.rtl : null;
  const percent = (job: Job) => (job.progress === undefined ? undefined : typeof job.progress === 'number' ? job.progress : job.progress.percentage);
  const active = jobs.filter((j) => CANCELLABLE.includes(j.status)).length;
  const done = jobs.filter((j) => j.status === 'completed').length;

  return (
    <SectionScreen section="jobs">
      {loading ? (
        <CineLoader section="jobs" label={t('cine.jobs.loading')} />
      ) : (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={jobs}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.warning} />
      }
      ListHeaderComponent={(
        <View>
          <SectionHero
            section="jobs"
            title={t('jobs.recent')}
            lead={t('cine.jobs.lead')}
            stats={[
              { label: t('jobs.processing'), value: active.toLocaleString(rtl ? 'fa-IR' : 'en-US') },
              { label: t('jobs.completed'), value: done.toLocaleString(rtl ? 'fa-IR' : 'en-US') },
            ]}
          />
          {error ? <Text style={[styles.error, rtlText]} accessibilityRole="alert">{error}</Text> : null}
        </View>
      )}
      ListEmptyComponent={error ? (
        <TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={retry} testID="jobs-retry">
          <Text style={styles.retryText}>{t('jobs.retry')}</Text>
        </TouchableOpacity>
      ) : (
        <Text style={[styles.muted, styles.empty]}>{t('jobs.empty')}</Text>
      )}
      renderItem={({ item }) => {
        const pct = percent(item);
        const running = CANCELLABLE.includes(item.status);
        return (
        <View style={[styles.row, { borderStartColor: statusColor(item.status) }]}>
          <View style={styles.rowMain}>
            <Text style={[styles.rowTitle, rtlText]}>{item.type.replace(/_/g, ' ')}</Text>
            <Text style={[styles.muted, rtlText]}>
              {new Date(item.createdAt).toLocaleString(rtl ? 'fa-IR' : 'en-US')}
            </Text>
            {pct !== undefined ? (
              <View style={styles.progressRow}>
                {running ? (
                  <CineLoader inline section="jobs" label={`${t('jobs.progress')}: ${pct}%${typeof item.progress !== 'number' && item.progress?.stage ? ` · ${item.progress.stage}` : ''}`} testID="job-progress" />
                ) : (
                  <Text style={styles.muted}>{t('jobs.progress')}: {pct}%</Text>
                )}
                <View style={styles.energy}>
                  {Array.from({ length: 12 }, (_, i) => (
                    <View key={i} style={[styles.energySeg, { opacity: i < Math.round((pct / 100) * 12) ? 1 : 0.15 }]} />
                  ))}
                </View>
              </View>
            ) : null}
            {item.error?.message ? (
              <Text style={styles.errorText}>{item.error.message}</Text>
            ) : null}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: expanded === item.id }}
              style={styles.detailsToggle}
              onPress={() => setExpanded(expanded === item.id ? null : item.id)}
              testID={`job-details-toggle-${item.id}`}
            >
              <Text style={styles.detailsToggleText}>{expanded === item.id ? t('jobs.hideDetails') : t('jobs.details')}</Text>
            </TouchableOpacity>
            {expanded === item.id ? (
              <View style={styles.details} testID={`job-details-${item.id}`}>
                <Text style={[styles.muted, rtlText]}>{t('jobs.id')}: {item.id}</Text>
                <Text style={[styles.muted, rtlText]}>{t('jobs.created')}: {new Date(item.createdAt).toLocaleString(rtl ? 'fa-IR' : 'en-US')}</Text>
                {item.updatedAt ? (
                  <Text style={[styles.muted, rtlText]}>{t('jobs.updated')}: {new Date(item.updatedAt).toLocaleString(rtl ? 'fa-IR' : 'en-US')}</Text>
                ) : null}
                {typeof item.progress === 'object' && item.progress?.stage ? (
                  <Text style={[styles.muted, rtlText]}>{t('jobs.stage')}: {item.progress.stage}</Text>
                ) : null}
                {typeof item.progress === 'object' && typeof item.progress?.estimatedTimeRemaining === 'number' ? (
                  <Text style={[styles.muted, rtlText]}>{t('jobs.eta')}: {Math.round(item.progress.estimatedTimeRemaining)} {t('jobs.seconds')}</Text>
                ) : null}
                {item.error?.code ? (
                  <Text style={[styles.muted, rtlText]}>{t('jobs.errorCode')}: {item.error.code}</Text>
                ) : null}
                {item.status === 'completed' && /^https:\/\//i.test(item.result?.contentUrl ?? '') ? (
                  <TouchableOpacity
                    accessibilityRole="link"
                    style={styles.detailsToggle}
                    onPress={() => { Linking.openURL(item.result!.contentUrl as string).catch(() => undefined); }}
                    testID={`job-open-${item.id}`}
                  >
                    <Text style={styles.detailsToggleText}>{t('jobs.openResult')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>

          <View style={styles.rowSide}>
            <Text style={[styles.status, { color: statusColor(item.status), borderColor: statusColor(item.status) }]}>
              {item.status}
            </Text>
            {running ? (
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.cancel}
                onPress={() => cancel(item.id)}
                disabled={cancelling === item.id}
              >
                {cancelling === item.id ? (
                  <ActivityIndicator color={colors.danger} size="small" />
                ) : (
                  <Text style={styles.cancelText}>{t('jobs.cancel')}</Text>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
        );
      }}
    />
      )}
    </SectionScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.m, paddingBottom: 36 },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
  empty: { textAlign: 'center', paddingVertical: spacing.l },
  row: { flexDirection: 'row', gap: 10, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,171,61,0.28)', borderStartWidth: 3, backgroundColor: 'rgba(6, 9, 26, 0.82)' },
  rowMain: { flex: 1, gap: 4 },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: '800', textTransform: 'capitalize' },
  muted: { color: colors.muted, fontSize: 11 },
  progressRow: { gap: 6, marginTop: 4 },
  energy: { flexDirection: 'row', gap: 3 },
  energySeg: { width: 12, height: 6, backgroundColor: '#FFE1A8', transform: [{ skewX: '-18deg' }] },
  detailsToggle: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  detailsToggleText: { color: colors.warning, fontSize: 12, fontWeight: '800' },
  details: { gap: 3, paddingTop: 2 },
  errorText: { color: colors.danger, fontSize: 11, marginTop: 4 },
  rowSide: { alignItems: 'flex-end', gap: 8 },
  status: { fontSize: 9, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 3 },
  cancel: { borderWidth: 1, borderColor: 'rgba(255,107,121,0.5)', paddingHorizontal: 10, paddingVertical: 5 },
  cancelText: { color: colors.danger, fontSize: 11, fontWeight: '800' },
  error: { color: colors.danger, marginBottom: spacing.m },
  retry: { alignSelf: 'center', borderWidth: 1, borderColor: 'rgba(255,171,61,0.6)', paddingHorizontal: 18, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  retryText: { color: colors.warning, fontSize: 13, fontWeight: '800' },
});
