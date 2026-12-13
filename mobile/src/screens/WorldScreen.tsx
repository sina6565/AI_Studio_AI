import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import Planet from '../components/Planet';
import SoftGlow from '../components/SoftGlow';
import api, { BUILD_PROMPT_LIMITS, type CreatedJob, type GameGenreInfo } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { RootStackParamList } from '../navigation/types';
import { getWorld, isWorldId } from '../worlds';
import { extractErrorMessage } from '../utils/errors';
import { colors } from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'World'>;

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;

/** The text inside the game or site follows the script the idea is written in. */
export function promptLanguage(prompt: string): 'en' | 'fa' {
  return PERSIAN_SCRIPT.test(prompt) ? 'fa' : 'en';
}

export default function WorldScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const { authenticated } = useAuth();
  const isPersian = i18n.language?.startsWith('fa');
  const world = getWorld(isWorldId(route.params?.world) ? route.params.world : 'game');
  const [prompt, setPrompt] = useState(route.params?.prompt ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [job, setJob] = useState<CreatedJob | null>(null);
  const [genres, setGenres] = useState<GameGenreInfo[]>([]);
  const [genre, setGenre] = useState('auto');

  useEffect(() => {
    if (world.id !== 'game' || typeof api.getGameGenres !== 'function') return undefined;
    let cancelled = false;
    api.getGameGenres().then((list) => {
      if (!cancelled) setGenres(list);
    });
    return () => {
      cancelled = true;
    };
  }, [world.id]);

  const rtlText = isPersian ? styles.rtlText : null;
  const limits = world.id === 'web' ? BUILD_PROMPT_LIMITS.website : BUILD_PROMPT_LIMITS.game;
  const trimmed = prompt.trim();
  const longEnough = trimmed.length >= limits.min;

  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Home');
  };

  const submit = async () => {
    if (!longEnough || busy) return;
    if (!authenticated) {
      // Keep the idea on this route so it is still here after signing in.
      navigation.setParams({ prompt: trimmed });
      navigation.navigate('Auth');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const input = { prompt: trimmed, language: promptLanguage(trimmed) };
      const created = world.id === 'web' ? await api.buildWebsite(input) : await api.buildGame({ ...input, genre });
      setJob(created);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <CosmosBackdrop tint={world.color} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <TouchableOpacity
              testID="world-back"
              accessibilityRole="button"
              accessibilityLabel={t('world.back')}
              onPress={goBack}
              style={styles.backButton}
            >
              <Text style={styles.backText}>{isPersian ? '→' : '←'}  {t('world.back')}</Text>
            </TouchableOpacity>
            <LanguageToggle />
          </View>

          <View style={styles.hero} testID="world-hero">
            <SoftGlow diameter={250} color={world.color} strength={0.4} style={styles.heroGlow} />
            {/* tilted gold orbit behind the planet, then its near arc over it */}
            <View pointerEvents="none" style={styles.heroOrbit} />
            <Planet world={world} diameter={136} />
            <View pointerEvents="none" style={[styles.heroOrbit, styles.heroOrbitFront]} />
          </View>
          <Text style={[styles.kicker, { color: world.light }]}>{t('world.kicker')} · {t(`planets.${world.id}`)}</Text>
          <Text style={[styles.title, rtlText]} accessibilityRole="header">
            {t(`world.${world.id}.title`)}
          </Text>
          <Text style={[styles.tagline, rtlText]}>{t(`world.${world.id}.tagline`)}</Text>

          {world.builder ? (
            job ? (
              <View style={[styles.card, { borderTopColor: world.light }]} testID="world-queued">
                <Text style={[styles.cardTitle, rtlText]}>{t('builder.queuedTitle')}</Text>
                <Text style={[styles.body, rtlText]}>{t('builder.queuedBody', { id: job.jobId })}</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.primary}
                  onPress={() => navigation.navigate('Main', { screen: 'Jobs' })}
                >
                  <Text style={styles.primaryText}>{t('builder.openJobs')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.secondary}
                  onPress={() => {
                    setJob(null);
                    setPrompt('');
                  }}
                >
                  <Text style={styles.secondaryText}>{t('builder.another')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={[styles.card, { borderTopColor: world.light }]} testID="world-builder">
                <Text style={[styles.body, rtlText]}>{t(`world.${world.id}.body`)}</Text>
                <Text style={[styles.label, rtlText]}>{t('builder.promptLabel')}</Text>
                <TextInput
                  testID="builder-prompt"
                  value={prompt}
                  onChangeText={setPrompt}
                  placeholder={t(world.id === 'web' ? 'builder.webPlaceholder' : 'builder.gamePlaceholder')}
                  placeholderTextColor={colors.subtle}
                  multiline
                  maxLength={limits.max}
                  style={[styles.input, isPersian && styles.rtlInput]}
                  accessibilityLabel={t('builder.promptLabel')}
                />
                {world.id === 'game' && genres.length > 0 ? (
                  <View testID="genre-picker">
                    <Text style={[styles.label, rtlText]}>{t('builder.genreLabel')}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                      {[{ id: 'auto', label: { en: t('builder.genreAuto'), fa: t('builder.genreAuto') } }, ...genres].map((g) => {
                        const selected = g.id === genre;
                        return (
                          <TouchableOpacity
                            key={g.id}
                            testID={`genre-${g.id}`}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => setGenre(g.id)}
                            style={[styles.chip, selected && { borderColor: world.light, backgroundColor: 'rgba(255,255,255,0.08)' }]}
                          >
                            <Text style={[styles.chipText, selected && { color: world.light }]}>
                              {isPersian ? g.label.fa : g.label.en}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}
                <Text style={[styles.counter, rtlText]}>
                  {longEnough ? `${trimmed.length} / ${limits.max}` : t('builder.minChars', { count: limits.min })}
                </Text>
                {error ? <Text style={[styles.error, rtlText]}>{error}</Text> : null}
                <TouchableOpacity
                  testID="builder-submit"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !longEnough || busy, busy }}
                  disabled={!longEnough || busy}
                  onPress={submit}
                  style={[styles.primary, (!longEnough || busy) && styles.disabled]}
                >
                  {busy ? (
                    <ActivityIndicator color="#1F1405" />
                  ) : (
                    <Text style={styles.primaryText}>
                      {authenticated ? t('builder.submit') : t('builder.signInToBuild')}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )
          ) : (
            <View style={[styles.card, { borderTopColor: world.light }]} testID="world-soon">
              <View style={[styles.badge, { borderColor: world.light }]}>
                <Text style={[styles.badgeText, { color: world.light }]}>{t('world.soonBadge')}</Text>
              </View>
              <Text style={[styles.body, rtlText]}>{t('world.soonBody')}</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.secondary} onPress={goBack}>
                <Text style={styles.secondaryText}>{t('world.soonCta')}</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#05070F' },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  backButton: { minHeight: 40, justifyContent: 'center', paddingEnd: 12 },
  backText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hero: { alignItems: 'center', justifyContent: 'center', height: 220 },
  heroGlow: { position: 'absolute' },
  // a circle squashed flat reads as an orbit seen from slightly above
  heroOrbit: {
    position: 'absolute',
    width: 290,
    height: 290,
    borderRadius: 145,
    borderWidth: 2,
    borderColor: 'rgba(255, 196, 102, 0.5)',
    transform: [{ scaleY: 0.2 }],
  },
  // only the near (lower) arc is drawn over the planet
  heroOrbitFront: {
    borderColor: 'transparent',
    borderBottomColor: 'rgba(255, 214, 140, 0.95)',
  },
  kicker: { textAlign: 'center', fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  title: {
    color: colors.text,
    textAlign: 'center',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 6,
    textShadowColor: 'rgba(255, 170, 60, 0.45)',
    textShadowRadius: 12,
  },
  tagline: { color: colors.muted, textAlign: 'center', fontSize: 15, marginTop: 6 },
  card: {
    marginTop: 22,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderTopWidth: 2,
    borderColor: 'rgba(231, 189, 114, 0.38)',
    backgroundColor: 'rgba(8, 12, 26, 0.88)',
    shadowColor: '#FFB547',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '900', marginBottom: 6 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 22 },
  label: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.4, marginTop: 16, marginBottom: 8 },
  input: {
    minHeight: 110,
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  rtlInput: { textAlign: 'right', writingDirection: 'rtl' },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  counter: { color: colors.subtle, fontSize: 11, marginTop: 6 },
  error: { color: colors.danger, marginTop: 10 },
  primary: {
    marginTop: 14,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: '#FFE2A3',
    shadowColor: '#FFB547',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  primaryText: { color: '#1F1405', fontSize: 15, fontWeight: '900' },
  disabled: { opacity: 0.45 },
  secondary: { marginTop: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 10 },
  badgeText: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  rtlText: { writingDirection: 'rtl', letterSpacing: 0 },
});
