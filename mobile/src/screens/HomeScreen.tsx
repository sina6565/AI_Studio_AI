import React, { useEffect, useRef, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import OrbitUniverse, { type PlanetPoint } from '../components/OrbitUniverse';
import SinaGuideBubble from '../components/SinaGuideBubble';
import { COSMOS_ART, HORIZON_ASPECT, MARK_ASPECT, PLANET_ART } from '../cosmosArt';
import { useAuth } from '../context/AuthContext';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import type { RootStackParamList } from '../navigation/types';
import { getWorld, worldForIdea, type WorldId } from '../worlds';
import SoftGlow from '../components/SoftGlow';
import SoundToggle from '../sound/SoundToggle';
import { sound } from '../sound/sounds';
import { colors } from '../theme';
import GlassView from '../components/GlassView';
import SectionRail from '../components/SectionRail';
import VideoHero from '../components/VideoHero';
import type { ProSection } from '../proSections';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export default function HomeScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { authenticated } = useAuth();
  const isPersian = i18n.language?.startsWith('fa');
  const focused = useIsFocused();
  useEffect(() => { if (focused) sound.setAmbience('home'); }, [focused]);
  const motionAllowed = useMotionAllowed();
  const { width, height: winHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [idea, setIdea] = useState('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const stage = Math.min(Math.max(width - 8, 280), 440);
  const horizonWidth = Math.max(width * 1.5, 520);
  const rtlText = isPersian ? styles.rtlText : null;

  // Focus fly-in (owner, 2026-12-19, v2): ONLY the planet you chose comes
  // forward — slowly and smoothly, from where it was on its orbit to the
  // middle of the screen — while the rest of the universe stays put and
  // dims away. The world screen then opens from that planet. Reset on return.
  const [push] = useState(() => new Animated.Value(0));
  const pushing = useRef(false);
  const [focus, setFocus] = useState<{ id: WorldId; x: number; y: number; d: number } | null>(null);
  const overlayRef = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (focused) {
      pushing.current = false;
      push.setValue(0);
    }
  }, [focused, push]);
  useEffect(() => {
    const sub = navigation.addListener?.('focus', () => setFocus(null));
    return () => sub?.();
  }, [navigation]);

  const openWorld = (world: WorldId, prompt?: string, at?: PlanetPoint) => {
    if (pushing.current) return;
    const trimmed = prompt?.trim();
    const go = () => navigation.navigate('World', trimmed ? { world, prompt: trimmed } : { world });
    if (!motionAllowed) {
      sound.play('transition');
      go();
      return;
    }
    pushing.current = true;
    sound.play('swoosh');
    const start = (ox: number, oy: number) => {
      const from = at ?? { x: width / 2, y: winHeight * 0.32, d: Math.round(stage * 0.18) };
      setFocus({ id: world, x: from.x - ox, y: from.y - oy, d: from.d });
      Animated.timing(push, { toValue: 1, duration: HOME_FOCUS_MS, easing: Easing.bezier(0.42, 0, 0.18, 1), useNativeDriver: true }).start(() => go());
    };
    const node = overlayRef.current;
    if (node && typeof node.measureInWindow === 'function') node.measureInWindow((ox: number, oy: number) => start(ox || 0, oy || 0));
    else start(0, 0);
  };

  // A section card: worlds fly in through their planet; Chat opens SINA (the guide); Image opens
  // the Studio (sign-in first when signed out — the same rule as every other studio entry).
  const openSection = (sec: ProSection) => {
    if (sec.target.kind === 'world') { openWorld(sec.target.world); return; }
    if (sec.target.kind === 'guide') { navigation.navigate('Guide'); return; }
    if (authenticated) navigation.navigate('Main', { screen: 'Studio' });
    else navigation.navigate('Auth', { mode: 'login' });
  };

  // where the chosen planet ends: centred, at the size the world screen's portal planet starts from
  const focusEnd = { x: width / 2, y: winHeight * 0.36, d: FOCUS_END_D };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <CosmosBackdrop />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* top bar: logo, language, account */}
          <View style={[styles.topBar, isPersian ? styles.topBarRtl : null]}>
            <View style={[styles.brand, isPersian ? styles.rowRtl : null]} accessible accessibilityRole="header" accessibilityLabel="SINA AI STUDIO">
              <Image source={COSMOS_ART.brandMark} style={styles.logo} resizeMode="contain" />
              <View>
                <Text style={styles.brandName}>SINA</Text>
                <Text style={styles.brandSub}>AI STUDIO</Text>
              </View>
            </View>
            <View style={[styles.topActions, isPersian ? styles.rowRtl : null]}>
              <SoundToggle />
              <LanguageToggle />
              {/* v3: no sign-in in the top bar — the welcome panel below carries it. */}
              {authenticated && (
                <TouchableOpacity
                  testID="account-button"
                  accessibilityRole="button"
                  onPress={() => { sound.play('click'); navigation.navigate('Main'); }}
                  style={styles.accountButton}
                >
                  <Text style={styles.accountText}>{t('home.studio')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <Animated.View
            style={[
              styles.stage,
              // the universe itself barely moves: a calm 4 % drift back, so the chosen planet reads as coming forward
              { transform: [{ scale: push.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] },
            ]}
          >
            <OrbitUniverse
              size={stage}
              active={focused && motionAllowed && !focus}
              onSelectWorld={(id, at) => openWorld(id, undefined, at)}
              onPressCore={() => inputRef.current?.focus()}
            />
          </Animated.View>

          <Text style={[styles.tagline, rtlText]} accessibilityRole="header" testID="home-tagline">
            {t('home.heroLine1')}
            {'\n'}
            {t('home.heroLine2')} <Text style={styles.taglineAccent}>{t('home.heroAccent')}</Text>
          </Text>
          <Text style={[styles.sub, rtlText]}>{t('home.sub')}</Text>

          {/* the glowing limb of a world, as on the web landing */}
          <View pointerEvents="none" style={styles.horizonRow}>
            <Image
              source={COSMOS_ART.horizon}
              style={{ width: horizonWidth, height: horizonWidth / HORIZON_ASPECT }}
              resizeMode="stretch"
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
          </View>

          {/* one idea */}
          <GlassView rim="gold" radius={22} glow style={styles.promptCard}>
            <Text style={[styles.promptLabel, rtlText]}>{t('home.promptLabel')}</Text>
            <TextInput
              ref={inputRef}
              testID="home-prompt"
              value={idea}
              onChangeText={setIdea}
              placeholder={t('home.promptPlaceholder')}
              placeholderTextColor={colors.subtle}
              multiline
              maxLength={2000}
              style={[styles.promptInput, isPersian && styles.rtlInput]}
              accessibilityLabel={t('home.promptLabel')}
            />
            <View style={styles.promptActions}>
              <TouchableOpacity
                testID="home-create"
                accessibilityRole="button"
                onPress={() => { sound.play('click'); openWorld(worldForIdea(idea), idea); }}
                style={[styles.actionButton, styles.actionPrimary]}
              >
                <Text style={styles.actionPrimaryText}>{t('home.create')}</Text>
              </TouchableOpacity>
            </View>
          </GlassView>

          {/* the seven studio sections, each with its own art and orchestral cue */}
          <Text style={[styles.sectionsTitle, rtlText]} accessibilityRole="header">{t('pro.sectionsTitle')}</Text>
          <SectionRail active={focused} allowed={motionAllowed} rtl={Boolean(isPersian)} onSelect={openSection} />

          {/* the VIDEO world's moving hero: Iron Warden on the film strip */}
          <View style={styles.videoBand}>
            <VideoHero width={width - 36} active={focused && motionAllowed && !focus} rtl={Boolean(isPersian)}>
              <Text style={[styles.videoTitle, rtlText]}>{t('pro.videoTitle')}</Text>
              <TouchableOpacity
                testID="home-video-cta"
                accessibilityRole="button"
                onPress={() => { sound.playSection('video'); openWorld('video'); }}
                style={[styles.actionButton, styles.actionPrimary, styles.videoCta]}
              >
                <Text style={styles.actionPrimaryText}>{t('pro.videoCta')}</Text>
              </TouchableOpacity>
            </VideoHero>
          </View>

          {authenticated ? (
            <TouchableOpacity
              testID="home-open-studio"
              accessibilityRole="button"
              onPress={() => { sound.play('click'); navigation.navigate('Main'); }}
              style={styles.studioLink}
            >
              <Text style={[styles.studioLinkText, rtlText]}>{t('home.openStudio')}</Text>
            </TouchableOpacity>
          ) : (
            <GlassView rim="gold" radius={24} glow style={styles.welcomeCard} testID="home-welcome">
              <Text style={[styles.welcomeKicker, rtlText]}>{t('home.welcome')}</Text>
              <Text style={styles.welcomeBrand}>SINA AI STUDIO</Text>
              <Text style={[styles.welcomeTagline, rtlText]}>{t('home.welcomeTagline')}</Text>
              <View style={styles.welcomeActions}>
                <TouchableOpacity
                  testID="home-login"
                  accessibilityRole="button"
                  onPress={() => { sound.play('click'); navigation.navigate('Auth', { mode: 'login' }); }}
                  style={[styles.actionButton, styles.actionPrimary]}
                >
                  <Text style={styles.actionPrimaryText}>{t('home.login')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="home-signup"
                  accessibilityRole="button"
                  onPress={() => { sound.play('click'); navigation.navigate('Auth', { mode: 'register' }); }}
                  style={[styles.actionButton, styles.actionGhost]}
                >
                  <Text style={styles.actionGhostText}>{t('home.signUp')}</Text>
                </TouchableOpacity>
              </View>
            </GlassView>
          )}

          <Text style={[styles.hint, rtlText]}>{t('home.worldsHint')}</Text>
          <TouchableOpacity
            testID="home-earn"
            accessibilityRole="button"
            onPress={() => navigation.navigate('Earn')}
            style={styles.earnRow}
          >
            <Text style={styles.earnGlyph}>✦</Text>
            <Text style={[styles.earnText, rtlText]}>{t('home.earn')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="home-plus"
            accessibilityRole="button"
            onPress={() => navigation.navigate('Plus')}
            style={styles.earnRow}
          >
            <Text style={styles.earnGlyph}>✦</Text>
            <Text style={[styles.earnText, rtlText]}>{t('plusPricing.homeEntry')}</Text>
          </TouchableOpacity>
          {/* room for SINA, who floats over the bottom of Home */}
          <View style={styles.guideSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>
      <SinaGuideBubble
        active={focused && motionAllowed}
        bottom={Math.max(12, insets.bottom + 8)}
        onOpenGuide={() => navigation.navigate('Guide')}
        onPickTopic={(topic) => navigation.navigate('Guide', { topic })}
      />
      <View ref={overlayRef} pointerEvents="none" style={styles.pushVeil} collapsable={false}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#05070F', opacity: push.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, 0.78, 0.94] }) }]} testID="home-push-veil" />
        {focus ? (
          <Animated.View
            testID="home-focus-planet"
            style={{
              position: 'absolute',
              left: focus.x - focus.d / 2,
              top: focus.y - focus.d / 2,
              width: focus.d,
              height: focus.d,
              transform: [
                { translateX: push.interpolate({ inputRange: [0, 1], outputRange: [0, focusEnd.x - focus.x] }) },
                { translateY: push.interpolate({ inputRange: [0, 1], outputRange: [0, focusEnd.y - focus.y] }) },
                { scale: push.interpolate({ inputRange: [0, 1], outputRange: [1, focusEnd.d / Math.max(1, focus.d)] }) },
              ],
            }}
          >
            <Animated.View style={[styles.focusGlow, { left: -focus.d * 0.45, top: -focus.d * 0.45, opacity: push.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.7] }) }]}>
              <SoftGlow diameter={focus.d * 1.9} color={getWorld(focus.id).color} strength={0.6} rings={6} />
            </Animated.View>
            <Image source={PLANET_ART[focus.id]} style={{ width: focus.d, height: focus.d }} resizeMode="contain" />
          </Animated.View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

/** How long the chosen planet takes to come forward before its world opens (slow and smooth, owner 2026-12-19). */
export const HOME_FOCUS_MS = 1600;
/** Kept for older imports: same as HOME_FOCUS_MS. */
export const HOME_PUSH_MS = HOME_FOCUS_MS;
/** Diameter the chosen planet reaches; the world screen's portal planet starts at this size. */
export const FOCUS_END_D = 150;

const styles = StyleSheet.create({
  sectionsTitle: { color: '#FFF3D6', fontSize: 20, fontWeight: '800', marginTop: 22, letterSpacing: 0.2 },
  videoBand: { marginTop: 8, marginBottom: 18, alignItems: 'center' },
  videoTitle: { color: '#FFE3A0', fontSize: 18, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 10 },
  videoCta: { marginTop: 10, paddingHorizontal: 14, minHeight: 36 },
  pushVeil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  focusGlow: { position: 'absolute' },
  safe: { flex: 1, backgroundColor: '#05070F' },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: 36 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    gap: 8,
  },
  // Persian reads right to left: the logo sits on the right, the actions on the left.
  topBarRtl: { flexDirection: 'row-reverse' },
  rowRtl: { flexDirection: 'row-reverse' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  logo: { width: 40, height: 40 / MARK_ASPECT },
  brandName: {
    color: colors.gold,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 2.4,
    textShadowColor: 'rgba(255, 170, 60, 0.55)',
    textShadowRadius: 10,
  },
  brandSub: { color: '#F3D9A4', fontSize: 8, fontWeight: '800', letterSpacing: 2.4, marginTop: 1 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountButton: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.7)',
    backgroundColor: 'rgba(60, 38, 8, 0.45)',
  },
  accountText: { color: colors.gold, fontSize: 12, fontWeight: '800' },
  earnRow: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255, 195, 77, 0.45)', backgroundColor: 'rgba(255, 170, 50, 0.08)' },
  earnGlyph: { color: '#FFD36B', fontSize: 14, fontWeight: '900' },
  earnText: { color: '#FFE2A3', fontSize: 13, fontWeight: '800' },
  stage: { alignItems: 'center', marginTop: 6 },
  tagline: {
    color: '#E9ECF5',
    fontSize: 22,
    lineHeight: 29,
    fontWeight: '900',
    letterSpacing: 1.4,
    textAlign: 'center',
    marginTop: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowRadius: 8,
  },
  taglineAccent: {
    color: colors.gold,
    textShadowColor: 'rgba(255, 170, 60, 0.6)',
    textShadowRadius: 12,
  },
  sub: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
    marginHorizontal: 8,
  },
  horizonRow: { alignItems: 'center', marginTop: 4, marginHorizontal: -18, overflow: 'hidden' },
  promptCard: {
    marginTop: -26,
    padding: 14,
  },
  promptLabel: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 8,
  },
  promptInput: {
    minHeight: 64,
    maxHeight: 140,
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
    paddingVertical: 6,
  },
  rtlInput: { textAlign: 'right', writingDirection: 'rtl' },
  promptActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  actionButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  actionPrimary: {
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: '#FFE2A3',
    shadowColor: '#FFB547',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  actionPrimaryText: { color: '#1F1405', fontSize: 14, fontWeight: '900' },
  actionGhost: { borderWidth: 1, borderColor: 'rgba(231, 189, 114, 0.5)', backgroundColor: 'rgba(255, 255, 255, 0.04)' },
  actionGhostText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  welcomeCard: {
    marginTop: 16,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  welcomeKicker: { color: colors.text, fontSize: 15, fontWeight: '700' },
  welcomeBrand: {
    color: colors.gold,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginTop: 2,
    textShadowColor: 'rgba(255, 170, 60, 0.5)',
    textShadowRadius: 10,
  },
  welcomeTagline: { color: colors.muted, fontSize: 13, marginTop: 4 },
  welcomeActions: { flexDirection: 'row', gap: 10, marginTop: 14, alignSelf: 'stretch' },
  studioLink: { alignSelf: 'center', marginTop: 14, minHeight: 40, justifyContent: 'center', paddingHorizontal: 12 },
  studioLinkText: { color: colors.gold, fontSize: 14, fontWeight: '800' },
  guideSpacer: { height: 96 },
  hint: { color: colors.subtle, fontSize: 11, textAlign: 'center', marginTop: 14, letterSpacing: 0.4 },
  rtlText: { writingDirection: 'rtl', letterSpacing: 0 },
});
