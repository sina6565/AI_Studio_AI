import React, { useEffect, useState } from 'react';
import { Chip } from '@mui/material';
import TollIcon from '@mui/icons-material/Toll';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CREDITS_CHANGED_EVENT, creditsApi } from '../services/credits';

/** Header badge with the signed-in user's credit balance; links to /earn-credits. */
const CreditBadge: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    creditsApi
      .balance()
      .then((b) => alive && setBalance(b.balance))
      .catch(() => alive && setBalance(null));
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<{ balance?: number }>).detail?.balance;
      if (typeof next === 'number') setBalance(next);
    };
    window.addEventListener(CREDITS_CHANGED_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(CREDITS_CHANGED_EVENT, onChange);
    };
  }, []);

  if (balance === null) return null;
  const formatted = new Intl.NumberFormat(i18n.language === 'fa' ? 'fa-IR' : 'en-US').format(balance);
  return (
    <Chip
      icon={<TollIcon />}
      label={formatted}
      color="secondary"
      variant="outlined"
      clickable
      onClick={() => navigate('/earn-credits')}
      aria-label={t('monetization.badge.aria', { count: balance })}
      data-testid="credit-badge"
      sx={{ color: 'inherit', alignSelf: 'center' }}
    />
  );
};

export default CreditBadge;
