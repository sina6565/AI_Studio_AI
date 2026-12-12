import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Chip, Container, List, ListItem, ListItemIcon, ListItemText, Stack, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { creditsApi } from '../services/credits';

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

  useEffect(() => {
    creditsApi.plans().then((p) => setGating(p.gatingEnabled)).catch(() => setGating(null));
    if (loggedIn) creditsApi.myPlan().then((m) => setPlan(m.plan)).catch(() => setPlan(null));
  }, [loggedIn]);

  const column = (id: 'free' | 'plus') => (
    <Card sx={{ flex: 1, border: id === 'plus' ? '1px solid' : undefined, borderColor: 'primary.main' }}>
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
          <Button variant="contained" fullWidth disabled data-testid="plus-buy">
            {t('monetization.plus.comingSoon')}
          </Button>
        ) : (
          <Button variant="outlined" fullWidth component={RouterLink} to="/earn-credits">
            {t('monetization.plus.earn')}
          </Button>
        )}
      </CardContent>
    </Card>
  );

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Typography variant="h4" gutterBottom>{t('monetization.plus.title')}</Typography>
      <Typography color="text.secondary" paragraph>{t('monetization.plus.subtitle')}</Typography>
      {gating === false && <Alert severity="success" sx={{ mb: 2 }}>{t('monetization.plus.betaOpen')}</Alert>}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        {column('free')}
        {column('plus')}
      </Stack>
      <div style={{ marginTop: 16 }}>
        <Typography variant="body2" color="text.secondary">{t('monetization.plus.paymentsNote')}</Typography>
      </div>
    </Container>
  );
};

export default Plus;
