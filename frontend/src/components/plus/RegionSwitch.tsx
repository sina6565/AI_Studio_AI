import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { PricingRegion } from './region';
import './region.css';

const REGIONS: PricingRegion[] = ['iran', 'international'];

/**
 * Iran (toman · Zarinpal) | International (USD · card). A radio group: arrow
 * keys move between the two, and the choice is announced to screen readers.
 */
const RegionSwitch: React.FC<{ value: PricingRegion; onChange: (r: PricingRegion) => void; className?: string; compact?: boolean }> = ({ value, onChange, className = '', compact }) => {
  const { t } = useTranslation();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next = REGIONS[(i + 1) % REGIONS.length];
    onChange(next);
    refs.current[REGIONS.indexOf(next)]?.focus();
  };
  return (
    <div className={`rs ${compact ? 'is-compact' : ''} ${className}`} role="radiogroup" aria-label={t('pricingRegion.label')} data-testid="region-switch">
      {REGIONS.map((r, i) => (
        <button
          key={r}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="radio"
          aria-checked={value === r}
          tabIndex={value === r ? 0 : -1}
          className={`rs-opt ${value === r ? 'is-on' : ''}`}
          onClick={() => onChange(r)}
          onKeyDown={(e) => onKey(e, i)}
          data-testid={`region-${r}`}
        >
          <span className="rs-name">{t(`pricingRegion.${r}.name`)}</span>
          {!compact && <span className="rs-sub">{t(`pricingRegion.${r}.sub`)}</span>}
        </button>
      ))}
    </div>
  );
};

export default RegionSwitch;
