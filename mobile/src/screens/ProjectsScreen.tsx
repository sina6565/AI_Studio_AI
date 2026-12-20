import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import type { Project } from '../types';
import { colors, spacing } from '../theme';
import { friendlyErrorMessage } from '../utils/errors';
import { CineLoader, CommandButton, GamePanel, SectionHero, SectionScreen } from '../components/SectionKit';

export default function ProjectsScreen() {
  const { t } = useTranslation();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setProjects(await api.listProjects());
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
    await load();
    setRefreshing(false);
  }, [load]);

  const create = useCallback(async () => {
    if (!name.trim() || busy) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.createProject({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      setError(friendlyErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }, [name, description, busy, load, t]);

  const { i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const rtlText = rtl ? styles.rtl : null;

  return (
    <SectionScreen section="projects">
      {loading ? (
        <CineLoader section="projects" label={t('cine.projects.loading')} />
      ) : (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={projects}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#2FE0D0" />
      }
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <SectionHero
            section="projects"
            title={t('nav.projects')}
            lead={t('cine.projects.lead')}
            stats={[{ label: t('nav.projects'), value: projects.length.toLocaleString(rtl ? 'fa-IR' : 'en-US') }]}
          />
          {error ? <Text style={[styles.error, rtlText]} accessibilityRole="alert">{error}</Text> : null}
          <GamePanel section="projects" code="ARC-NEW" title={t('projects.create')}>
            <TextInput
              style={[styles.input, rtlText]}
              placeholder={t('projects.name')}
              placeholderTextColor={colors.muted}
              value={name}
              onChangeText={setName}
            />
            <TextInput
              style={[styles.input, rtlText]}
              placeholder={t('projects.description')}
              placeholderTextColor={colors.muted}
              value={description}
              onChangeText={setDescription}
            />
            {busy ? (
              <CineLoader inline section="projects" label={t('projects.create')} />
            ) : (
              <CommandButton section="projects" label={`+ ${t('projects.create')}`} onPress={create} disabled={!name.trim()} />
            )}
          </GamePanel>
        </View>
      }
      ListEmptyComponent={error ? (
        <TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={onRefresh} testID="projects-retry">
          <Text style={styles.retryText}>{t('jobs.retry')}</Text>
        </TouchableOpacity>
      ) : (
        <Text style={[styles.muted, styles.empty]}>{t('projects.empty')}</Text>
      )}
      renderItem={({ item, index }) => (
        <View style={styles.row}>
          <Text style={[styles.rowCode, rtlText]}>{`ARC-${String(index + 1).padStart(3, '0')}`}</Text>
          <Text style={[styles.rowTitle, rtlText]}>{item.name}</Text>
          {item.description ? (
            <Text style={[styles.muted, rtlText]}>{item.description}</Text>
          ) : null}
        </View>
      )}
    />
      )}
    </SectionScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.m, paddingBottom: 36 },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
  listHeader: { marginBottom: spacing.s },
  empty: { textAlign: 'center', paddingVertical: spacing.l },
  input: { backgroundColor: 'rgba(3,5,16,0.62)', borderColor: 'rgba(47,224,208,0.35)', borderWidth: 1, color: colors.text, marginBottom: spacing.s, paddingHorizontal: spacing.m, paddingVertical: spacing.s + 4 },
  row: { padding: 16, paddingTop: 12, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(47,224,208,0.3)', backgroundColor: 'rgba(6, 9, 26, 0.82)', gap: 4 },
  rowCode: { color: '#A8FFF4', fontSize: 9, fontWeight: '900', letterSpacing: 2, opacity: 0.8 },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 12 },
  retry: { alignSelf: 'center', borderColor: 'rgba(47,224,208,0.5)', borderWidth: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.l },
  retryText: { color: '#A8FFF4', fontWeight: '800' },
  error: { color: colors.danger, marginBottom: spacing.m },
});
