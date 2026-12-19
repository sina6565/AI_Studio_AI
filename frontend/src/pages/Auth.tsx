import SiteFooter from '../components/cinematic/SiteFooter';
import React from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AuthPanel from '../components/auth/AuthPanel';
import { safeRedirect } from '../components/auth/validation';
import BrandLogo, { BRAND_MARK_LARGE_SRC } from '../components/brand/BrandLogo';
import LanguageToggle from '../components/LanguageToggle';
import apiClient from '../services/api';
import '../theme/cosmic.css';
import AmbientFx from '../components/cinematic/sections/AmbientFx';
import SectionGate from '../components/cinematic/sections/SectionGate';
import { sectionIdentity, sectionVars } from '../components/cinematic/sections/sections';
import { WORLDS } from '../components/cinematic/worlds';
import '../components/cinematic/sections/sections.css';
import '../components/auth/auth.css';

const AIRLOCK = sectionIdentity('auth');

/**
 * Full-page sign-in / sign-up, staged as the Airlock into the universe: the
 * SINA core and the six worlds on one side, the auth panel inside a HUD
 * scanner frame on the other, sound-wave weather behind, and the iris gate on entry.
 */
const Auth: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = safeRedirect(searchParams.get('redirect'));
  const mode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';

  if (apiClient.getToken()) return <Navigate to={redirect} replace />;

  return (
    <div className="sx-cosmos sx-auth-page al" style={sectionVars(AIRLOCK) as React.CSSProperties}>
      <AmbientFx identity={AIRLOCK} intensity={0.5} />
      <div className="cs-vignette" aria-hidden="true" />
      <SectionGate section="auth">
      <header className="sx-auth-top">
        <BrandLogo to="/" size={44} />
        <LanguageToggle />
      </header>
      <main className="sx-auth-layout">
        <section className="sx-auth-hero" aria-hidden="false">
          <div className="sx-auth-core" aria-hidden="true">
            <span className="sx-orbit sx-orbit-a" />
            <span className="sx-orbit sx-orbit-b" />
            <img src={BRAND_MARK_LARGE_SRC} alt="" width={200} height={220} className="sx-auth-core-mark" />
          </div>
          <p className="al-readout"><span dir="ltr">{AIRLOCK.code} · {AIRLOCK.label}</span><span>{t('cineUi.auth.readout')}</span></p>
          <p className="sx-eyebrow">{t('authPanel.heroEyebrow')}</p>
          <h2 className="sx-auth-hero-title sx-display">
            {t('authPanel.heroLine1')} <span className="sx-gold-text">{t('authPanel.heroLine2')}</span>
          </h2>
          <ul className="sx-auth-worlds al-worlds">
            {WORLDS.map((w, i) => (
              <li key={w.key} className={`sx-world-pill is-${w.key}`} style={{ ['--i' as string]: i } as React.CSSProperties}>
                <img src={w.planetSmall} alt="" aria-hidden="true" width={28} height={28} loading="lazy" decoding="async" />
                {t(`shell.worlds.${w.key}.name`)}
              </li>
            ))}
          </ul>
          <ul className="sx-auth-perks">
            <li>⚡ {t('authPanel.perkFast')}</li>
            <li>🛡️ {t('authPanel.perkFree')}</li>
            <li>☁️ {t('authPanel.perkCloud')}</li>
          </ul>
        </section>
        <div className="al-frame">
          <span className="al-corner al-tl" aria-hidden="true" />
          <span className="al-corner al-tr" aria-hidden="true" />
          <span className="al-corner al-bl" aria-hidden="true" />
          <span className="al-corner al-br" aria-hidden="true" />
          <span className="al-scan" aria-hidden="true" />
          <p className="al-channel" aria-hidden="true"><i />{t('cineUi.auth.channel')}</p>
          <AuthPanel initialMode={mode} onSuccess={() => navigate(redirect, { replace: true })} />
        </div>
      </main>
      <SiteFooter compact />
      </SectionGate>
    </div>
  );
};

export default Auth;
