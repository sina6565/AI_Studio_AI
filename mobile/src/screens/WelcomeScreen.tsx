import React, { useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  Animated,
  Easing,
  Image,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '../theme';
import { toggleAppLanguage } from '../i18n/switchLanguage';
import { markWelcomeSeen } from '../firstRun';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import { COSMOS_ART, MARK_ASPECT, PLANET_ART } from '../cosmosArt';
import CorePlanet from '../components/CorePlanet';
import { WORLDS as WORLD_DEFS } from '../worlds';
import { WORLD_FX } from '../worldFx';
import CosmosBackdrop from '../components/CosmosBackdrop';
import GlassView from '../components/GlassView';
import SectionAtmosphere from '../components/SectionAtmosphere';

type WelcomeNavigation = {
  replace: (screen: 'Home') => void;
  navigate: (screen: 'Auth', params?: { mode?: 'login' | 'register' }) => void;
};

type Props = { navigation: WelcomeNavigation };

/**
 * First-run title sequence (once per install): "SINA PRESENTS" between
 * letterbox bars, then the core and the six worlds rise into place. Entering
 * the studio or skipping marks it seen; reduced motion shows the final frame.
 */
const WORLD_NAMES: Record<string, { en: string; fa: string }> = {
  game: { en: 'Games', fa: 'بازی' },
  web: { en: 'Websites', fa: 'وب‌سایت' },
  video: { en: 'Video', fa: 'ویدئو' },
  audio: { en: 'Audio', fa: 'صدا' },
  character: { en: 'Characters', fa: 'شخصیت' },
  threeD: { en: '3D Worlds', fa: 'جهان سه‌بعدی' },
};
const WORLDS = WORLD_DEFS.map((w) => ({ ...w, ...WORLD_NAMES[w.id], mark: WORLD_FX[w.id].sector }));
const ORBIT_SPOTS: { top?: number | `${number}%`; bottom?: number; left?: `${number}%`; right?: `${number}%` }[] = [
  { top: 14, left: '46%' }, { top: 68, right: '11%' }, { bottom: 26, right: '23%' },
  { bottom: 14, left: '45%' }, { bottom: 70, left: '11%' }, { top: 62, left: '22%' },
];

export default function WelcomeScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const motion = useMotionAllowed();
  const [intro] = useState(() => new Animated.Value(motion ? 0 : 1));
  const [height, setHeight] = useState(800);
  const isPersian = i18n.language.startsWith('fa');
  const { width } = useWindowDimensions();
  const compact = width < 380;
  const spin = useState(() => new Animated.Value(0))[0];
  const counterSpin = useState(() => new Animated.Value(0))[0];
  const pulse = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    const outer = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 26000, easing: Easing.linear, useNativeDriver: true }));
    const inner = Animated.loop(Animated.timing(counterSpin, { toValue: 1, duration: 18000, easing: Easing.linear, useNativeDriver: true }));
    const breathing = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    outer.start(); inner.start(); breathing.start();
    const title = Animated.timing(intro, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    if (motion) title.start(); else intro.setValue(1);
    return () => { outer.stop(); inner.stop(); breathing.stop(); title.stop(); };
  }, [counterSpin, intro, motion, pulse, spin]);

  const presentsOpacity = intro.interpolate({ inputRange: [0, 0.12, 0.42, 0.55], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' });
  const barScale = intro.interpolate({ inputRange: [0, 0.5, 0.75], outputRange: [1, 1, 0], extrapolate: 'clamp' });
  const stageOpacity = intro.interpolate({ inputRange: [0, 0.5, 0.8], outputRange: [0, 0, 1], extrapolate: 'clamp' });
  const stageRise = intro.interpolate({ inputRange: [0.5, 1], outputRange: [26, 0], extrapolate: 'clamp' });

  const enter = () => {
    void markWelcomeSeen();
    navigation.replace('Home');
  };
  const register = () => {
    void markWelcomeSeen();
    navigation.replace('Home');
    navigation.navigate('Auth', { mode: 'register' });
  };

  const outerRotation = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const innerRotation = counterSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });
  const coreScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.055] });
  const glowOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.62] });
  const copy = isPersian
    ? {
        eyebrow: 'سیستم‌عامل خلاقیت',
        headline: 'از یک ایده،',
        highlight: 'چندین جهان بساز.',
        body: 'بازی، وب‌سایت، ویدئو، صدا، شخصیت و جهان‌های سه‌بعدی؛ همه از یک نقطه شروع می‌شوند.',
        primary: 'ورود به استودیو',
        secondary: 'ساخت حساب کاربری',
        worlds: 'شش جهان خلاقیت',
        footer: 'یک ایده. جهان‌های بی‌نهایت.',
        access: 'دسترسی آزمایشی',
        note: 'یک استودیو؛ تمام مسیرهای خلاقیت',
      }
    : {
        eyebrow: 'THE CREATIVE OPERATING SYSTEM',
        headline: 'ONE IDEA.',
        highlight: 'MULTIPLE WORLDS.',
        body: 'Create games, websites, video, audio, characters and 3D worlds — all from one place.',
        primary: 'ENTER THE STUDIO',
        secondary: 'CREATE AN ACCOUNT',
        worlds: 'SIX CREATIVE WORLDS',
        footer: 'FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE',
        access: 'BETA ACCESS',
        note: 'One studio. Every creative direction.',
      };

  const switchLanguage = () => {
    void toggleAppLanguage();
  };

  return (
    <SafeAreaView style={styles.safe} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} testID="welcome-screen">
      <StatusBar barStyle="light-content" />
      <CosmosBackdrop tint="#E7BD72" />
      <SectionAtmosphere weather="filmdust" color="#F5B83D" light="#FFE39A" height={height} intensity={0.6} seed={3} />
      <Animated.ScrollView style={{ opacity: stageOpacity, transform: [{ translateY: stageRise }] }} contentContainerStyle={[styles.content, compact && styles.contentCompact]} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={styles.brandLockup}>
            <Image source={COSMOS_ART.brandMark} style={styles.logoMark} resizeMode="contain" />
            <View>
              <Text style={styles.brandName}>SINA AI STUDIO</Text>
              <Text style={styles.brandCaption}>AI CREATIVE UNIVERSE</Text>
            </View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isPersian ? 'تغییر زبان به انگلیسی' : 'Switch language to Persian'}
            onPress={switchLanguage}
            style={styles.languageButton}
          >
            <Text style={styles.languageText}>{isPersian ? 'EN' : 'FA'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.hero}>
          <View style={styles.orbitStage}>
            <View style={[styles.star, { top: '12%', left: '14%' }]} />
            <View style={[styles.star, { top: '24%', right: '12%', width: 2, height: 2 }]} />
            <View style={[styles.star, { bottom: '18%', left: '8%', width: 2, height: 2 }]} />
            <Animated.View style={[styles.orbitOuter, { transform: [{ rotate: outerRotation }] }]}>
              <View style={styles.orbitSatellite} />
            </Animated.View>
            <Animated.View style={[styles.orbitInner, { transform: [{ rotate: innerRotation }] }]}>
              <View style={styles.orbitSatelliteInner} />
            </Animated.View>
            <Animated.View style={[styles.coreGlow, { opacity: glowOpacity, transform: [{ scale: coreScale }] }]} />
            <Animated.View style={[styles.core, { transform: [{ scale: coreScale }] }]}>
              <CorePlanet diameter={112} active={motion} testID="welcome-core" />
            </Animated.View>
            {WORLDS.map((w, i) => (
              <Image key={w.id} source={PLANET_ART[w.id]} style={[styles.orb, ORBIT_SPOTS[i], { shadowColor: w.color }]} />
            ))}
          </View>

          <View style={styles.accessPill}><View style={styles.accessDot} /><Text style={styles.accessText}>{copy.access}</Text></View>
          <Text style={styles.eyebrow}>{copy.eyebrow}</Text>
          <Text style={[styles.headline, compact && styles.headlineCompact, isPersian && styles.persianText]}>{copy.headline}</Text>
          <Text style={[styles.highlight, compact && styles.highlightCompact, isPersian && styles.persianText]}>{copy.highlight}</Text>
          <Text style={[styles.description, isPersian && styles.persianText]}>{copy.body}</Text>

          <GlassView rim="gold" radius={24} glow style={styles.ctaPanel} testID="welcome-glass">
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.primaryButton}
            onPress={enter}
            testID="welcome-enter"
          >
            <Text style={styles.primaryButtonText}>{copy.primary}</Text>
            <Text style={styles.buttonArrow}>{isPersian ? '←' : '→'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.secondaryButton}
            onPress={register}
          >
            <Text style={styles.secondaryButtonText}>{copy.secondary}</Text>
          </TouchableOpacity>
          <Text style={[styles.heroNote, isPersian && styles.persianText]}>{copy.note}</Text>
          </GlassView>
        </View>

        <View style={styles.worldsSection}>
          <View style={styles.sectionHeading}><Text style={[styles.sectionLabel, isPersian && styles.persianText]}>{copy.worlds}</Text><View style={styles.sectionRule} /></View>
          <View style={styles.worldGrid}>
            {WORLDS.map((world) => (
              <GlassView key={world.id} rim={world.color} radius={16} style={styles.worldCard} testID={`welcome-world-${world.id}`}>
                <Image source={PLANET_ART[world.id]} style={styles.worldPlanet} />
                <View style={styles.worldTextWrap}><Text style={styles.worldIndex}>{world.mark}</Text><Text style={[styles.worldName, isPersian && styles.persianText]}>{isPersian ? world.fa : world.en}</Text></View>
                <View style={[styles.worldHalo, { backgroundColor: world.color }]} />
              </GlassView>
            ))}
          </View>
        </View>
        <View style={styles.footerBlock}><View style={styles.footerLine} /><Text style={styles.footer}>{copy.footer}</Text><Text style={styles.footerBrand}>SINA STUDIO AI · 2026</Text></View>
      </Animated.ScrollView>
      {motion ? (
        <Animated.View pointerEvents="none" style={styles.titleCard} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[styles.letterbox, styles.letterboxTop, { transform: [{ scaleY: barScale }] }]} />
          <Animated.View style={[styles.letterbox, styles.letterboxBottom, { transform: [{ scaleY: barScale }] }]} />
          <Animated.Text style={[styles.presents, { opacity: presentsOpacity }]}>{t('cine.welcome.presents')}</Animated.Text>
        </Animated.View>
      ) : null}
      <TouchableOpacity accessibilityRole="button" onPress={enter} style={styles.skip} testID="welcome-skip">
        <Text style={styles.skipText}>{t('cine.welcome.skip')}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 38 },
  contentCompact: { paddingHorizontal: 18 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: { width: 40 * MARK_ASPECT, height: 40 },
  brandName: { color: colors.text, fontSize: 13, fontWeight: '900', letterSpacing: 1.1 },
  brandCaption: { color: colors.primary, fontSize: 8, fontWeight: '700', letterSpacing: 1.7, marginTop: 3 },
  languageButton: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  languageText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  hero: { alignItems: 'center', paddingTop: 14 },
  orbitStage: { height: 258, width: '100%', alignItems: 'center', justifyContent: 'center', marginBottom: 2, overflow: 'hidden' },
  star: { position: 'absolute', width: 3, height: 3, borderRadius: 2, backgroundColor: '#b9e9ff', opacity: 0.8 },
  orbitSatellite: { position: 'absolute', top: 23, right: 28, width: 11, height: 11, borderRadius: 6, backgroundColor: '#67e8f9', borderWidth: 2, borderColor: '#07101e', shadowColor: '#22d3ee', shadowOpacity: 0.9, shadowRadius: 10, elevation: 6 },
  orbitSatelliteInner: { position: 'absolute', bottom: 17, left: 21, width: 8, height: 8, borderRadius: 4, backgroundColor: '#d8b4fe', shadowColor: '#c084fc', shadowOpacity: 0.9, shadowRadius: 8 },
  accessPill: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginBottom: 17, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 30, borderWidth: 1, borderColor: 'rgba(34,211,238,0.28)', backgroundColor: 'rgba(8,47,73,0.36)' },
  accessDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#34d399' },
  accessText: { color: '#9be8f4', fontSize: 9, fontWeight: '900', letterSpacing: 1.8 },
  heroNote: { color: '#7083a8', fontSize: 10, fontWeight: '700', letterSpacing: 0.6, textAlign: 'center', marginTop: 8 },
  headlineCompact: { fontSize: 27 },
  highlightCompact: { fontSize: 24, lineHeight: 32 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 15 },
  sectionRule: { flex: 1, height: 1, backgroundColor: 'rgba(148,184,255,0.18)' },
  worldAccent: { width: 3, height: 30, borderRadius: 3 },
  worldTextWrap: { flex: 1, gap: 3 },
  worldIndex: { color: '#647594', fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  worldHalo: { position: 'absolute', right: -20, width: 46, height: 46, borderRadius: 23, opacity: 0.08 },
  footerBlock: { alignItems: 'center', marginTop: 34 },
  footerLine: { width: 54, height: 2, borderRadius: 2, backgroundColor: '#d6b46f', opacity: 0.8, marginBottom: 14 },
  footerBrand: { color: '#52617d', fontSize: 8, fontWeight: '800', letterSpacing: 1.8, marginTop: 10 },
  orbitOuter: {
    position: 'absolute', width: 220, height: 220, borderRadius: 110,
    borderWidth: 1, borderColor: 'rgba(34,211,238,0.34)', transform: [{ rotate: '24deg' }],
  },
  orbitInner: {
    position: 'absolute', width: 166, height: 166, borderRadius: 83,
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.42)', transform: [{ rotate: '-28deg' }],
  },
  coreGlow: {
    position: 'absolute', width: 128, height: 128, borderRadius: 64,
    backgroundColor: '#124d70', opacity: 0.45,
  },
  core: { width: 112, height: 112 },
  orb: { position: 'absolute', width: 30, height: 30, shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  worldPlanet: { width: 26, height: 26 },
  titleCard: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  letterbox: { position: 'absolute', left: 0, right: 0, height: '13%', backgroundColor: '#000' },
  letterboxTop: { top: 0, transformOrigin: 'top' },
  letterboxBottom: { bottom: 0, transformOrigin: 'bottom' },
  presents: { color: '#FFE39A', fontSize: 13, fontWeight: '900', letterSpacing: 6, textShadowColor: '#F5B83D', textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } },
  skip: { position: 'absolute', top: 54, end: 18, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(231,189,114,0.4)', backgroundColor: 'rgba(5,7,17,0.6)' },
  skipText: { color: '#E7BD72', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 2, marginBottom: 12, textAlign: 'center' },
  headline: { color: colors.text, fontSize: 34, fontWeight: '900', letterSpacing: -0.7, textAlign: 'center' },
  highlight: { color: '#e7bd75', fontSize: 29, fontWeight: '900', letterSpacing: -0.5, textAlign: 'center', marginTop: 2 },
  description: { color: colors.muted, fontSize: 14, lineHeight: 24, textAlign: 'center', marginTop: 16, maxWidth: 360 },
  persianText: { writingDirection: 'rtl', textAlign: 'center', letterSpacing: 0 },
  ctaPanel: { width: '100%', marginTop: 24, padding: 14, alignItems: 'center' },
  primaryButton: {
    width: '100%', paddingVertical: 16, paddingHorizontal: 18,
    borderRadius: 16, backgroundColor: '#F7B748', borderWidth: 1, borderColor: '#FFE2A3',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
    shadowColor: '#FFA53A', shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  primaryButtonText: { color: '#241300', fontSize: 14, fontWeight: '900', letterSpacing: 0.6 },
  buttonArrow: { color: '#241300', fontSize: 18, fontWeight: '900' },
  secondaryButton: { marginTop: 13, paddingVertical: 12, paddingHorizontal: 18 },
  secondaryButtonText: { color: '#c3d2ee', fontSize: 13, fontWeight: '700' },
  worldsSection: { marginTop: 30 },
  sectionLabel: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1.8, marginBottom: 13 },
  worldGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  worldCard: {
    width: '48%', minHeight: 58, paddingHorizontal: 12, paddingVertical: 12,
    flexDirection: 'row', alignItems: 'center', gap: 9, overflow: 'hidden',
  },
  worldDot: { width: 8, height: 8, borderRadius: 4 },
  worldName: { color: colors.text, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  footer: { color: '#9aabc9', fontSize: 10, fontWeight: '800', letterSpacing: 1.1, textAlign: 'center' },
});
