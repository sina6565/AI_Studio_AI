import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { extractErrorMessage } from '../utils/errors';
import { colors, spacing } from '../theme';
import { useAuth } from '../context/AuthContext';
import LanguageToggle from '../components/LanguageToggle';
import { CineLoader, CommandButton, HudCorners, SectionScreen, SectorCode } from '../components/SectionKit';
import { sectionIdentity } from '../sections';
import { COSMOS_ART } from '../cosmosArt';

const AIRLOCK = sectionIdentity('auth');

type AuthNavigation = { canGoBack: () => boolean; goBack: () => void };
type AuthRoute = { params?: { mode?: 'login' | 'register' } };

export default function AuthScreen({ navigation, route }: { navigation?: AuthNavigation; route?: AuthRoute }) {
  const { t, i18n } = useTranslation();
  const { signIn } = useAuth();
  const isPersian = i18n.language.startsWith('fa');
  const [mode, setMode] = useState<'login' | 'register'>(
    route?.params?.mode === 'register' ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';
  const canSubmit =
    email.trim().length > 0 &&
    password.length > 0 &&
    (!isRegister || username.trim().length > 0) &&
    !busy;

  const submit = async () => {
    if (!canSubmit) return;

    setBusy(true);
    setError('');
    try {
      if (isRegister) {
        await api.register(email.trim(), username.trim(), password);
      } else {
        await api.login(email.trim(), password);
      }
      signIn();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionScreen section="auth">
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.languageRow}>
        {navigation?.canGoBack() ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('world.back')}
            onPress={() => navigation.goBack()}
            style={styles.back}
          >
            <Text style={styles.backText}>{isPersian ? '→' : '←'}  {t('world.back')}</Text>
          </TouchableOpacity>
        ) : <View />}
        <LanguageToggle />
      </View>
      <Image source={COSMOS_ART.brandMark} style={styles.brandMark} resizeMode="contain" accessibilityIgnoresInvertColors />
      <View style={styles.readout}>
        <SectorCode id={AIRLOCK} />
        <Text style={styles.readoutText}>{t('cine.auth.readout')}</Text>
      </View>
      <Text style={styles.title}>{t('app.title')}</Text>
      <Text style={[styles.subtitle, isPersian && styles.rtl]}>{t('app.subtitle')}</Text>

      <View style={styles.frame} testID="auth-frame">
        <HudCorners color={AIRLOCK.light} size={18} inset={0} />
        <View style={styles.channel}>
          <View style={styles.channelDot} />
          <Text style={styles.channelText}>{t('cine.auth.channel')}</Text>
        </View>

      <TextInput
        style={[styles.input, isPersian && styles.rtlInput]}
        placeholder={t('auth.email')}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        value={email}
        onChangeText={setEmail}
      />

      {isRegister && (
        <TextInput
          style={[styles.input, isPersian && styles.rtlInput]}
          placeholder={t('auth.username')}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoComplete="username"
          value={username}
          onChangeText={setUsername}
        />
      )}

      <TextInput
        style={[styles.input, isPersian && styles.rtlInput]}
        placeholder={t('auth.password')}
        placeholderTextColor={colors.muted}
        secureTextEntry
        autoComplete="password"
        value={password}
        onChangeText={setPassword}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {busy ? (
        <View style={styles.busy}><CineLoader inline section="auth" label={t('cine.auth.readout')} /></View>
      ) : (
        <CommandButton
          section="auth"
          label={isRegister ? t('auth.register') : t('auth.login')}
          onPress={submit}
          disabled={!canSubmit}
        />
      )}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => {
          setMode(isRegister ? 'login' : 'register');
          setError('');
        }}
      >
        <Text style={[styles.switch, isPersian && styles.rtl]}>
          {isRegister ? t('auth.haveAccount') : t('auth.needAccount')}
        </Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
    </SectionScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.l,
  },
  languageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.s,
  },
  back: {
    minHeight: 40,
    justifyContent: 'center',
  },
  backText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  brandMark: { alignSelf: 'center', width: 82, height: 90, marginBottom: spacing.s },
  readout: { alignSelf: 'center', alignItems: 'center', gap: 6, marginBottom: spacing.s },
  readoutText: { color: '#B8F0FF', fontSize: 10, fontWeight: '800', letterSpacing: 1.6, textTransform: 'uppercase' },
  frame: { padding: spacing.m, paddingTop: spacing.l, borderWidth: 1, borderColor: 'rgba(79,195,255,0.35)', backgroundColor: 'rgba(6, 9, 26, 0.82)' },
  channel: { position: 'absolute', top: -9, end: 26, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: '#050817' },
  channelDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  channelText: { color: '#BFF5C9', fontSize: 9, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase' },
  busy: { minHeight: 46, justifyContent: 'center', alignItems: 'center' },
  title: {
    color: colors.text,
    fontSize: 27,
    fontWeight: '900',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.muted,
    textAlign: 'center',
    marginBottom: spacing.l,
    marginTop: spacing.s,
  },
  input: {
    backgroundColor: 'rgba(3,5,16,0.62)',
    borderColor: 'rgba(79,195,255,0.3)',
    borderWidth: 1,
    borderRadius: 0,
    color: colors.text,
    marginBottom: spacing.m,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s + 4,
  },
  rtlInput: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.m,
  },
  switch: {
    color: colors.accent,
    marginTop: spacing.m,
    textAlign: 'center',
  },
  rtl: {
    writingDirection: 'rtl',
    textAlign: 'center',
  },
});
