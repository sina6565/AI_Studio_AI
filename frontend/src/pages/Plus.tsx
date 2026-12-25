import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Chip, List, ListItem, ListItemIcon, ListItemText, Stack, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { creditsApi, type PlanInfo, type PlusPlanId } from '../services/credits';
import StudioPage from '../studio/StudioPage';
import PricingTable from '../components/plus/PricingTable';
import PlusBadge from '../components/plus/PlusBadge';
import TelegramDiscount from '../components/plus/TelegramDiscount';
import { CAMPAIGN_MODE } from '../launch/campaign';
import { openGuestGate } from '../explore/guest';
import './Plus.css';

type Row = { key: string; free: boolean; plus: boolean; plusOnly?: boolean };

// Owner rule 2026-12-23 (components/plus/policy.ts): exactly three Plus-only rows
// (website, game, 3D character); everything else is free with credits.
const ROWS: Row[] = [
  { key: 'text', free: true, plus: true },
  { key: 'image', free: true, plus: true },
  { key: 'voice', free: true, plus: true },
  { key: 'music', free: true, plus: true },
  { key: 'threeD', free: true, plus: true },
  { key: 'video', free: true, plus: true },
  { key: 'dailyCredits', free: true, plus: true },
  { key: 'adCredits', free: true, plus: true },
  { key: 'website', free: false, plus: true, plusOnly: true },
  { key: 'game', free: false, plus: true, plusOnly: true },
  { key: 'character3d', free: false, plus: true, plusOnly: true },
  { key: 'apk', free: false, plus: true },
  { key: 'better', free: false, plus: true },
];

/** Free vs Plus. Purchases are not live yet: the button is an honest "coming soon". */
const Plus: React.FC = () => {
  const { t } = useTranslation();
  const loggedIn = Boolean(apiClient.getToken());
  const [plan, setPlan] = useState<'free' | 'plus' | null>(null);
  const [planId, setPlanId] = useState<PlusPlanId | null>(null);
  const [gating, setGating] = useState<boolean | null>(null);
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [params] = useSearchParams();
  const payment = params.get('payment');

  useEffect(() => {
    creditsApi.plans().then((p) => { setGating(p.gatingEnabled); setInfo(p); }).catch(() => setGating(null));
    if (loggedIn) creditsApi.myPlan().then((m) => { setPlan(m.plan); setPlanId(m.planId ?? null); }).catch(() => setPlan(null));
  }, [loggedIn]);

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
                <ListItemText primary={<>{t(`monetization.plus.rows.${row.key}`)} {row.plusOnly && <PlusBadge small />}</>} />
              </ListItem>
            );
          })}
        </List>
        {id === 'plus' ? (
          CAMPAIGN_MODE ? (
            <Button variant="contained" fullWidth data-testid="plus-buy" onClick={() => openGuestGate()}>
              {t('monetization.plus.comingSoon')}
            </Button>
          ) : info?.purchasesAvailable && plan !== 'plus' ? (
            <Button variant="contained" fullWidth data-testid="plus-buy" href="#pp-title">
              {t('plusPricing.seePlans')}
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
    <StudioPage
      testId="section-plus"
      active="pricing"
      eyebrow={t('plusCine.kicker')}
      title={t('monetization.plus.title')}
      lead={t('monetization.plus.subtitle')}
    >
      {payment === 'success' && <Alert severity="success">{t('plusCine.paid')}</Alert>}
      {payment && payment !== 'success' && <Alert severity="warning">{t('plusCine.notPaid')}</Alert>}
      {gating === false && <Alert severity="success">{t('monetization.plus.betaOpen')}</Alert>}
      {/* Plans and prices first (region switch, Free + 3 Plus plans), then what each tier includes. */}
      <PricingTable info={info} currentPlanId={planId} />
      {!CAMPAIGN_MODE && plan !== 'plus' && <TelegramDiscount loggedIn={loggedIn} />}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} className="plus-tiers" sx={{ mt: 5 }}>
        {column('free')}
        {column('plus')}
      </Stack>
      <Typography variant="body2" color="text.secondary" className="plus-note">{t('monetization.plus.paymentsNote')}</Typography>
    </StudioPage>
  );
};

export default Plus;
