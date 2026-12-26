import React, { useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import WorldCreator from '../components/WorldCreator';
import StagePills from '../components/StagePills';
import { isCreatorWorld } from '../creators';
import { CHARACTER_STAGE_ART, PLANET_ART, WORLD_ART } from '../cosmosArt';
import api, { BUILD_PROMPT_LIMITS, type CreatedJob, type GameGenreInfo } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { RootStackParamList } from '../navigation/types';
import { getWorld, isWorldId } from '../worlds';
import { extractErrorMessage } from '../utils/errors';
import { colors } from '../theme';
import GlassView from '../components/GlassView';
import PlusLockCard from '../components/PlusLockCard';
import WorldAtmosphere from '../components/WorldAtmosphere';
import WorldStage from '../components/worldStage/WorldStage';
import GenreTiles, { mergeGenres } from '../components/worldStage/GenreTiles';
import GameplayReel from '../components/worldStage/GameplayReel';
import { VIDEO_SCENES } from '../media/showcase';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import VideoHero from '../components/VideoHero';
import { sound } from '../sound/sounds';
import { WORLD_FX } from '../worldFx';
import { usePlan } from '../hooks/usePlan';
import { PLUS_ONLY_WORLDS, PLUS_WORLDS } from '../monetization';
import PlusBadge from '../components/PlusBadge';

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
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    // each world has its own soft score; it crossfades in from Home's
    sound.setAmbience(world.id);
    // …and announces itself with its own orchestral cue (skipped if the card tap just played it)
    sound.playSection(world.id);
  }, [focused, world.id]);
  const [prompt, setPrompt] = useState(route.params?.prompt ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [job, setJob] = useState<CreatedJob | null>(null);
  const [genres, setGenres] = useState<GameGenreInfo[]>([]);
  const [genre, setGenre] = useState('auto');
  const plusFeature = PLUS_WORLDS[world.id];
  const plan = usePlan(authenticated);
  const sealed = authenticated && plan.locked(plusFeature);
  const motion = useMotionAllowed();
  // Entering a world: the planet you tapped rushes toward you and opens into its scene.
  const [enter] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let cancelled = false;
    const run = (reduce: boolean) => {
      if (cancelled) return;
      if (reduce) {
        enter.setValue(1);
        return;
      }
      // a world opening comes to rest with a soft balance/settle (owner, 2026-12-19)
      sound.play('settle');
      Animated.timing(enter, { toValue: 1, duration: WORLD_ENTER_MS, easing: Easing.bezier(0.33, 0, 0.15, 1), useNativeDriver: true }).start();
    };
    const check = AccessibilityInfo.isReduceMotionEnabled?.();
    if (check && typeof check.then === 'function') check.then(run, () => run(false));
    else run(false);
    return () => {
      cancelled = true;
    };
  }, [enter]);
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
      sound.play('success');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <CosmosBackdrop tint={world.color} dim />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={[styles.topBar, isPersian ? styles.topBarRtl : null]} testID="world-topbar">
            <TouchableOpacity
              testID="world-back"
              accessibilityRole="button"
              accessibilityLabel={t('world.back')}
              onPress={() => { sound.play('click'); goBack(); }}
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
                  transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [1.45, 1] }) }],
                },
              ]}
            >
              {world.id === 'video' ? (
                // VIDEO v2: no painted set behind the screen — a dark theatre lit by the footage itself
                <Image
                  source={VIDEO_SCENES[0].still}
                  blurRadius={24}
                  style={{ position: 'absolute', left: -20, top: -20, width: winWidth + 40, height: heroHeight + 40, opacity: 0.28 }}
                  resizeMode="cover"
                  testID="world-art-video"
                />
              ) : (
                <Image
                  source={world.id === 'character' ? CHARACTER_STAGE_ART : WORLD_ART[world.id]}
                  style={{ position: 'absolute', left: 0, width: winWidth, height: artHeight, top: -artHeight * ART_TOP_CROP }}
                  resizeMode="cover"
                  testID={`world-art-${world.id}`}
                />
              )}
              <EdgeFade edge="top" size={56} />
              <EdgeFade edge="bottom" size={96} />
            </Animated.View>
            {world.id === 'video' ? null : <WorldAtmosphere world={world} height={heroHeight} />}
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: enter.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] }) }]}>
              <WorldStage
                world={world}
                steps={steps}
                width={winWidth}
                height={heroHeight}
                active={motion && focused}
                rtl={isPersian}
                stepsLabel={t('world.stepsTitle')}
              />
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
          <View style={styles.kickerRow}>
            <Text style={[styles.sector, { backgroundColor: world.light, shadowColor: world.color }]} testID="world-sector">{WORLD_FX[world.id].sector}</Text>
            <Text style={[styles.kicker, { color: world.light }]}>{t('world.kicker')} · {t(`planets.${world.id}`)}</Text>
            {PLUS_ONLY_WORLDS.includes(world.id) ? <PlusBadge /> : null}
          </View>
          {world.id === 'game' ? (
            <View style={[styles.apkRow, isPersian ? { flexDirection: 'row-reverse' } : null]} testID="world-apk-plus">
              <PlusBadge small />
              <Text style={[styles.apkText, rtlText]}>{t('plusPricing.apkNote')}</Text>
            </View>
          ) : null}
          <Text style={[styles.title, rtlText]} accessibilityRole="header">
            {t(`world.${world.id}.title`)}
          </Text>
          <Text style={[styles.tagline, rtlText]}>{t(`world.${world.id}.tagline`)}</Text>
          {world.id === 'video' ? (
            <View style={styles.videoHero}>
              <VideoHero width={winWidth - 40} active={motion && focused} rtl={Boolean(isPersian)} />
            </View>
          ) : null}

          {world.id === 'game' ? (
            <View style={styles.gameTypes} testID="game-types">
              <GameplayReel width={winWidth - 40} color={world.color} light={world.light} active={motion && focused} />
              <Text style={[styles.sectionTitle, styles.typesTitle, { color: world.light }, rtlText]}>{t('world.game.typesTitle')}</Text>
              <GenreTiles
                genres={mergeGenres(genres)}
                selected={genre}
                onSelect={(id) => {
                  if (genres.some((g) => g.id === id)) setGenre(id);
                }}
                color={world.color}
                light={world.light}
                active={motion && focused}
                persian={isPersian}
                width={winWidth - 40}
              />
            </View>
          ) : null}

          {sealed && plusFeature ? (
            <PlusLockCard
              feature={plusFeature}
              color={world.color}
              light={world.light}
              cost={plan.info?.featurePass?.costCredits}
              hours={plan.info?.featurePass?.hours}
              passEnabled={plan.info?.featurePass?.enabled !== false}
              onUnlocked={plan.refresh}
              onEarn={() => navigation.navigate('Earn', { unlock: plusFeature })}
            />
          ) : isCreatorWorld(world.id) ? (
            <WorldCreator
              key={`${world.id}-${route.params?.mode ?? ''}`}
              world={world as typeof world & { id: 'video' | 'audio' | 'character' | 'threeD' }}
              authenticated={authenticated}
              initialPrompt={route.params?.prompt}
              initialMode={route.params?.mode}
              onNeedAuth={(idea, mode) => {
                // Keep the idea and mode on this route so they are still here after signing in.
                navigation.setParams({ prompt: idea || undefined, mode });
                navigation.navigate('Auth');
              }}
              onOpenJobs={() => navigation.navigate('Main', { screen: 'Jobs' })}
              figureLocked={authenticated && plan.locked('character_3d')}
              onEarn={() => navigation.navigate('Earn')}
            />
          ) : world.builder ? (
            job ? (
              <GlassView rim={world.light} radius={22} glow style={styles.card} testID="world-queued">
                <StagePills world={world.id === 'web' ? 'web' : 'game'} active={1} />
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
              </GlassView>
            ) : (
              <GlassView rim={world.light} radius={22} glow style={styles.card} testID="world-builder">
                {/* Promo v2: the build stages (WIREFRAME → … → PLAYABLE for games) above the prompt. */}
                <StagePills world={world.id === 'web' ? 'web' : 'game'} active={0} />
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
              </GlassView>
            )
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  videoHero: { marginTop: 14, marginBottom: 6, alignItems: 'center' },
  apkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  apkText: { flexShrink: 1, color: '#FFE2A3', fontSize: 12.5, fontWeight: '700' },
  kickerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sector: { color: '#04060F', fontSize: 10, fontWeight: '900', letterSpacing: 1.6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4, overflow: 'hidden', shadowOpacity: 0.8, shadowRadius: 8 },
  safe: { flex: 1, backgroundColor: '#05070F' },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  // Persian reads right to left: back sits on the right, the language switch on the left.
  topBarRtl: { flexDirection: 'row-reverse' },
  backButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 6 },
  backText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hero: { alignItems: 'center', justifyContent: 'center', marginHorizontal: -20, marginTop: 6, overflow: 'hidden' },
  scene: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  portal: { width: 150, height: 150 },
  gameTypes: { marginTop: 22 },
  typesTitle: { marginTop: 18 },
  sectionTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1.6, marginBottom: 10, textAlign: 'center' },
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
  rtlText: { writingDirection: 'rtl', letterSpacing: 0 },
});

/** How long the camera settles into a world after the planet rushes past. */
export const WORLD_ENTER_MS = 2100;

/** Share of the tall world art cropped off the top (sky), and share shown. */
const ART_TOP_CROP = 0.22;
const ART_VISIBLE = 0.76;
const FADE_STEPS = 14;

/**
 * Soft edge into the backdrop without a gradient library. Every band starts at
 * the edge and they get shorter step by step, so their opacities add up into a
 * smooth ramp (0.92 at the edge, 0 inside). Bands never meet side by side,
 * which avoids the thin dark seams that overlapping bands draw.
 */
export function fadeBands(size: number, steps = FADE_STEPS, edgeOpacity = 0.92): { height: number; opacity: number }[] {
  // target coverage at depth x (0 = the edge, 1 = fully inside): edgeOpacity * (1 - x)^2
  const target = (x: number) => edgeOpacity * (1 - x) * (1 - x);
  const bands: { height: number; opacity: number }[] = [];
  let covered = 0; // coverage of the longer bands already placed
  for (let k = 0; k < steps; k += 1) {
    // band k reaches from the edge to depth (steps - k) / steps; the strip just
    // inside its end is covered by bands 0..k, aim it at its midpoint target.
    const want = target((steps - k - 0.5) / steps);
    const a = covered >= want ? 0 : (want - covered) / (1 - covered);
    bands.push({ height: Math.round((size * (steps - k)) / steps * 100) / 100, opacity: Math.round(a * 1000) / 1000 });
    covered = 1 - (1 - covered) * (1 - a);
  }
  return bands.filter((b) => b.opacity > 0);
}

function EdgeFade({ edge, size }: { edge: 'top' | 'bottom'; size: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height: size, [edge]: 0 }}>
      {fadeBands(size).map((b, i) => (
        <View
          key={i}
          style={{ position: 'absolute', left: 0, right: 0, height: b.height, [edge]: 0, backgroundColor: `rgba(5, 7, 15, ${b.opacity})` }}
        />
      ))}
    </View>
  );
}
