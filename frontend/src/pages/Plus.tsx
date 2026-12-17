import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Chip, List, ListItem, ListItemIcon, ListItemText, Stack, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { creditsApi, errorCode, type PlanInfo } from '../services/credits';
import CinematicSection from '../components/cinematic/sections/CinematicSection';
import './Plus.css';

type Row = { key: string; free: boolean; plus: boolean };

const ROWS: Row[] = [
  { key: 'text', free: true, plus: true },
  { key: 'image', free: true, plus: true },
  { key: 'voice', free: true, plus: true },
  { key: 'dailyCredits', free: true, plus: true },
  { key: 'adCredits', free: true, plus: true },
  { key: 'website', free: false, plus: true },
  { key: 'game', free: false, plus: true },
  { key: 'threeD', free: false, plus: true },
  { key: 'better', free: false, plus: true },
];

/** Free vs Plus. Purchases are not live yet: the button is an honest "coming soon". */
const Plus: React.FC = () => {
  const { t } = useTranslation();
  const loggedIn = Boolean(apiClient.getToken());
  const [plan, setPlan] = useState<'free' | 'plus' | null>(null);
  const [gating, setGating] = useState<boolean | null>(null);
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [buyError, setBuyError] = useState('');
  const [params] = useSearchParams();
  const payment = params.get('payment');

  useEffect(() => {
    creditsApi.plans().then((p) => { setGating(p.gatingEnabled); setInfo(p); }).catch(() => setGating(null));
    if (loggedIn) creditsApi.myPlan().then((m) => setPlan(m.plan)).catch(() => setPlan(null));
  }, [loggedIn]);

  const buy = async () => {
    if (!loggedIn) {
      window.location.assign('/login?redirect=%2Fplus');
      return;
    }
    const gw = info?.gateways?.find((g) => g.implemented && g.configured);
    if (!gw) return;
    setBusy(true);
    setBuyError('');
    try {
      const session = await creditsApi.checkout(gw.id as 'zarinpal' | 'stripe');
      window.location.assign(session.redirectUrl);
    } catch (e) {
      setBuyError(errorCode(e) === 'PAYMENTS_COMING_SOON' ? t('monetization.plus.comingSoon') : t('monetization.errors.generic'));
      setBusy(false);
    }
  };

  const column = (id: 'free' | 'plus') => (
    <Card sx={{ flex: 1 }} className={`plus-tier plus-tier-${id}`} data-testid={`plus-tier-${id}`}>
      <span className="plus-tier-code" dir="ltr" aria-hidden="true">{id === 'plus' ? 'TIER-02 · PLUS' : 'TIER-01 · FREE'}</span>
      <CardContent>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
          <Typography variant="h5">{t(`monetization.plus.${id}Name`)}</Typography>
          {plan === id && <Chip size="small" color="primary" label={t('monetization.plus.current')} />}
        </Stack>
        <Typography color="text.secondary" paragraph>{t(`monetization.plus.${id}Tagline`)}</Typography>
        <List dense>
          {ROWS.map((row) => {
            const on = id === 'free' ? row.free : row.plus;
            return (
              <ListItem key={row.key} disableGutters>
                <ListItemIcon sx={{ minWidth: 32 }}>
                  {on ? <CheckIcon color="success" fontSize="small" /> : <CloseIcon color="disabled" fontSize="small" />}
                </ListItemIcon>
                <ListItemText primary={t(`monetization.plus.rows.${row.key}`)} />
              </ListItem>
            );
          })}
        </List>
        {id === 'plus' ? (
          info?.purchasesAvailable && plan !== 'plus' ? (
            <Button variant="contained" fullWidth data-testid="plus-buy" disabled={busy} onClick={buy}>
              {loggedIn ? t('plusCine.buy') : t('plusCine.signInToBuy')}
            </Button>
          ) : (
            <Button variant="contained" fullWidth disabled data-testid="plus-buy">
              {plan === 'plus' ? t('monetization.plus.current') : t('monetization.plus.comingSoon')}
            </Button>
          )
        ) : (
          <Button variant="outlined" fullWidth component={RouterLink} to="/earn-credits">
            {t('monetization.plus.earn')}
          </Button>
        )}
      </CardContent>
    </Card>
  );

  return (
    <CinematicSection
      section="plus"
      className="plus-cine"
      eyebrow={t('plusCine.kicker')}
      title={t('monetization.plus.title')}
      lead={t('monetization.plus.subtitle')}
    >
      {payment === 'success' && <Alert severity="success">{t('plusCine.paid')}</Alert>}
      {payment && payment !== 'success' && <Alert severity="warning">{t('plusCine.notPaid')}</Alert>}
      {buyError && <Alert severity="error">{buyError}</Alert>}
      {gating === false && <Alert severity="success">{t('monetization.plus.betaOpen')}</Alert>}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} className="plus-tiers">
        {column('free')}
        {column('plus')}
      </Stack>
      <Typography variant="body2" color="text.secondary" className="plus-note">{t('monetization.plus.paymentsNote')}</Typography>
    </CinematicSection>
  );
};

export default Plus;
