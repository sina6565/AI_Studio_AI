import React from 'react';
import { useTranslation } from 'react-i18next';
import './pricing.css';

/** Gold "Plus" badge for Plus-only features (website builder, game builder, 3D character; policy.ts). */
const PlusBadge: React.FC<{ small?: boolean; className?: string }> = ({ small, className }) => {
  const { t } = useTranslation();
  return (
    <span className={`plus-badge ${small ? 'is-small' : ''} ${className ?? ''}`.trim()} title={t('plusPricing.plusOnly')} aria-label={t('plusPricing.plusOnly')} data-testid="plus-badge">
      {t('plusPricing.badge')}
    </span>
  );
};

export default PlusBadge;
