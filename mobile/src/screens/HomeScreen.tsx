import React, { useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import OrbitUniverse from '../components/OrbitUniverse';
import SinaGuideBubble from '../components/SinaGuideBubble';
import { COSMOS_ART, HORIZON_ASPECT, MARK_ASPECT } from '../cosmosArt';
import { useAuth } from '../context/AuthContext';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import type { RootStackParamList } from '../navigation/types';
import type { WorldId } from '../worlds';
import { colors } from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export default function HomeScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { authenticated } = useAuth();
  const isPersian = i18n.language?.startsWith('fa');
  const focused = useIsFocused();
  const motionAllowed = useMotionAllowed();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [idea, setIdea] = useState('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const stage = Math.min(Math.max(width - 8, 280), 440);
  const horizonWidth = Math.max(width * 1.5, 520);
  const rtlText = isPersian ? styles.rtlText : null;

  const openWorld = (world: WorldId, prompt?: string) => {
    const trimmed = prompt?.trim();
    navigation.navigate('World', trimmed ? { world, prompt: trimmed } : { world });
  };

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
              <LanguageToggle />
              <TouchableOpacity
                testID="account-button"
                accessibilityRole="button"
                onPress={() => (authenticated ? navigation.navigate('Main') : navigation.navigate('Auth'))}
                style={styles.accountButton}
              >
                <Text style={styles.accountText}>{authenticated ? t('home.studio') : t('home.signIn')}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.stage}>
            <OrbitUniverse
              size={stage}
              active={focused && motionAllowed}
              onSelectWorld={(id) => openWorld(id)}
              onPressCore={() => inputRef.current?.focus()}
            />
          </View>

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
          <View style={styles.promptCard}>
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
                testID="home-build-game"
                accessibilityRole="button"
                onPress={() => openWorld('game', idea)}
                style={[styles.actionButton, styles.actionPrimary]}
              >
                <Text style={styles.actionPrimaryText}>{t('home.buildGame')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="home-build-web"
                accessibilityRole="button"
                onPress={() => openWorld('web', idea)}
                style={[styles.actionButton, styles.actionSecondary]}
              >
                <Text style={styles.actionSecondaryText}>{t('home.buildWeb')}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {authenticated ? (
            <TouchableOpacity
              testID="home-open-studio"
              accessibilityRole="button"
              onPress={() => navigation.navigate('Main')}
              style={styles.studioLink}
            >
              <Text style={[styles.studioLinkText, rtlText]}>{t('home.openStudio')}</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.welcomeCard} testID="home-welcome">
              <Text style={[styles.welcomeKicker, rtlText]}>{t('home.welcome')}</Text>
              <Text style={styles.welcomeBrand}>SINA AI STUDIO</Text>
              <Text style={[styles.welcomeTagline, rtlText]}>{t('home.welcomeTagline')}</Text>
              <View style={styles.welcomeActions}>
                <TouchableOpacity
                  testID="home-login"
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('Auth', { mode: 'login' })}
                  style={[styles.actionButton, styles.actionPrimary]}
                >
                  <Text style={styles.actionPrimaryText}>{t('home.login')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="home-signup"
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('Auth', { mode: 'register' })}
                  style={[styles.actionButton, styles.actionGhost]}
                >
                  <Text style={styles.actionGhostText}>{t('home.signUp')}</Text>
                </TouchableOpacity>
              </View>
            </View>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.45)',
    backgroundColor: 'rgba(8, 12, 26, 0.88)',
    shadowColor: '#FFB547',
    shadowOpacity: 0.28,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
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
  actionSecondary: { borderWidth: 1, borderColor: 'rgba(86, 217, 245, 0.55)', backgroundColor: 'rgba(22, 134, 184, 0.14)' },
  actionSecondaryText: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  actionGhost: { borderWidth: 1, borderColor: 'rgba(231, 189, 114, 0.5)', backgroundColor: 'rgba(255, 255, 255, 0.04)' },
  actionGhostText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  welcomeCard: {
    marginTop: 16,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(96, 170, 255, 0.45)',
    backgroundColor: 'rgba(8, 14, 32, 0.86)',
    alignItems: 'center',
    shadowColor: '#3D8BFF',
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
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
