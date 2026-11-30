import React, { useEffect, useRef } from 'react';
import {
  Animated, Easing, Modal, Pressable, SafeAreaView, ScrollView, StatusBar,
  StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '../theme';

type WelcomeNavigation = { navigate: (screen: string) => void };
type Props = { navigation: WelcomeNavigation };

const WORLDS = [
  { key: 'games', en: 'GAME WORLD', fa: 'جهان بازی', color: '#ffac48', mark: '01', description: 'Turn a game idea into a browser prototype.', persianDescription: 'ایدهٔ بازی را به یک نمونهٔ مرورگری تبدیل کن.', features: ['2D browser prototype', 'Game concept and scene planning', '3D handoff requires a configured worker'], persianFeatures: ['نمونهٔ دوبعدی مرورگر', 'طراحی مفهوم و صحنه‌های بازی', 'تحویل سه‌بعدی به Worker پیکربندی‌شده نیاز دارد'] },
  { key: 'web', en: 'WEB WORLD', fa: 'جهان وب', color: '#56c9ff', mark: '02', description: 'Create and refine a standalone website draft.', persianDescription: 'پیش‌نویس وب‌سایت مستقل بساز و ویرایش کن.', features: ['Single-page HTML draft', 'Isolated preview and editable source', 'Download standalone HTML'], persianFeatures: ['پیش‌نویس HTML تک‌صفحه‌ای', 'پیش‌نمایش ایزوله و کد قابل ویرایش', 'دریافت فایل مستقل HTML'] },
  { key: 'video', en: 'VIDEO WORLD', fa: 'جهان ویدئو', color: '#ff715f', mark: '03', description: 'Explore the video creation workflow.', persianDescription: 'مسیر ساخت ویدئو را بررسی کن.', features: ['Video prompt submission', 'Asynchronous job status', 'Requires a compatible video provider'], persianFeatures: ['ثبت پرامپت ویدئو', 'پیگیری وضعیت کار', 'به ارائه‌دهندهٔ ویدئوی سازگار نیاز دارد'] },
  { key: 'audio', en: 'AUDIO WORLD', fa: 'جهان صدا', color: '#bd83ff', mark: '04', description: 'Explore sound and music creation workflows.', persianDescription: 'مسیر ساخت صدا و موسیقی را بررسی کن.', features: ['Audio prompt submission', 'Asynchronous job status', 'Requires a compatible audio provider'], persianFeatures: ['ثبت پرامپت صوتی', 'پیگیری وضعیت کار', 'به ارائه‌دهندهٔ صوتی سازگار نیاز دارد'] },
  { key: 'character', en: 'CHARACTER WORLD', fa: 'جهان شخصیت', color: '#ff70bd', mark: '05', description: 'Create visual concepts for original characters.', persianDescription: 'برای شخصیت‌های اصیل طرح بصری بساز.', features: ['Character concept prompt', 'Image generation job', 'Requires a configured image provider'], persianFeatures: ['پرامپت طراحی شخصیت', 'ثبت کار تولید تصویر', 'به ارائه‌دهندهٔ تصویر پیکربندی‌شده نیاز دارد'] },
  { key: 'world3d', en: '3D WORLD', fa: 'جهان سه‌بعدی', color: '#69a9ff', mark: '06', description: 'Explore 3D environment concepts and room workflows.', persianDescription: 'مفهوم محیط سه‌بعدی و مسیر ساخت اتاق را بررسی کن.', features: ['3D room brief and configuration', 'Preview and build request', 'UE5 requires an owner-operated worker'], persianFeatures: ['شرح و تنظیم اتاق سه‌بعدی', 'درخواست پیش‌نمایش و ساخت', 'UE5 به Worker اختصاصی نیاز دارد'] },
] as const;

type World = typeof WORLDS[number];

export default function CinematicWelcomeScreen({ navigation }: Props) {
  const { i18n } = useTranslation();
  const isPersian = i18n.language.startsWith('fa');
  const { width } = useWindowDimensions();
  const compact = width < 380;
  const [selected, setSelected] = React.useState<World | null>(null);
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const orbit = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 30000, easing: Easing.linear, useNativeDriver: true }));
    const breathe = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    orbit.start(); breathe.start();
    return () => { orbit.stop(); breathe.stop(); };
  }, [pulse, spin]);

  const rotation = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const coreScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  const copy = isPersian ? {
    language: 'EN', eyebrow: 'جهان سینمایی آفرینش', title: 'از یک ایده،', highlight: 'یک جهان کامل بساز.', body: 'برای دیدن ابزارها و مسیرهای ساخت، یکی از شش جهان را لمس کن.', worlds: 'شش جهان خلاقیت', enter: 'ورود به جهان', back: 'بازگشت به منظومه', availability: 'پیش‌نمایش بتای خصوصی؛ امکانات به سرویس‌های پیکربندی‌شده وابسته‌اند.',
  } : {
    language: 'FA', eyebrow: 'A CINEMATIC CREATIVE UNIVERSE', title: 'ONE IDEA.', highlight: 'AN ENTIRE UNIVERSE.', body: 'Tap one of the six worlds to discover the creative tools and workflows inside.', worlds: 'THE SIX CREATIVE WORLDS', enter: 'Enter this world', back: 'Back to the universe', availability: 'Private beta preview. Tool availability depends on configured services.',
  };

  const openAuth = () => { setSelected(null); navigation.navigate('Auth'); };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#03050d" />
      <ScrollView contentContainerStyle={[styles.content, compact && styles.contentCompact]} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={styles.brandLockup}><View style={styles.logoMark}><Text style={styles.logoLetter}>S</Text></View><View><Text style={styles.brandName}>SINA AI STUDIO</Text><Text style={styles.brandCaption}>AI CREATIVE UNIVERSE</Text></View></View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={isPersian ? 'Switch language to English' : 'تغییر زبان به فارسی'} style={styles.languageButton} onPress={() => { const next = isPersian ? 'en' : 'fa'; void i18n.changeLanguage(next); }}><Text style={styles.languageText}>{copy.language}</Text></TouchableOpacity>
        </View>

        <View style={styles.hero}>
          <View style={styles.orbitStage} accessibilityLabel={copy.worlds}>
            <Animated.View pointerEvents="none" style={[styles.orbitOuter, { transform: [{ rotate: rotation }] }]}><View style={styles.orbitSatellite} /></Animated.View>
            <View pointerEvents="none" style={styles.orbitInner} />
            <Animated.View pointerEvents="none" style={[styles.coreGlow, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.62] }), transform: [{ scale: coreScale }] }]} />
            <Animated.View pointerEvents="none" style={[styles.core, { transform: [{ scale: coreScale }] }]}><Text style={styles.coreLetter}>S</Text></Animated.View>
            {WORLDS.map((world, index) => <TouchableOpacity key={world.key} accessibilityRole="button" accessibilityLabel={`${isPersian ? 'ورود به ' : 'Enter '}${isPersian ? world.fa : world.en}`} accessibilityHint={isPersian ? 'نمایش امکانات این جهان' : 'Opens this world’s capabilities'} onPress={() => setSelected(world)} style={[styles.planet, styles[`planet${index + 1}`], { borderColor: world.color, shadowColor: world.color }]}><View style={[styles.planetSurface, { backgroundColor: world.color }]}><Text style={styles.planetNumber}>{world.mark}</Text></View><Text style={styles.planetLabel} numberOfLines={1}>{isPersian ? world.fa : world.en}</Text></TouchableOpacity>)}
          </View>
          <View style={styles.accessPill}><View style={styles.accessDot} /><Text style={styles.accessText}>{copy.eyebrow}</Text></View>
          <Text style={[styles.headline, isPersian && styles.persianText]}>{copy.title}</Text>
          <Text style={[styles.highlight, isPersian && styles.persianText]}>{copy.highlight}</Text>
          <Text style={[styles.description, isPersian && styles.persianText]}>{copy.body}</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={openAuth}><Text style={styles.primaryButtonText}>{isPersian ? 'ورود به استودیو' : 'ENTER THE STUDIO'}</Text><Text style={styles.buttonArrow}>{isPersian ? '←' : '→'}</Text></TouchableOpacity>
        </View>

        <View style={styles.worldsSection}><Text style={[styles.sectionLabel, isPersian && styles.persianText]}>{copy.worlds}</Text><View style={styles.worldGrid}>{WORLDS.map((world) => <TouchableOpacity key={world.key} accessibilityRole="button" accessibilityLabel={`${isPersian ? 'انتخاب ' : 'Select '}${isPersian ? world.fa : world.en}`} onPress={() => setSelected(world)} style={styles.worldCard}><View style={[styles.worldAccent, { backgroundColor: world.color }]} /><View style={styles.worldTextWrap}><Text style={styles.worldIndex}>{world.mark}</Text><Text style={[styles.worldName, isPersian && styles.persianText]}>{isPersian ? world.fa : world.en}</Text></View><View style={[styles.worldHalo, { backgroundColor: world.color }]} /></TouchableOpacity>)}</View></View>
        <Text style={styles.footer}>{copy.availability}</Text>
      </ScrollView>

      <Modal visible={Boolean(selected)} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalBackdrop}><Pressable accessibilityRole="button" accessibilityLabel={copy.back} style={StyleSheet.absoluteFill} onPress={() => setSelected(null)} /><View accessibilityViewIsModal style={styles.modalCard}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={copy.back} onPress={() => setSelected(null)} style={styles.backButton}><Text style={styles.backText}>‹  {copy.back}</Text></TouchableOpacity>
          {selected ? <>
            <View style={styles.modalTitleRow}><View style={[styles.modalOrb, { backgroundColor: selected.color }]}><Text style={styles.modalOrbText}>{selected.mark}</Text></View><View style={styles.modalTitleCopy}><Text style={[styles.modalEyebrow, isPersian && styles.persianText]}>{isPersian ? 'امکانات داخل این جهان' : 'INSIDE THIS WORLD'}</Text><Text accessibilityRole="header" style={[styles.modalTitle, isPersian && styles.persianText]}>{isPersian ? selected.fa : selected.en}</Text><Text style={[styles.modalDescription, isPersian && styles.persianText]}>{isPersian ? selected.persianDescription : selected.description}</Text></View></View>
            <Text style={[styles.capabilityHeading, isPersian && styles.persianText]}>{isPersian ? 'امکانات' : 'CAPABILITIES'}</Text>
            {(isPersian ? selected.persianFeatures : selected.features).map((feature) => <View key={feature} style={styles.featureRow}><Text style={[styles.featureMark, { color: selected.color }]}>✦</Text><Text style={[styles.featureText, isPersian && styles.persianText]}>{feature}</Text></View>)}
            <Text style={[styles.betaNote, isPersian && styles.persianText]}>{copy.availability}</Text>
            <TouchableOpacity accessibilityRole="button" style={[styles.primaryButton, styles.modalAction]} onPress={openAuth}><Text style={styles.primaryButtonText}>{copy.enter}</Text><Text style={styles.buttonArrow}>{isPersian ? '←' : '→'}</Text></TouchableOpacity>
          </> : null}
        </View></View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#03050d' },
  content: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 36 },
  contentCompact: { paddingHorizontal: 16 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: '#b98d45', backgroundColor: '#111a2c', alignItems: 'center', justifyContent: 'center' },
  logoLetter: { color: '#f7d28a', fontSize: 27, fontWeight: '900' },
  brandName: { color: '#f5f7ff', fontSize: 13, fontWeight: '900', letterSpacing: 1.1 },
  brandCaption: { color: '#65d9ee', fontSize: 8, fontWeight: '700', letterSpacing: 1.7, marginTop: 3 },
  languageButton: { minWidth: 48, minHeight: 42, paddingHorizontal: 13, justifyContent: 'center', alignItems: 'center', borderRadius: 18, borderWidth: 1, borderColor: '#33435f' },
  languageText: { color: '#f5f7ff', fontSize: 12, fontWeight: '800' },
  hero: { alignItems: 'center', paddingTop: 10 },
  orbitStage: { height: 270, width: '100%', alignItems: 'center', justifyContent: 'center', marginBottom: 2, overflow: 'hidden' },
  orbitOuter: { position: 'absolute', width: 224, height: 224, borderRadius: 112, borderWidth: 1, borderColor: 'rgba(255,190,75,0.38)' },
  orbitInner: { position: 'absolute', width: 174, height: 174, borderRadius: 87, borderWidth: 1, borderColor: 'rgba(128,115,255,0.42)', transform: [{ rotate: '-28deg' }] },
  orbitSatellite: { position: 'absolute', top: 20, right: 24, width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffcf70', borderWidth: 2, borderColor: '#07101e' },
  coreGlow: { position: 'absolute', width: 132, height: 132, borderRadius: 66, backgroundColor: '#a66b27' },
  core: { width: 90, height: 90, borderRadius: 28, borderWidth: 1.5, borderColor: '#e7bd75', backgroundColor: '#111a2c', alignItems: 'center', justifyContent: 'center', shadowColor: '#ffbe4b', shadowOpacity: 0.55, shadowRadius: 24, elevation: 12 },
  coreLetter: { color: '#f5d28d', fontSize: 58, fontWeight: '900' },
  planet: { position: 'absolute', width: 62, height: 62, borderRadius: 31, borderWidth: 1, backgroundColor: '#0b1325', alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.7, shadowRadius: 12, elevation: 5 },
  planet1: { top: 25, left: '12%' }, planet2: { top: 5, left: '42%' }, planet3: { top: 35, right: '10%' },
  planet4: { bottom: 23, left: '8%' }, planet5: { bottom: 4, left: '42%' }, planet6: { bottom: 27, right: '8%' },
  planetSurface: { width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center', opacity: 0.9 },
  planetNumber: { color: '#07101e', fontSize: 10, fontWeight: '900' },
  planetLabel: { color: '#fff', fontSize: 7, fontWeight: '900', marginTop: 3, maxWidth: 59 },
  accessPill: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginBottom: 15, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 30, borderWidth: 1, borderColor: '#354562', backgroundColor: '#0a1225' },
  accessDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#63f5d0' },
  accessText: { color: '#9be8f4', fontSize: 9, fontWeight: '900', letterSpacing: 1.3 },
  headline: { color: '#f5f7ff', fontSize: 32, fontWeight: '900', letterSpacing: -0.5, textAlign: 'center' },
  highlight: { color: '#ffc653', fontSize: 27, fontWeight: '900', textAlign: 'center', marginTop: 2 },
  description: { color: '#aab8d5', fontSize: 14, lineHeight: 23, textAlign: 'center', marginTop: 14, maxWidth: 360 },
  persianText: { writingDirection: 'rtl', textAlign: 'right', letterSpacing: 0 },
  primaryButton: { width: '100%', minHeight: 54, marginTop: 22, paddingVertical: 14, paddingHorizontal: 18, borderRadius: 15, backgroundColor: '#d88724', borderWidth: 1, borderColor: '#ffd678', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  primaryButtonText: { color: '#160e03', fontSize: 14, fontWeight: '900', letterSpacing: 0.5 },
  buttonArrow: { color: '#160e03', fontSize: 18, fontWeight: '900' },
  worldsSection: { marginTop: 28 },
  sectionLabel: { color: '#aab8d5', fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginBottom: 13 },
  worldGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  worldCard: { width: '48%', minHeight: 60, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 13, borderWidth: 1, borderColor: '#293851', backgroundColor: '#0a1225', flexDirection: 'row', alignItems: 'center', gap: 9, overflow: 'hidden' },
  worldAccent: { width: 3, height: 32, borderRadius: 3 }, worldTextWrap: { flex: 1, gap: 3 },
  worldIndex: { color: '#647594', fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  worldName: { color: '#f5f7ff', fontSize: 10, fontWeight: '800', flexShrink: 1 },
  worldHalo: { position: 'absolute', right: -20, width: 46, height: 46, borderRadius: 23, opacity: 0.08 },
  footer: { color: '#8090ae', fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 22 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', padding: 10, backgroundColor: 'rgba(0,2,9,0.82)' },
  modalCard: { maxHeight: '90%', padding: 20, borderWidth: 1, borderColor: '#435575', borderRadius: 24, backgroundColor: '#081126' },
  backButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  backText: { color: '#d8e3f7', fontSize: 13, fontWeight: '800' },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 10, marginBottom: 22 },
  modalOrb: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  modalOrbText: { color: '#07101e', fontSize: 15, fontWeight: '900' },
  modalTitleCopy: { flex: 1 },
  modalEyebrow: { color: '#77dff1', fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  modalTitle: { color: '#fff', fontSize: 20, fontWeight: '900', marginTop: 4 },
  modalDescription: { color: '#aab8d5', fontSize: 12, lineHeight: 18, marginTop: 4 },
  capabilityHeading: { color: '#ffc653', fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginBottom: 12 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 11 },
  featureMark: { fontSize: 15, fontWeight: '900' },
  featureText: { flex: 1, color: '#e1e8f7', fontSize: 12, lineHeight: 18 },
  betaNote: { color: '#9eacc7', fontSize: 10, lineHeight: 16, marginTop: 8 },
  modalAction: { marginTop: 18 },
});
