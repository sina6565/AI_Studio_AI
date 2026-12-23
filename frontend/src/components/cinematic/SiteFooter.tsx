import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandMark from '../../brand/BrandMark';
import LanguageToggle from '../LanguageToggle';
import { FOOTER_COLUMNS, FOOTER_ROUTES } from '../legal/legalDocs';
import { Community } from './LandingParts';
import PartnersCta from '../../showcase/PartnersCta';
import '../legal/legal.css';

/**
 * The professional site footer shown on every page (owner, 2026-12-19):
 * logo + wordmark, About / roadmap / Contact / Support, Investment / Partners /
 * Developers, Privacy / Terms, and the EN | فارسی switch. Every item is a real
 * page (see pages/site/*), so links work in both the app and the static demo.
 */
export function SiteFooter({ id, showCommunity = false, compact = false }: { id?: string; showCommunity?: boolean; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const year = fa ? new Date().getFullYear().toLocaleString('fa-IR', { useGrouping: false }) : String(new Date().getFullYear());
  return (
    <footer className={`sf ${fa ? 'is-fa' : ''} ${compact ? 'is-compact' : ''}`} id={id} data-testid="site-footer">
      <span className="sf-aurora" aria-hidden="true" />
      <PartnersCta compact />
      <div className="sf-grid">
        <div className="sf-brand">
          <Link to="/" className="sf-logo" aria-label="SINA AI STUDIO">
            <BrandMark variant="lockup" size={150} title="SINA AI STUDIO" />
          </Link>
          <span className="sf-tag">{t('sitePages.footer.tagline')}</span>
          <p>{t('sitePages.footer.about')}</p>
          <div className="sf-lang">
            <span>{t('sitePages.footer.language')}</span>
            <LanguageToggle compact />
          </div>
          {showCommunity && <Community />}
        </div>
        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.col} className="sf-col" aria-label={t(`sitePages.footer.cols.${col.col}`)}>
            <h3>{t(`sitePages.footer.cols.${col.col}`)}</h3>
            <ul>
              {col.items.map((k) => (
                <li key={k}>
                  <Link className="sf-link" to={FOOTER_ROUTES[k]} data-testid={`footer-${k}`}>
                    <span className="sf-dot" aria-hidden="true" />
                    {t(`sitePages.footer.links.${k}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="sf-bottom">
        <small>{t('sitePages.footer.rights', { year })}</small>
        <small>{t('sitePages.footer.by')}</small>
      </div>
    </footer>
  );
}

export default SiteFooter;
