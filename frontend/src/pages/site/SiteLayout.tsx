import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandMark from '../../brand/BrandMark';
import LanguageToggle from '../../components/LanguageToggle';
import SiteFooter from '../../components/cinematic/SiteFooter';
import { useMedia, useReveal } from '../../components/glass/hooks';
import { ProofStrip, SiteHeroArt, shotsForPath } from './SiteVisuals';
import './site.css';

/**
 * Shell for the public site pages (about, contact forms, legal): a living
 * deep-space backdrop (drifting star layers, aurora), real product frames from
 * SINA's own worlds beside the title, a proof strip,
 * a glass top bar, a cinematic hero, content that rises in as it scrolls, and
 * the site footer. Pure CSS motion; nothing animates under reduced motion.
 */
export function SiteLayout({ eyebrow, title, lead, badge, children, testId, hero }: {
  eyebrow: string;
  title: string;
  lead?: string;
  badge?: string;
  children: React.ReactNode;
  testId?: string;
  hero?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { hash, pathname } = useLocation();
  const rootRef = useRef<HTMLElement>(null);
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  useReveal(rootRef);
  const fa = i18n.language.startsWith('fa');

  useEffect(() => {
    const id = hash.replace(/^#/, '');
    const target = id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    else window.scrollTo(0, 0);
  }, [hash, pathname, reduced]);

  /* Scroll progress (0..1) for the hero parallax + top progress bar: one CSS variable. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reduced) return undefined;
    let raf = 0;
    const read = () => {
      raf = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      el.style.setProperty('--sp', (window.scrollY / max).toFixed(4));
      el.style.setProperty('--hp', Math.min(1, window.scrollY / Math.max(1, window.innerHeight * 0.8)).toFixed(4));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [reduced]);

  return (
    <main ref={rootRef} className={`sp ${fa ? 'is-fa' : 'is-en'} ${reduced ? 'is-still' : 'is-motion'}`} data-testid={testId}>
      <div className="sp-sky" aria-hidden="true">
        <span className="sp-stars sp-stars-a" />
        <span className="sp-stars sp-stars-b" />
        <span className="sp-aurora sp-aurora-a" />
        <span className="sp-aurora sp-aurora-b" />
        <span className="sp-grain" />
      </div>
      <span className="sp-progress" aria-hidden="true" />

      <header className="sp-nav">
        <div className="sp-nav-bar sp-glass">
          <Link to="/" className="sp-brand" aria-label={t('sitePages.nav.home')}>
            <BrandMark size={36} eager />
            <span className="sp-brand-name" dir="ltr">SINA<small>AI STUDIO</small></span>
          </Link>
          <nav className="sp-links" aria-label={t('sitePages.nav.mainNav')}>
            <Link to="/plus" className={pathname === '/plus' ? 'is-on' : ''} data-testid="nav-pricing">{t('sitePages.nav.pricing')}</Link>
            <Link to="/about" className={pathname === '/about' ? 'is-on' : ''}>{t('sitePages.nav.about')}</Link>
            <Link to="/contact" className={pathname === '/contact' ? 'is-on' : ''}>{t('sitePages.nav.contact')}</Link>
          </nav>
          <div className="sp-nav-end">
            <LanguageToggle compact />
            <Link to="/" className="sp-btn-gold sp-btn-sm">{t('sitePages.nav.start')}</Link>
          </div>
        </div>
      </header>

      <section className="sp-hero">
        <div className="sp-hero-copy">
          <span className="sp-eyebrow" data-gl-reveal>{eyebrow}</span>
          <h1 className="sp-title" data-gl-reveal style={{ '--i': 1 } as React.CSSProperties}>{title}</h1>
          {badge && <p className="sp-badge" role="note" data-gl-reveal style={{ '--i': 2 } as React.CSSProperties} data-testid="draft-badge">{badge}</p>}
          {lead && <p className="sp-lead" data-gl-reveal style={{ '--i': 2 } as React.CSSProperties}>{lead}</p>}
        </div>
        {hero ?? <SiteHeroArt shots={shotsForPath(pathname)} />}
      </section>

      <div className="sp-body">
        <ProofStrip />
        {children}
      </div>

      <div className="sp-back">
        <Link to="/" className="sp-btn-glass">{t('sitePages.nav.back')}</Link>
      </div>
      <SiteFooter />
    </main>
  );
}

export default SiteLayout;
