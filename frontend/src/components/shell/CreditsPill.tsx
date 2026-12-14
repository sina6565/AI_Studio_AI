import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CREDITS_CHANGED_EVENT, creditsApi } from '../../services/credits';

/** Gold credits badge in the app header; opens /earn-credits. Hidden when the ledger is unavailable. */
const CreditsPill: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    creditsApi.balance().then((b) => alive && setBalance(b.balance)).catch(() => alive && setBalance(null));
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<{ balance?: number }>).detail?.balance;
      if (typeof next === 'number') setBalance(next);
    };
    window.addEventListener(CREDITS_CHANGED_EVENT, onChange);
    return () => { alive = false; window.removeEventListener(CREDITS_CHANGED_EVENT, onChange); };
  }, []);

  if (balance === null) return null;
  const formatted = new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(balance);
  return (
    <button type="button" className={`sx-credits ${compact ? 'is-compact' : ''}`} onClick={() => navigate('/earn-credits')}
      aria-label={t('monetization.badge.aria', { count: balance })} data-testid="credit-badge">
      <span className="sx-credits-coin" aria-hidden="true">✦</span>
      <span className="sx-credits-value">{formatted}</span>
      {!compact && <span className="sx-credits-plus" aria-hidden="true">+</span>}
    </button>
  );
};

export default CreditsPill;
