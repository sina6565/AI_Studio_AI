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
import { PRO_ART, PRO_SECTIONS } from '../pro/sections';
import '../motion/motion.css';
import '../pro/pro.css';
import '../components/cinematic/sections/sections.css';
import '../components/auth/auth.css';

const AIRLOCK = sectionIdentity('auth');

/**
 * Full-page sign-in / sign-up (pro restyle, 2026-12-25): the conductor key art dimmed behind
 * gold light sweeps, the official S and the seven sections on one side, the unchanged AuthPanel
 * (email, phone OTP, Google when the server offers it) in a glass card with a gold edge on the
 * other. Auth logic is untouched; Persian mirrors the layout.
 */
const Auth: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = safeRedirect(searchParams.get('redirect'));
  const mode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';

  if (apiClient.getToken()) return <Navigate to={redirect} replace />;

  return (
    <div className="sx-cosmos sx-auth-page pro-auth m-route" style={sectionVars(AIRLOCK) as React.CSSProperties} data-testid="auth-page">
      <div className="pro-auth-bg" aria-hidden="true">
        <img src={PRO_ART.conductor} alt="" decoding="async" />
        <span className="pro-auth-sweep" />
        <span className="pro-auth-sweep is-b" />
      </div>
      <AmbientFx identity={AIRLOCK} intensity={0.35} />
      <div className="cs-vignette" aria-hidden="true" />
      <SectionGate section="auth">
      <header className="sx-auth-top">
        <BrandLogo to="/" size={44} />
        <LanguageToggle />
      </header>
      <main className="sx-auth-layout pro-auth-layout">
        <section className="pro-auth-hero m-stagger is-auto">
          <div className="pro-auth-mark" style={{ '--i': 0 } as React.CSSProperties} aria-hidden="true">
            <span className="sx-orbit sx-orbit-a" />
            <img src={BRAND_MARK_LARGE_SRC} alt="" width={200} height={220} />
          </div>
          <p className="pro-eyebrow" style={{ '--i': 1 } as React.CSSProperties}>{t('pro.auth.eyebrow')}</p>
          <h1 className="pro-auth-title" style={{ '--i': 2 } as React.CSSProperties}>
            {t('pro.auth.title1')} <span className="sx-gold-text">{t('pro.auth.title2')}</span>
          </h1>
          <p className="pro-auth-lead" style={{ '--i': 3 } as React.CSSProperties}>{t('pro.auth.lead')}</p>
          <ul className="pro-auth-sections" style={{ '--i': 4 } as React.CSSProperties}>
            {PRO_SECTIONS.map((sec) => (
              <li key={sec.id} style={{ '--sc': sec.color } as React.CSSProperties}>
                <img src={sec.art} alt="" aria-hidden="true" width={30} height={30} loading="lazy" decoding="async" />
                {t(`pro.sections.${sec.id}.name`)}
              </li>
            ))}
          </ul>
        </section>
        <div className="pro-auth-card">
          <span className="pro-auth-card-glow" aria-hidden="true" />
          <AuthPanel initialMode={mode} onSuccess={() => navigate(redirect, { replace: true })} />
        </div>
      </main>
      <SiteFooter compact />
      </SectionGate>
    </div>
  );
};

export default Auth;
