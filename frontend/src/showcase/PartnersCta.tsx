import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './showcase.css';

/** "Partners & Investors" call-to-action: links to /partners and /investors (both carry the contact form). */
const PartnersCta: React.FC<{ compact?: boolean; line?: string }> = ({ compact = false, line }) => {
  const { t } = useTranslation();
  return (
    <aside className={`sc-partners ${compact ? 'is-compact' : ''}`} data-testid={compact ? 'partners-cta-compact' : 'partners-cta'}>
      <span className="sc-partners-glow" aria-hidden="true" />
      <div className="sc-partners-text">
        <span className="sc-kicker">{t('showcase.partners.kicker')}</span>
        <h2>{t('showcase.partners.title')}</h2>
        {!compact && <p dir="auto">{line || t('showcase.partners.body')}</p>}
      </div>
      <div className="sc-partners-actions">
        <Link className="sc-btn-gold" to="/partners" data-testid="cta-partners">{t('showcase.partners.partners')}</Link>
        <Link className="sc-btn-glass" to="/investors" data-testid="cta-investors">{t('showcase.partners.investors')}</Link>
      </div>
    </aside>
  );
};

export default PartnersCta;
