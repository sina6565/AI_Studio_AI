import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandMark from '../brand/BrandMark';
import LanguageToggle from '../components/LanguageToggle';
import { CAMPAIGN_MODE } from '../launch/campaign';
import { openGuestGate } from '../explore/guest';
import apiClient from '../services/api';

/** Home anchors + pages, in nav order. Anchors work from any page (/#worlds). */
const LINKS = [
  { key: 'worlds', to: '/#worlds' },
  { key: 'how', to: '/#how' },
  { key: 'models', to: '/#models' },
  { key: 'pricing', to: '/plus' },
  { key: 'faq', to: '/#faq' },
] as const;

/**
 * The studio system's top bar (home + public inner pages): logo, five quiet
 * links, EN | فارسی, and one CTA. During the launch campaign the CTA opens the
 * early-access (email) dialog; otherwise it goes to the studio.
 */
const StudioNav: React.FC<{ active?: string }> = ({ active }) => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => setMenu(false), [pathname]);

  const cta = () => {
    if (CAMPAIGN_MODE) return openGuestGate();
    window.location.assign(apiClient.getToken() ? '/dashboard' : '/login?mode=signup');
    return undefined;
  };
  const isOn = (key: string, to: string) => active === key || (to === pathname && !to.includes('#'));

  return (
    <header className={`sx-nav ${scrolled || menu ? 'is-scrolled' : ''}`} data-testid="sx-nav">
      <div className="sx-wrap sx-nav-bar">
        <Link to="/" className="sx-brand" aria-label="SINA AI STUDIO">
          <BrandMark size={30} eager />
          <span className="sx-brand-name" dir="ltr">SINA<small>AI STUDIO</small></span>
        </Link>
        <nav className="sx-nav-links" aria-label={t('a11y.mainNav')}>
          {LINKS.map((l) => (
            <Link key={l.key} to={l.to} className={isOn(l.key, l.to) ? 'is-on' : ''} aria-current={isOn(l.key, l.to) ? 'page' : undefined} data-testid={l.key === 'pricing' ? 'nav-pricing' : undefined}>
              {t(`studioHome.nav.${l.key}`)}
            </Link>
          ))}
        </nav>
        <div className="sx-nav-end">
          <LanguageToggle compact />
          <button type="button" className="sx-btn sx-btn-gold sx-btn-sm" onClick={cta} data-testid="nav-cta">
            {CAMPAIGN_MODE ? t('studioHome.nav.cta') : t('studioHome.nav.ctaOpen')}
          </button>
          <button type="button" className="sx-burger" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="sx-menu" aria-label={t('studioHome.nav.menu')}>
            <span /><span /><span />
          </button>
        </div>
      </div>
      <nav id="sx-menu" className={`sx-menu ${menu ? 'is-open' : ''}`} aria-label={t('studioHome.nav.menu')}>
        {LINKS.map((l) => <Link key={l.key} to={l.to} onClick={() => setMenu(false)}>{t(`studioHome.nav.${l.key}`)}</Link>)}
        <Link to="/universe" onClick={() => setMenu(false)}>{t('studioHome.nav.universe')}</Link>
        <button type="button" className="sx-btn sx-btn-gold" onClick={() => { setMenu(false); cta(); }} style={{ marginBlockStart: 12 }}>
          {CAMPAIGN_MODE ? t('studioHome.nav.cta') : t('studioHome.nav.ctaOpen')}
        </button>
      </nav>
    </header>
  );
};

export default StudioNav;
