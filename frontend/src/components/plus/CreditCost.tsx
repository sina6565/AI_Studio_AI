import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FREE_FEATURE_CREDITS } from './policy';

/** "N credits · Earn credits by watching an ad" under a free feature's main action. */
const CreditCost: React.FC<{ jobType: string; className?: string }> = ({ jobType, className = '' }) => {
  const { t, i18n } = useTranslation();
  const credits = FREE_FEATURE_CREDITS[jobType];
  if (credits === undefined) return null;
  const n = credits.toLocaleString(i18n.language?.startsWith('fa') ? 'fa-IR' : 'en-US');
  return (
    <p className={`sx-muted ws-cost ${className}`.trim()} data-testid={`credit-cost-${jobType}`}>
      <span className="sx-badge">{t('monetization.cost.credits', { count: n })}</span>{' '}
      <Link to="/earn-credits">{t('monetization.cost.earn')}</Link>
    </p>
  );
};

export default CreditCost;
