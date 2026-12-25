import React, { useEffect, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import api, { type AuthProviders } from '../services/api';
import { WEB_URL } from '../config';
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
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState<{ phone: string; devCode?: string } | null>(null);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    let alive = true;
    void api.getAuthProviders().then((p) => { if (alive) setProviders(p); });
    return () => { alive = false; };
  }, []);

  const phoneAvailable = Boolean(providers?.phone);
  const usePhone = phoneAvailable && method === 'phone';
  const isRegister = mode === 'register';
  // Creating an account (email sign-up, or phone, which can create one) needs the agreement.
  const needsAgreement = usePhone || isRegister;
  const agreementOk = !needsAgreement || agreed;

  const canSubmit = usePhone
    ? (codeSent ? code.trim().length >= 4 : phone.trim().length >= 6) && agreementOk && !busy
    : email.trim().length > 0 &&
      password.length > 0 &&
      (!isRegister || username.trim().length > 0) &&
      agreementOk &&
      !busy;

  const submit = async () => {
    if (!canSubmit) return;

    setBusy(true);
    setError('');
    try {
      if (usePhone) {
        if (!codeSent) {
          const sent = await api.phoneStart(phone);
          setCodeSent({ phone: sent.phone, devCode: sent.devCode });
          return;
        }
        await api.phoneVerify(codeSent.phone, code);
      } else if (isRegister) {
        await api.register(email.trim(), username.trim(), password, agreed);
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

  const openLegal = (page: 'privacy' | 'terms' | 'user-agreement') => {
    if (WEB_URL) void Linking.openURL(`${WEB_URL}/${page}`);
  };

  const submitLabel = usePhone
    ? (codeSent ? t('auth.phoneVerify') : t('auth.phoneSend'))
    : (isRegister ? t('auth.register') : t('auth.login'));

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

      {phoneAvailable ? (
        <View style={styles.methods} accessibilityRole="tablist">
          {(['email', 'phone'] as const).map((m) => (
            <TouchableOpacity
              key={m}
              accessibilityRole="tab"
              accessibilityState={{ selected: method === m }}
              testID={`auth-method-${m}`}
              onPress={() => { setMethod(m); setError(''); setCodeSent(null); setCode(''); }}
              style={[styles.method, method === m && styles.methodOn]}
            >
              <Text style={[styles.methodText, method === m && styles.methodTextOn]}>
                {m === 'email' ? t('auth.methodEmail') : t('auth.methodPhone')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {usePhone ? (
        <>
          <TextInput
            testID="auth-phone"
            style={[styles.input, styles.ltrInput]}
            placeholder={t('auth.phone')}
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            editable={!codeSent}
            value={phone}
            onChangeText={setPhone}
          />
          {codeSent ? (
            <>
              <Text style={[styles.hint, isPersian && styles.rtl]}>{t('auth.codeSentTo', { phone: codeSent.phone })}</Text>
              {codeSent.devCode ? (
                <Text style={[styles.hint, styles.testHint, isPersian && styles.rtl]} testID="auth-dev-code">
                  {t('auth.testModeCode', { code: codeSent.devCode })}
                </Text>
              ) : null}
              <TextInput
                testID="auth-code"
                style={[styles.input, styles.ltrInput, styles.codeInput]}
                placeholder={t('auth.code')}
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                textContentType="oneTimeCode"
                maxLength={8}
                value={code}
                onChangeText={setCode}
              />
              <TouchableOpacity accessibilityRole="button" testID="auth-change-number" onPress={() => { setCodeSent(null); setCode(''); setError(''); }}>
                <Text style={[styles.link, isPersian && styles.rtl]}>{t('auth.changeNumber')}</Text>
              </TouchableOpacity>
            </>
          ) : null}
        </>
      ) : (
        <>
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
        </>
      )}

      {needsAgreement ? (
        <View style={[styles.agreeRow, isPersian && styles.rowRtl]}>
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            accessibilityLabel={t('auth.agreeA11y')}
            testID="auth-agree"
            onPress={() => setAgreed((v) => !v)}
            style={[styles.box, agreed && styles.boxOn]}
          >
            {agreed ? <Text style={styles.tick}>✓</Text> : null}
          </TouchableOpacity>
          <Text style={[styles.agreeText, isPersian && styles.rtlText]}>
            {t('auth.agreePrefix')}
            <Text style={styles.legalLink} accessibilityRole="link" onPress={() => openLegal('privacy')} testID="auth-privacy">{t('auth.privacy')}</Text>
            {t('auth.agreeComma')}
            <Text style={styles.legalLink} accessibilityRole="link" onPress={() => openLegal('user-agreement')} testID="auth-agreement">{t('auth.agreement')}</Text>
            {t('auth.agreeAnd')}
            <Text style={styles.legalLink} accessibilityRole="link" onPress={() => openLegal('terms')} testID="auth-terms">{t('auth.terms')}</Text>
            {t('auth.agreeSuffix')}
          </Text>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {busy ? (
        <View style={styles.busy}><CineLoader inline section="auth" label={t('cine.auth.readout')} /></View>
      ) : (
        <CommandButton
          section="auth"
          label={submitLabel}
          onPress={submit}
          disabled={!canSubmit}
        />
      )}
      </View>

      {usePhone ? (
        <Text style={[styles.switchMuted, isPersian && styles.rtl]}>{t('auth.phoneNote')}</Text>
      ) : (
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
      )}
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
  methods: { flexDirection: 'row', marginBottom: spacing.m, borderWidth: 1, borderColor: 'rgba(79,195,255,0.3)' },
  method: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  methodOn: { backgroundColor: 'rgba(79,195,255,0.18)' },
  methodText: { color: colors.muted, fontWeight: '700' },
  methodTextOn: { color: colors.text },
  ltrInput: { textAlign: 'left', writingDirection: 'ltr' },
  codeInput: { letterSpacing: 6, fontSize: 18, textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 12, marginBottom: spacing.s },
  testHint: { color: '#FFD98A' },
  link: { color: colors.accent, fontSize: 13, marginBottom: spacing.m },
  agreeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: spacing.m },
  rowRtl: { flexDirection: 'row-reverse' },
  box: { width: 24, height: 24, borderWidth: 1, borderColor: 'rgba(79,195,255,0.6)', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: 'rgba(79,195,255,0.3)' },
  tick: { color: colors.text, fontWeight: '900' },
  agreeText: { flex: 1, color: colors.muted, fontSize: 12, lineHeight: 18 },
  rtlText: { textAlign: 'right', writingDirection: 'rtl' },
  legalLink: { color: colors.accent, textDecorationLine: 'underline' },
  switchMuted: { color: colors.muted, marginTop: spacing.m, textAlign: 'center', fontSize: 12 },
});
