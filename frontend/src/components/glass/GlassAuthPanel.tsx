import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import { openAuthModal } from '../auth/authModal';
import BrandMark from '../../brand/BrandMark';
import Icon from '../brand/Icons';

const GOOGLE_G = (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

/**
 * Glass sign-in panel (landing v3). Same flows as before — the shared sign-in
 * modal holds Google, email and the phone one-time code — redesigned as a
 * frosted panel: segmented Login / Sign Up with a sliding glass thumb, one
 * primary action, the required Privacy / Terms agreement, and the
 * earn-credits shortcut.
 */
export function GlassAuthPanel({ className = '', onClose }: { className?: string; onClose?: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [agree, setAgree] = useState(false);
  const [googleOn, setGoogleOn] = useState(false);
  const [phoneOn, setPhoneOn] = useState(false);
  const [nudge, setNudge] = useState(false);

  useEffect(() => {
    let alive = true;
    apiClient.getAuthProviders()
      .then((res) => {
        if (!alive) return;
        setGoogleOn(Boolean(res?.success && res.data?.google?.clientId));
        setPhoneOn(Boolean(res?.success && res.data?.phone));
      })
      .catch(() => { if (alive) setGoogleOn(false); });
    return () => { alive = false; };
  }, []);

  const openModal = () => {
    onClose?.();
    openAuthModal({ mode: tab, redirect: '/dashboard' });
  };
  const go = () => {
    if (!agree) {
      setNudge(true);
      window.setTimeout(() => setNudge(false), 700);
      return;
    }
    openModal();
  };

  return (
    <aside className={`gl-auth glass glass-rim ${className}`} aria-label={t('cine.panel.login')} data-tab={tab}>
      <span className="glass-sheen" aria-hidden="true" />
      {onClose && (
        <button type="button" className="gl-auth-close" onClick={onClose} aria-label={t('cine.panel.close')}>
          <Icon name="close" size={16} />
        </button>
      )}
      <header className="gl-auth-head">
        <BrandMark size={52} className="gl-auth-mark" />
        <div>
          <span className="gl-auth-welcome">{t('cine.panel.welcome')}</span>
          <span className="gl-auth-brand" dir="ltr">SINA AI STUDIO</span>
        </div>
      </header>
      <p className="gl-auth-lead">{t(tab === 'login' ? 'glass.auth.leadLogin' : 'glass.auth.leadSignup')}</p>

      <div className="gl-seg" role="tablist" aria-label={t('glass.auth.mode')}>
        <span className="gl-seg-thumb" aria-hidden="true" />
        {(['login', 'signup'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
            {t(`cine.panel.${k}`)}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="gl-google"
        disabled={!googleOn}
        aria-disabled={!googleOn}
        onClick={googleOn ? go : undefined}
        data-testid={googleOn ? 'landing-google-live' : 'landing-google-soon'}
      >
        {GOOGLE_G}
        <span>{t('cine.panel.google')}</span>
        {!googleOn && <span className="gl-soon">{t('cine.panel.soon')}</span>}
      </button>

      <div className="gl-or"><span>{t('cine.panel.or')}</span></div>

      <label className={`gl-field ${phoneOn ? '' : 'is-off'}`}>
        <span className="gl-field-ic" aria-hidden="true"><Icon name="phone" size={17} /></span>
        {phoneOn ? (
          <input type="tel" placeholder={t('cine.panel.phone')} readOnly onClick={go} data-testid="landing-phone" />
        ) : (
          <input type="tel" placeholder={t('cine.panel.phone')} disabled aria-disabled="true" />
        )}
        {!phoneOn && <span className="gl-soon">{t('cine.panel.soon')}</span>}
      </label>

      <button type="button" className="gl-btn-gold gl-auth-go" onClick={go} aria-disabled={!agree} data-ready={agree ? 'true' : 'false'}>
        <span>{t(tab === 'login' ? 'cine.panel.continue' : 'glass.auth.create')}</span>
        <Icon name="chevron" size={16} className="gl-flip" />
      </button>

      <label className={`gl-check ${nudge ? 'is-nudge' : ''}`}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span className="gl-check-box" aria-hidden="true" />
        <span>
          {t('authPanel.agreePrefix')}{' '}
          <Link to="/terms" target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>{t('authPanel.termsDocLink')}</Link>{t('authPanel.listSep')}{' '}
          <Link to="/user-agreement" target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>{t('authPanel.agreementLink')}</Link>{' '}
          {t('authPanel.and')}{' '}
          <Link to="/privacy" target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>{t('authPanel.privacyLink')}</Link>
          {t('authPanel.agreeSuffix') === '.' ? '.' : ` ${t('authPanel.agreeSuffix')}`}
        </span>
      </label>
      <p className="gl-auth-note">{t(phoneOn ? 'cine.panel.altNotePhone' : googleOn ? 'cine.panel.altNoteGoogle' : 'cine.panel.altNote')}</p>

      <button type="button" className="gl-earn" onClick={() => navigate('/earn-credits')}>
        <span className="gl-earn-ic" aria-hidden="true"><Icon name="play" size={11} /></span>
        <span>{t('cine.panel.earn')}</span>
        <Icon name="chevron" size={14} className="gl-flip" />
      </button>
    </aside>
  );
}

export default GlassAuthPanel;
