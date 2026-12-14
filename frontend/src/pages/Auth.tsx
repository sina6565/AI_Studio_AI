import React from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AuthPanel from '../components/auth/AuthPanel';
import { safeRedirect } from '../components/auth/validation';
import BrandLogo, { BRAND_MARK_LARGE_SRC } from '../components/brand/BrandLogo';
import LanguageToggle from '../components/LanguageToggle';
import apiClient from '../services/api';
import '../theme/cosmic.css';
import '../components/auth/auth.css';

const WORLD_KEYS = ['game', 'web', 'video', 'audio', 'character', 'threeD'] as const;

/** Full-page sign-in / sign-up: brand hero on one side, the glass auth panel on the other. */
const Auth: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = safeRedirect(searchParams.get('redirect'));
  const mode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';

  if (apiClient.getToken()) return <Navigate to={redirect} replace />;

  return (
    <div className="sx-cosmos sx-auth-page">
      <header className="sx-auth-top">
        <BrandLogo to="/" size={44} />
        <LanguageToggle />
      </header>
      <main className="sx-auth-layout">
        <section className="sx-auth-hero" aria-hidden="false">
          <div className="sx-auth-core" aria-hidden="true">
            <span className="sx-orbit sx-orbit-a" />
            <span className="sx-orbit sx-orbit-b" />
            <img src={BRAND_MARK_LARGE_SRC} alt="" width={220} height={220} className="sx-auth-core-mark" />
          </div>
          <p className="sx-eyebrow">{t('authPanel.heroEyebrow')}</p>
          <h2 className="sx-auth-hero-title sx-display">
            {t('authPanel.heroLine1')} <span className="sx-gold-text">{t('authPanel.heroLine2')}</span>
          </h2>
          <ul className="sx-auth-worlds">
            {WORLD_KEYS.map((key) => (
              <li key={key} className={`sx-world-pill is-${key}`}>{t(`shell.worlds.${key}.name`)}</li>
            ))}
          </ul>
          <ul className="sx-auth-perks">
            <li>⚡ {t('authPanel.perkFast')}</li>
            <li>🛡️ {t('authPanel.perkFree')}</li>
            <li>☁️ {t('authPanel.perkCloud')}</li>
          </ul>
        </section>
        <AuthPanel initialMode={mode} onSuccess={() => navigate(redirect, { replace: true })} />
      </main>
    </div>
  );
};

export default Auth;
