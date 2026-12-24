import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import { PLANET_ART, WORLD_ART } from '../cosmosArt';
import api, { BUILD_PROMPT_LIMITS, type CreatedJob, type GameGenreInfo } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { RootStackParamList } from '../navigation/types';
import { getWorld, isWorldId } from '../worlds';
import { extractErrorMessage } from '../utils/errors';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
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
  const focused = useIsFocused();
  const motionAllowed = useMotionAllowed();
  const isPersian = i18n.language?.startsWith('fa');
  const world = getWorld(isWorldId(route.params?.world) ? route.params.world : 'game');
  const [prompt, setPrompt] = useState(route.params?.prompt ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [job, setJob] = useState<CreatedJob | null>(null);
  const [genres, setGenres] = useState<GameGenreInfo[]>([]);
  const [genre, setGenre] = useState('auto');
  // The planet rushes toward the camera, then the scene settles into a slow cinematic drift.
  const [enter] = useState(() => new Animated.Value(0));
  const [sceneMotion] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motionAllowed) {
      enter.setValue(1);
      return undefined;
    }
    const transition = Animated.timing(enter, {
      toValue: 1,
      duration: 1100,
      easing: Easing.bezier(0.6, 0, 0.2, 1),
      useNativeDriver: true,
    });
    transition.start();
    return () => transition.stop();
  }, [enter, motionAllowed]);
  useEffect(() => {
    if (!focused || !motionAllowed) {
      sceneMotion.stopAnimation();
      sceneMotion.setValue(0);
      return undefined;
    }
    const drift = Animated.loop(
      Animated.sequence([
        Animated.timing(sceneMotion, { toValue: 1, duration: 11000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sceneMotion, { toValue: 0, duration: 11000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    drift.start();
    return () => drift.stop();
  }, [focused, motionAllowed, sceneMotion]);
  const rawSteps = t(`world.${world.id}.steps`, { returnObjects: true });
  // Show the painted scene from its first to its last waypoint (the art is a
  // tall 476×768 map; a fixed 300 px "cover" crop hid the outer waypoints).
  const { width: winWidth } = useWindowDimensions();
  const artHeight = (winWidth * 768) / 476;
  const heroHeight = Math.min(560, artHeight * ART_VISIBLE);
  const steps = Array.isArray(rawSteps) ? (rawSteps as string[]) : [];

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
  const sceneScale = sceneMotion.interpolate({ inputRange: [0, 1], outputRange: [1.035, 1.09] });
  const sceneTranslateY = sceneMotion.interpolate({ inputRange: [0, 1], outputRange: [2, -10] });
  const scanTranslateX = sceneMotion.interpolate({ inputRange: [0, 1], outputRange: [-winWidth * 0.75, winWidth * 0.75] });
  const scanOpacity = sceneMotion.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.22, 0.22, 0] });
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

          <View style={[styles.hero, { height: heroHeight }]} testID="world-hero">
            <Animated.View
              pointerEvents="none"
              style={[
                styles.scene,
                {
                  opacity: enter.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0.4, 1] }),
                  transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [1.3, 1] }) }],
                },
              ]}
            >
              <Animated.Image
                source={WORLD_ART[world.id]}
                resizeMode="cover"
                testID={`world-art-${world.id}`}
                style={[
                  styles.worldImage,
                  {
                    width: winWidth,
                    height: artHeight,
                    top: -artHeight * ART_TOP_CROP,
                    transform: [{ scale: sceneScale }, { translateY: sceneTranslateY }],
                  },
                ]}
              />
              <View pointerEvents="none" style={[styles.worldWash, { backgroundColor: `${world.color}22` }]} />
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.scanLine,
                  { backgroundColor: world.light, shadowColor: world.light, opacity: scanOpacity, transform: [{ translateX: scanTranslateX }] },
                ]}
              />
              <EdgeFade edge="top" size={56} />
              <EdgeFade edge="bottom" size={220} />
              <View pointerEvents="none" style={styles.heroCopy}>
                <Text style={[styles.kicker, { color: world.light }]}>{t('world.kicker')} · {t(`planets.${world.id}`)}</Text>
                <Text style={[styles.title, rtlText]} accessibilityRole="header">
                  {t(`world.${world.id}.title`)}
                </Text>
                <Text style={[styles.tagline, rtlText]}>{t(`world.${world.id}.tagline`)}</Text>
              </View>
            </Animated.View>
            <Animated.Image
              source={PLANET_ART[world.id]}
              resizeMode="contain"
              style={[
                styles.portal,
                {
                  opacity: enter.interpolate({ inputRange: [0, 0.55, 0.9], outputRange: [1, 0.9, 0] }),
                  transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [1, 4.2] }) }],
                },
              ]}
            />
          </View>
          <View style={styles.route} testID="world-steps" accessibilityLabel={t('world.stepsTitle')}>
            <Text style={[styles.routeTitle, { color: world.light }, isPersian && styles.routeTitleRtl]}>{t('world.stepsTitle')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.stepTrack, isPersian && styles.stepTrackRtl]}
            >
              {steps.map((step, i) => (
                <View key={step} style={[styles.stepCard, { borderColor: `${world.color}88` }]} testID={`world-step-${i}`}>
                  <View style={[styles.stepOrb, { backgroundColor: world.color, shadowColor: world.color, borderColor: world.light }]}>
                    <Text style={styles.orbText}>{isPersian ? (i + 1).toLocaleString('fa-IR') : String(i + 1).padStart(2, '0')}</Text>
                  </View>
                  <View style={[styles.stepMarker, { backgroundColor: world.light }]} />
                  <Text style={[styles.stepText, rtlText]}>{step}</Text>
                </View>
              ))}
            </ScrollView>
          </View>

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
  hero: { alignItems: 'center', justifyContent: 'center', marginHorizontal: -20, marginTop: 6, overflow: 'hidden' },
  scene: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  worldImage: { position: 'absolute', left: 0 },
  worldWash: { ...StyleSheet.absoluteFill, opacity: 0.18 },
  scanLine: {
    position: 'absolute',
    top: '12%',
    bottom: '16%',
    left: '50%',
    width: 2,
    shadowOpacity: 0.9,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  heroCopy: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 34,
    alignItems: 'center',
  },
  portal: { width: 150, height: 150 },
  route: { marginTop: 14, paddingVertical: 4 },
  routeTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1.6, marginBottom: 12, textAlign: 'left' },
  routeTitleRtl: { textAlign: 'right', letterSpacing: 0 },
  stepTrack: { gap: 10, paddingHorizontal: 2, paddingBottom: 8 },
  stepTrackRtl: { flexDirection: 'row-reverse' },
  stepCard: {
    width: 150,
    minHeight: 104,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: 'rgba(8, 12, 26, 0.84)',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  stepOrb: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.75,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 0 },
    elevation: 5,
  },
  stepMarker: { position: 'absolute', top: 27, left: 38, width: 56, height: 1, opacity: 0.55 },
  orbText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  stepText: { color: colors.text, fontSize: 13, lineHeight: 19, fontWeight: '700' },
  kicker: { textAlign: 'center', fontSize: 10, fontWeight: '900', letterSpacing: 2.2, textTransform: 'uppercase' },
  title: {
    color: colors.text,
    textAlign: 'center',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 0.5,
    marginTop: 6,
    textShadowColor: 'rgba(255, 170, 60, 0.45)',
    textShadowRadius: 12,
  },
  tagline: { color: '#E8EDF8', textAlign: 'center', fontSize: 14, lineHeight: 21, marginTop: 5, textShadowColor: '#000000', textShadowRadius: 7 },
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

/** Share of the tall world art cropped off the top (sky), and share shown. */
const ART_TOP_CROP = 0.22;
const ART_VISIBLE = 0.76;
const FADE_STEPS = 14;

/**
 * Soft edge into the backdrop without a gradient library: thin stacked bands
 * whose opacity eases from 0 to 0.92, so no hard band is visible.
 */
function EdgeFade({ edge, size }: { edge: 'top' | 'bottom'; size: number }) {
  const band = size / FADE_STEPS;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height: size, [edge]: 0 }}>
      {Array.from({ length: FADE_STEPS }, (_, i) => {
        const k = (FADE_STEPS - i) / FADE_STEPS; // 1 at the edge → 0 inside
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: band + 0.5,
              [edge]: i * band,
              backgroundColor: `rgba(5, 7, 15, ${(0.92 * k * k).toFixed(3)})`,
            }}
          />
        );
      })}
    </View>
  );
}
