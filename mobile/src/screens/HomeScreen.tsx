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
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import OrbitUniverse from '../components/OrbitUniverse';
import { useAuth } from '../context/AuthContext';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import type { RootStackParamList } from '../navigation/types';
import type { WorldId } from '../worlds';
import { colors } from '../theme';

const LOGO = require('../../assets/brand/sina-mark.png');

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export default function HomeScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { authenticated } = useAuth();
  const isPersian = i18n.language?.startsWith('fa');
  const focused = useIsFocused();
  const motionAllowed = useMotionAllowed();
  const { width } = useWindowDimensions();
  const [idea, setIdea] = useState('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const stage = Math.min(Math.max(width - 16, 280), 420);
  const rtlText = isPersian ? styles.rtlText : null;

  const openWorld = (world: WorldId, prompt?: string) => {
    const trimmed = prompt?.trim();
    navigation.navigate('World', trimmed ? { world, prompt: trimmed } : { world });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <View pointerEvents="none" style={styles.nebulaBlue} />
      <View pointerEvents="none" style={styles.nebulaGold} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* top bar: logo, language, account */}
          <View style={styles.topBar}>
            <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="SINA AI STUDIO">
              <Image source={LOGO} style={styles.logo} resizeMode="contain" />
              <View>
                <Text style={styles.brandName}>SINA</Text>
                <Text style={styles.brandSub}>AI STUDIO</Text>
              </View>
            </View>
            <View style={styles.topActions}>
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

          <Text style={[styles.tagline, rtlText]}>{t('home.tagline')}</Text>
          <Text style={[styles.sub, rtlText]}>{t('home.sub')}</Text>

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

          <Text style={[styles.hint, rtlText]}>{t('home.worldsHint')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#05070F' },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: 36 },
  nebulaBlue: {
    position: 'absolute',
    top: 60,
    left: -140,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: '#123A78',
    opacity: 0.22,
  },
  nebulaGold: {
    position: 'absolute',
    top: 180,
    right: -150,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: '#6A4210',
    opacity: 0.16,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    gap: 8,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  logo: { width: 40, height: 40 },
  brandName: { color: colors.text, fontSize: 16, fontWeight: '900', letterSpacing: 2.4 },
  brandSub: { color: colors.gold, fontSize: 8, fontWeight: '800', letterSpacing: 2.2, marginTop: 1 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.45)',
  },
  accountText: { color: colors.gold, fontSize: 12, fontWeight: '800' },
  stage: { alignItems: 'center', marginTop: 4 },
  tagline: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1.2,
    textAlign: 'center',
    marginTop: 2,
  },
  sub: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
    marginHorizontal: 8,
  },
  promptCard: {
    marginTop: 18,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.32)',
    backgroundColor: 'rgba(12, 18, 36, 0.92)',
    shadowColor: '#E7BD72',
    shadowOpacity: 0.18,
    shadowRadius: 18,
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
  actionPrimary: { backgroundColor: colors.gold },
  actionPrimaryText: { color: '#1F1405', fontSize: 14, fontWeight: '900' },
  actionSecondary: { borderWidth: 1, borderColor: 'rgba(86, 217, 245, 0.55)', backgroundColor: 'rgba(22, 134, 184, 0.14)' },
  actionSecondaryText: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  hint: { color: colors.subtle, fontSize: 11, textAlign: 'center', marginTop: 14, letterSpacing: 0.4 },
  rtlText: { writingDirection: 'rtl', letterSpacing: 0 },
});
