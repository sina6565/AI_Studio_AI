import React, { useEffect, useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import type { AuthProviders, User } from '../../types';
import GoogleButton from './GoogleButton';
import { COUNTRIES, Country, countryName, defaultCountry, flagEmoji } from './countries';
import {
  FieldError, normalizeDigits, passwordStrength, validateEmail, validatePassword, validatePhone, validateUsername,
} from './validation';
import type { AuthMode } from './authModal';

type Method = 'email' | 'phone';

export interface AuthPanelProps {
  initialMode?: AuthMode;
  onSuccess: (user: User | undefined, created: boolean) => void;
  /** Rendered inside the modal: a close control is shown by the modal itself. */
  compact?: boolean;
}

interface Errors { username?: FieldError; email?: FieldError; password?: FieldError; phone?: FieldError; terms?: FieldError }

/** Map a failed request to a friendly, translated message key. */
export function serverErrorKey(error: unknown, mode: AuthMode): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (!status) return 'authPanel.errors.network';
  if (status === 401) return 'authPanel.errors.invalidCredentials';
  if (status === 409) return 'authPanel.errors.exists';
  if (status === 429) return 'authPanel.errors.rateLimited';
  if (status === 400) return mode === 'signup' ? 'authPanel.errors.invalidSignup' : 'authPanel.errors.invalidCredentials';
  if (status === 503) return 'authPanel.errors.unavailable';
  return mode === 'signup' ? 'authPanel.errors.signupFailed' : 'authPanel.errors.loginFailed';
}

const Icon = {
  user: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>,
  plus: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  mail: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>,
  lock: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>,
  phone: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" /></svg>,
  eye: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>,
  chevron: <svg className="sx-icon sx-flip" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>,
  play: <svg className="sx-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="4" fill="#f5b83d" /><path d="m10 8.5 6 3.5-6 3.5z" fill="#1d1204" /></svg>,
};

const AuthPanel: React.FC<AuthPanelProps> = ({ initialMode = 'login', onSuccess, compact = false }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const uid = useId().replace(/:/g, '');
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [method, setMethod] = useState<Method>('email');
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [country, setCountry] = useState<Country>(() => defaultCountry(i18n.language));
  const [phone, setPhone] = useState('');
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => { setMode(initialMode); }, [initialMode]);

  useEffect(() => {
    let alive = true;
    apiClient.getAuthProviders()
      .then((res) => { if (alive && res.success && res.data) setProviders(res.data); })
      .catch(() => { if (alive) setProviders({ email: true, google: null, phone: null }); });
    return () => { alive = false; };
  }, []);

  const phoneLive = Boolean(providers?.phone);
  const signup = mode === 'signup';
  const strength = useMemo(() => passwordStrength(password), [password]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrors({});
    setServerError('');
  };

  const finish = (token: string, user: User | undefined, created: boolean) => {
    apiClient.setToken(token);
    onSuccess(user, created);
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (method === 'phone') {
      const phoneError = validatePhone(country.dial, phone);
      if (phoneError) next.phone = phoneError;
    } else {
      const emailError = validateEmail(email);
      if (emailError) next.email = emailError;
      const passwordError = validatePassword(password, signup);
      if (passwordError) next.password = passwordError;
      if (signup) {
        const usernameError = validateUsername(username);
        if (usernameError) next.username = usernameError;
      }
    }
    if (signup && !terms) next.terms = 'terms';
    return next;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setServerError('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    if (method === 'phone' && !phoneLive) { setServerError(t('authPanel.phoneSoon')); return; }
    setLoading(true);
    try {
      if (signup) {
        const res = await apiClient.register(email.trim(), username.trim(), password);
        if (res.success && res.data) finish(res.data.token, res.data.user, true);
        else setServerError(t('authPanel.errors.signupFailed'));
      } else {
        const res = await apiClient.login(email.trim(), password);
        if (res.success && res.data) finish(res.data.token, res.data.user, false);
        else setServerError(t('authPanel.errors.loginFailed'));
      }
    } catch (error) {
      setServerError(t(serverErrorKey(error, mode)));
    } finally {
      setLoading(false);
    }
  };

  const onGoogle = async (credential: string) => {
    setServerError('');
    if (signup && !terms) { setErrors((prev) => ({ ...prev, terms: 'terms' })); return; }
    setLoading(true);
    try {
      const res = await apiClient.googleLogin(credential);
      if (res.success && res.data) finish(res.data.token, res.data.user, Boolean(res.data.created));
      else setServerError(t('authPanel.errors.googleFailed'));
    } catch (error) {
      setServerError(t(serverErrorKey(error, mode)));
    } finally {
      setLoading(false);
    }
  };

  const errorText = (key?: FieldError) => (key ? <span className="sx-error-text" role="alert">{t(`authPanel.fieldErrors.${key}`)}</span> : null);

  return (
    <section className={`sx-auth sx-glass sx-neon ${compact ? 'is-compact' : ''}`} aria-labelledby={`${uid}-title`} data-testid="auth-panel">
      <header className="sx-auth-head">
        <p className="sx-auth-welcome">{t('authPanel.welcome')}</p>
        <h1 id={`${uid}-title`} className="sx-auth-title sx-display sx-gold-text">{t('app.title')}</h1>
        <p className="sx-auth-tagline">{t('authPanel.tagline')}</p>
      </header>

      <div className="sx-tabs" role="tablist" aria-label={t('authPanel.modeLabel')}>
        <button type="button" role="tab" className="sx-tab" aria-selected={!signup} onClick={() => switchMode('login')} data-testid="tab-login">
          {Icon.user}<span>{t('authPanel.login')}</span>
        </button>
        <button type="button" role="tab" className="sx-tab" aria-selected={signup} onClick={() => switchMode('signup')} data-testid="tab-signup">
          {Icon.plus}<span>{t('authPanel.signup')}</span>
        </button>
      </div>

      <GoogleButton clientId={providers?.google?.clientId ?? null} disabled={loading} onCredential={(c) => void onGoogle(c)} />

      <div className="sx-divider">{t('authPanel.or')}</div>

      <form className="sx-auth-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="sx-method" role="radiogroup" aria-label={t('authPanel.methodLabel')}>
          <button type="button" role="radio" aria-checked={method === 'email'} className={`sx-chip ${method === 'email' ? 'is-on' : ''}`} onClick={() => { setMethod('email'); setErrors({}); }}>
            {Icon.mail}<span>{t('authPanel.methodEmail')}</span>
          </button>
          <button type="button" role="radio" aria-checked={method === 'phone'} className={`sx-chip ${method === 'phone' ? 'is-on' : ''}`} onClick={() => { setMethod('phone'); setErrors({}); }} data-testid="method-phone">
            {Icon.phone}<span>{t('authPanel.methodPhone')}</span>
            {!phoneLive && <span className="sx-badge">{t('authPanel.soon')}</span>}
          </button>
        </div>

        {method === 'email' ? (
          <>
            {signup && (
              <label className="sx-field">
                <span className="sx-label">{t('authPanel.username')}</span>
                <span className={`sx-input-wrap ${errors.username ? 'is-invalid' : ''}`}>
                  <span className="sx-input-icon">{Icon.user}</span>
                  <input className="sx-input" name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)}
                    placeholder={t('authPanel.usernamePlaceholder')} aria-invalid={Boolean(errors.username)} disabled={loading} dir="ltr" maxLength={50} />
                </span>
                {errorText(errors.username)}
              </label>
            )}
            <label className="sx-field">
              <span className="sx-label">{t('authPanel.email')}</span>
              <span className={`sx-input-wrap ${errors.email ? 'is-invalid' : ''}`}>
                <span className="sx-input-icon">{Icon.mail}</span>
                <input className="sx-input" type="email" name="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('authPanel.emailPlaceholder')} aria-invalid={Boolean(errors.email)} disabled={loading} dir="ltr" data-testid="auth-email" />
              </span>
              {errorText(errors.email)}
            </label>
            <label className="sx-field">
              <span className="sx-label">{t('authPanel.password')}</span>
              <span className={`sx-input-wrap ${errors.password ? 'is-invalid' : ''}`}>
                <span className="sx-input-icon">{Icon.lock}</span>
                <input className="sx-input" type={showPassword ? 'text' : 'password'} name="password" autoComplete={signup ? 'new-password' : 'current-password'}
                  value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('authPanel.passwordPlaceholder')}
                  aria-invalid={Boolean(errors.password)} disabled={loading} dir="ltr" data-testid="auth-password" />
                <button type="button" className="sx-icon-btn" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} aria-label={t(showPassword ? 'authPanel.hidePassword' : 'authPanel.showPassword')}>
                  {Icon.eye}
                </button>
              </span>
              {signup && password && (
                <span className="sx-strength" data-level={strength} aria-live="polite">
                  <span className="sx-strength-bar"><span style={{ inlineSize: `${(strength / 4) * 100}%` }} /></span>
                  <span>{t(`authPanel.strength.${strength}`)}</span>
                </span>
              )}
              {errorText(errors.password)}
            </label>
          </>
        ) : (
          <label className="sx-field">
            <span className="sx-label">{t('authPanel.phone')}</span>
            <span className={`sx-input-wrap sx-phone ${errors.phone ? 'is-invalid' : ''}`} dir="ltr">
              <span className="sx-input-icon">{Icon.phone}</span>
              <input className="sx-input" type="tel" name="phone" autoComplete="tel-national" inputMode="tel" value={phone}
                onChange={(e) => setPhone(normalizeDigits(e.target.value))} placeholder={t('authPanel.phonePlaceholder')}
                aria-invalid={Boolean(errors.phone)} disabled={loading} data-testid="auth-phone" />
              <select className="sx-select" aria-label={t('authPanel.country')} value={`${country.iso}${country.dial}`}
                onChange={(e) => setCountry(COUNTRIES.find((c) => `${c.iso}${c.dial}` === e.target.value) || country)} disabled={loading}>
                {COUNTRIES.map((c) => (
                  <option key={`${c.iso}${c.dial}`} value={`${c.iso}${c.dial}`}>{`${flagEmoji(c.iso)} ${c.dial} · ${countryName(c.iso, i18n.language)}`}</option>
                ))}
              </select>
            </span>
            {errorText(errors.phone)}
            {!phoneLive && <span className="sx-alert is-info">{t('authPanel.phoneSoon')}</span>}
          </label>
        )}

        {signup && (
          <label className="sx-check">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} aria-invalid={Boolean(errors.terms)} data-testid="auth-terms" />
            <span>
              {t('authPanel.termsPrefix')} <Link className="sx-link" to="/terms" target="_blank">{t('authPanel.termsLink')}</Link>
            </span>
          </label>
        )}
        {errorText(errors.terms)}

        {serverError && <div className="sx-alert" role="alert" data-testid="auth-error">{serverError}</div>}

        <button type="submit" className="sx-btn sx-btn-gold sx-btn-block" disabled={loading || (method === 'phone' && !phoneLive)} data-testid="auth-submit">
          {loading ? <span className="sx-spinner" aria-hidden="true" /> : null}
          <span>{loading ? t('authPanel.working') : signup ? t('authPanel.createAccount') : t('authPanel.continue')}</span>
          {!loading && Icon.chevron}
        </button>
      </form>

      <p className="sx-auth-switch">
        {signup ? t('authPanel.haveAccount') : t('authPanel.noAccount')}{' '}
        <button type="button" className="sx-text-btn" onClick={() => switchMode(signup ? 'login' : 'signup')}>
          {signup ? t('authPanel.login') : t('authPanel.signup')}
        </button>
      </p>

      <div className="sx-divider">{t('authPanel.or')}</div>

      <button type="button" className="sx-btn sx-btn-ghost sx-btn-block sx-earn" onClick={() => navigate('/earn-credits')}>
        {Icon.play}<span className="sx-gold-text">{t('authPanel.earn')}</span>{Icon.chevron}
      </button>
    </section>
  );
};

export default AuthPanel;
