import SiteFooter from '../cinematic/SiteFooter';
import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import { CAMPAIGN_MODE } from '../../launch/campaign';
import { openGuestGate } from '../../explore/guest';
import BrandLogo from '../brand/BrandLogo';
import LanguageToggle from '../LanguageToggle';
import { SoundToggle } from '../cinematic/fx/SoundControls';
import { openAuthModal } from '../auth/authModal';
import CreditsPill from './CreditsPill';
import SectionGate from '../cinematic/sections/SectionGate';
import { sectionForPath, sectionIdentity, sectionVars } from '../cinematic/sections/sections';
import '../../theme/cosmic.css';
import './shell.css';

/**
 * App chrome after login (and on public app pages): glass top bar with the
 * brand, primary navigation, gold credits badge, EN | فارسی and the account
 * menu; on phones a bottom tab bar takes over the navigation.
 */

const I = {
  home: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></svg>,
  web: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></svg>,
  game: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="5" /><path d="M7 11v3M5.5 12.5h3" /><circle cx="16" cy="11.5" r="1" fill="currentColor" /><circle cx="18" cy="13.5" r="1" fill="currentColor" /></svg>,
  studio: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m12 3 2.2 5.4L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.6z" /></svg>,
  projects: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 7h7l2 2h9v10H3z" /></svg>,
  jobs: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="4" cy="6" r="1.2" fill="currentColor" /><circle cx="4" cy="12" r="1.2" fill="currentColor" /><circle cx="4" cy="18" r="1.2" fill="currentColor" /></svg>,
  user: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>,
};

const NAV = [
  { to: '/dashboard', key: 'home', icon: I.home },
  { to: '/website-builder', key: 'web', icon: I.web },
  { to: '/studio?type=game', key: 'game', icon: I.game },
  { to: '/studio', key: 'studio', icon: I.studio },
  { to: '/projects', key: 'projects', icon: I.projects },
  { to: '/jobs', key: 'jobs', icon: I.jobs },
] as const;

const MOBILE_NAV = ['home', 'web', 'game', 'jobs'] as const;

function isCurrent(pathname: string, search: string, to: string): boolean {
  const [path, query] = to.split('?');
  if (query) return pathname === path && search.includes(query);
  if (path === '/studio') return pathname === '/studio' && !search.includes('type=game');
  return pathname === path || pathname.startsWith(path + '/');
}

const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const loggedIn = Boolean(apiClient.getToken());
  const [menuOpen, setMenuOpen] = useState(false);
  const [initial, setInitial] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loggedIn) return;
    let alive = true;
    apiClient.getMe().then((res) => {
      if (alive && res.success && res.data) setInitial((res.data.username || res.data.email || '?').charAt(0).toUpperCase());
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [loggedIn]);

  useEffect(() => { setMenuOpen(false); }, [location.pathname, location.search]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (event: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  const logout = async () => {
    try { await apiClient.logout(); } catch { /* token is cleared either way */ }
    apiClient.clearToken();
    navigate('/login');
  };

  const section = sectionForPath(location.pathname, location.search);

  return (
    <div className="sx-cosmos sx-app" data-section={section} style={sectionVars(sectionIdentity(section)) as React.CSSProperties}>
      <header className="sx-topbar">
        <div className="sx-topbar-inner sx-glass">
          <BrandLogo to={loggedIn && !CAMPAIGN_MODE ? '/dashboard' : '/'} size={38} />
          {/* Everyone can browse every world (explore mode for guests / during the campaign). */}
          {(
            <nav className="sx-nav" aria-label={t('shell.navLabel')}>
              {NAV.map((item) => (
                <NavLink key={item.key} to={item.to} className={() => `sx-nav-link ${isCurrent(location.pathname, location.search, item.to) ? 'is-active' : ''}`}>
                  {item.icon}<span>{t(`shell.nav.${item.key}`)}</span>
                </NavLink>
              ))}
            </nav>
          )}
          <div className="sx-topbar-end">
            {loggedIn && !CAMPAIGN_MODE && <CreditsPill />}
            <SoundToggle className="sx-sound" />
            <LanguageToggle compact />
            {loggedIn ? (
              <div className="sx-account" ref={menuRef}>
                <button type="button" className="sx-avatar" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={t('shell.account')} onClick={() => setMenuOpen((v) => !v)} data-testid="account-button">
                  {initial || I.user}
                </button>
                {menuOpen && (
                  <div className="sx-menu sx-glass" role="menu">
                    <button type="button" role="menuitem" onClick={() => navigate('/earn-credits')}>{t('shell.menu.earn')}</button>
                    <button type="button" role="menuitem" onClick={() => navigate('/plus')}>{t('shell.menu.plus')}</button>
                    <button type="button" role="menuitem" onClick={() => navigate('/')}>{t('shell.menu.universe')}</button>
                    <hr />
                    <button type="button" role="menuitem" onClick={() => void logout()} data-testid="logout">{t('nav.logout')}</button>
                  </div>
                )}
              </div>
            ) : CAMPAIGN_MODE ? (
              <button type="button" className="sx-btn sx-btn-sm sx-btn-gold" onClick={() => openGuestGate()} data-testid="shell-early-access">{t('explore.soonRibbon.cta')}</button>
            ) : (
              <>
                <button type="button" className="sx-btn sx-btn-sm sx-btn-ghost" onClick={() => openAuthModal({ mode: 'login' })} data-testid="shell-login">{t('authPanel.login')}</button>
                <button type="button" className="sx-btn sx-btn-sm sx-btn-gold sx-hide-sm" onClick={() => openAuthModal({ mode: 'signup' })}>{t('authPanel.signup')}</button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="sx-app-body"><SectionGate section={section}>{children}</SectionGate></div>
      <SiteFooter compact />

      {(
        <nav className="sx-tabbar sx-glass" aria-label={t('shell.navLabel')}>
          {MOBILE_NAV.map((key) => {
            const item = NAV.find((n) => n.key === key)!;
            const active = isCurrent(location.pathname, location.search, item.to);
            return (
              <NavLink key={key} to={item.to} className={() => `sx-tab-link ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                {item.icon}<span>{t(`shell.nav.${key}`)}</span>
              </NavLink>
            );
          })}
          <button type="button" className="sx-tab-link" onClick={() => (loggedIn ? setMenuOpen((v) => !v) : openAuthModal({ mode: 'signup' }))} aria-label={t('shell.account')}>
            {I.user}<span>{t('shell.nav.account')}</span>
          </button>
        </nav>
      )}
    </div>
  );
};

export default AppShell;
