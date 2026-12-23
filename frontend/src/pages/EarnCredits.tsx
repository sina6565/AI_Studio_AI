import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogContent,
  DialogTitle,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import {
  AdProviderInfo,
  CreditBalance,
  CreditTx,
  creditsApi,
  errorCode,
  errorDetails,
  notifyCreditsChanged,
} from '../services/credits';
import { loadH5Ads, showRewardedH5 } from '../services/h5Ads';
import type { FeaturePass, PlanInfo, PlusFeature } from '../services/credits';
import { WORLDS } from '../components/cinematic/worlds';
import { FEATURE_WORLD } from '../components/plus/usePlan';
import './EarnCredits.css';

/** Every network the platform is wired for, in display order (web, app, Iran). */
export const AD_NETWORKS = ['adsense-h5', 'admob', 'tapsell', 'adivery', 'dev-mock'] as const;
// Shown only when the operator turns passes on (FEATURE_PASS_ENABLED, off by default since 2026-12-23).
const PASS_FEATURES: PlusFeature[] = ['game_build', 'website_build', 'character_3d'];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The web can show AdSense H5 (real) or the development mock. */
export function pickWebProvider(providers: AdProviderInfo[]): AdProviderInfo | undefined {
  const web = providers.filter((p) => p.enabled && p.platforms.includes('web'));
  return web.find((p) => p.id === 'adsense-h5') || web.find((p) => p.id === 'dev-mock');
}

const EarnCredits: React.FC = () => {
  const { t, i18n } = useTranslation();
  const loggedIn = Boolean(apiClient.getToken());
  const [balance, setBalance] = useState<CreditBalance | null>(null);
  const [history, setHistory] = useState<CreditTx[]>([]);
  const [providers, setProviders] = useState<AdProviderInfo[]>([]);
  const [loading, setLoading] = useState(loggedIn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [mock, setMock] = useState<{ seconds: number; left: number } | null>(null);
  const mockResolve = useRef<((completed: boolean) => void) | null>(null);
  const [params] = useSearchParams();
  const unlock = params.get('unlock');
  const [planInfo, setPlanInfo] = useState<PlanInfo | null>(null);
  const [passes, setPasses] = useState<FeaturePass[]>([]);
  const [passBusy, setPassBusy] = useState<PlusFeature | null>(null);

  const refresh = useCallback(async () => {
    const [b, h, p] = await Promise.all([creditsApi.balance(), creditsApi.history(30), creditsApi.providers()]);
    setBalance(b);
    setHistory(h);
    setProviders(p.providers);
    notifyCreditsChanged(b.balance);
    // Plans/passes are optional extras: the page works without them.
    const [info, mine] = await Promise.all([
      Promise.resolve(creditsApi.plans()).catch(() => null),
      Promise.resolve(creditsApi.myPlan()).catch(() => null),
    ]);
    setPlanInfo(info ?? null);
    setPasses(mine?.passes ?? []);
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
    refresh()
      .catch(() => setMessage({ kind: 'error', text: t('monetization.earn.loadError') }))
      .finally(() => setLoading(false));
  }, [loggedIn, refresh, t]);

  // Development mock "ad": a countdown the user must let run.
  useEffect(() => {
    if (!mock || mock.left <= 0) return undefined;
    const id = window.setTimeout(() => setMock((m) => (m ? { ...m, left: m.left - 1 } : m)), 1000);
    return () => window.clearTimeout(id);
  }, [mock]);
  useEffect(() => {
    if (mock && mock.left <= 0 && mockResolve.current) {
      mockResolve.current(true);
      mockResolve.current = null;
      setMock(null);
    }
  }, [mock]);

  const runMockAd = (seconds: number) =>
    new Promise<boolean>((resolve) => {
      mockResolve.current = resolve;
      setMock({ seconds, left: seconds });
    });

  const skipMock = () => {
    mockResolve.current?.(false);
    mockResolve.current = null;
    setMock(null);
  };

  const describeError = (error: unknown): string => {
    const code = errorCode(error);
    const known = ['AD_DAILY_CAP', 'AD_SESSION_OPEN', 'AD_START_CAP', 'RATE_LIMITED', 'AD_NOT_VERIFIED', 'AD_SESSION_EXPIRED', 'AD_PROVIDER_UNAVAILABLE'];
    if (code && known.includes(code)) return t(`monetization.errors.${code}`);
    return t('monetization.errors.generic');
  };

  const watchAd = async () => {
    const provider = pickWebProvider(providers);
    if (!provider) return;
    setBusy(true);
    setMessage(null);
    try {
      if (provider.id === 'adsense-h5') {
        const cfg = provider.clientConfig || {};
        await loadH5Ads(String(cfg.clientId || ''), Boolean(cfg.testMode));
      }
      const session = await creditsApi.startAd(provider.id);
      const startedAt = Date.now();
      let payload: Record<string, unknown>;
      if (provider.id === 'dev-mock') {
        const completed = await runMockAd(Math.max(1, session.minWatchSeconds));
        if (!completed) {
          setMessage({ kind: 'info', text: t('monetization.earn.skipped') });
          return;
        }
        payload = { mockCompleted: true };
      } else {
        const outcome = await showRewardedH5('earn_credits');
        if (outcome !== 'viewed') {
          setMessage({ kind: 'info', text: t(outcome === 'dismissed' ? 'monetization.earn.skipped' : 'monetization.earn.noAd') });
          return;
        }
        payload = { event: 'adViewed' };
      }
      // The server enforces a minimum watch time; wait out any remainder.
      const remaining = session.minWatchSeconds * 1000 - (Date.now() - startedAt);
      if (remaining > 0) await sleep(remaining + 250);
      let result;
      try {
        result = await creditsApi.completeAd(session.sessionId, session.nonce, payload);
      } catch (error) {
        if (errorCode(error) !== 'AD_TOO_EARLY') throw error;
        const wait = Number(errorDetails(error)?.retryAfterSeconds || 1);
        await sleep(wait * 1000 + 250);
        result = await creditsApi.completeAd(session.sessionId, session.nonce, payload);
      }
      setMessage({ kind: 'success', text: t('monetization.earn.rewarded', { count: result.credited }) });
      await refresh();
    } catch (error) {
      setMessage({ kind: 'error', text: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const buyPass = async (feature: PlusFeature) => {
    setPassBusy(feature);
    setMessage(null);
    try {
      const res = await creditsApi.buyPass(feature);
      setMessage({ kind: 'success', text: t('earnCine.passOk', { world: t(`earnCine.features.${feature}`) }) });
      notifyCreditsChanged(res.balance);
      await refresh();
    } catch (error) {
      setMessage({ kind: 'error', text: errorCode(error) === 'INSUFFICIENT_CREDITS' ? t('earnCine.passNeed', { cost: planInfo?.featurePass?.costCredits ?? 30 }) : describeError(error) });
    } finally {
      setPassBusy(null);
    }
  };

  if (!loggedIn) {
    return (
      <Container maxWidth="sm" sx={{ py: 8, textAlign: 'center' }}>
        <Typography variant="h4" gutterBottom>{t('monetization.earn.title')}</Typography>
        <Typography color="text.secondary" paragraph>{t('monetization.earn.guestBody')}</Typography>
        <Button variant="contained" component={RouterLink} to="/login?redirect=%2Fearn-credits">
          {t('monetization.earn.signIn')}
        </Button>
      </Container>
    );
  }

  if (loading) return <LinearProgress />;

  const provider = pickWebProvider(providers);
  const capReached = balance ? balance.ads.todayCount >= balance.ads.dailyCap : false;
  const fmt = new Intl.NumberFormat(i18n.language === 'fa' ? 'fa-IR' : 'en-US');
  const dateFmt = new Intl.DateTimeFormat(i18n.language === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="earn-cine">
    <div className="earn-cine-bg" aria-hidden="true" />
    <Container maxWidth="md" sx={{ py: 4, position: 'relative' }}>
      <span className="earn-cine-kicker">{t('earnCine.kicker')}</span>
      <Typography variant="h4" gutterBottom className="earn-cine-title">{t('monetization.earn.title')}</Typography>
      <Typography color="text.secondary" paragraph>{t('monetization.earn.subtitle')}</Typography>

      {message && <Alert severity={message.kind} sx={{ mb: 2 }} onClose={() => setMessage(null)}>{message.text}</Alert>}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
        <Card sx={{ flex: 1 }}>
          <CardContent>
            <Typography color="text.secondary">{t('monetization.earn.balance')}</Typography>
            <Typography variant="h3" data-testid="credit-balance">{fmt.format(balance?.balance ?? 0)}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t('monetization.earn.dailyGrant', { amount: fmt.format(balance?.dailyGrant.amount ?? 0), cap: fmt.format(balance?.dailyGrant.cap ?? 0) })}
            </Typography>
            {balance && !balance.enforcement && (
              <Typography variant="body2" color="success.main" sx={{ mt: 1 }}>{t('monetization.earn.testingFree')}</Typography>
            )}
          </CardContent>
        </Card>
        <Card sx={{ flex: 1 }}>
          <CardContent>
            <Typography color="text.secondary">{t('monetization.earn.adsToday')}</Typography>
            <Typography variant="h3">
              {fmt.format(balance?.ads.todayCount ?? 0)} / {fmt.format(balance?.ads.dailyCap ?? 0)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('monetization.earn.perAd', { count: balance?.ads.rewardCredits ?? 0 })}
            </Typography>
          </CardContent>
        </Card>
      </Stack>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          {provider ? (
            <Stack spacing={1.5} alignItems="flex-start">
              <Button variant="contained" size="large" onClick={watchAd} disabled={busy || capReached} data-testid="watch-ad">
                {busy ? <CircularProgress size={22} color="inherit" /> : t('monetization.earn.watch', { count: balance?.ads.rewardCredits ?? 0 })}
              </Button>
              {capReached && <Typography variant="body2" color="text.secondary">{t('monetization.errors.AD_DAILY_CAP')}</Typography>}
              {provider.id === 'dev-mock' && <Chip size="small" color="warning" label={t('monetization.earn.devMock')} />}
            </Stack>
          ) : (
            <Alert severity="info">{t('monetization.earn.noProvider')}</Alert>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>{t('monetization.earn.iranNote')}</Typography>
        </CardContent>
      </Card>

      {planInfo?.featurePass?.enabled !== false && (
        <section className="earn-passes" aria-labelledby="earn-passes-title">
          <h2 id="earn-passes-title">{t('earnCine.passesTitle')}</h2>
          <p>{t('earnCine.passesBody', { cost: fmt.format(planInfo?.featurePass?.costCredits ?? 30), hours: fmt.format(planInfo?.featurePass?.hours ?? 24) })}</p>
          <div className="earn-pass-grid">
            {PASS_FEATURES.map((f) => {
              const w = WORLDS.find((x) => x.key === FEATURE_WORLD[f]) ?? WORLDS[0];
              const active = passes.find((ps) => ps.feature === f);
              const cost = planInfo?.featurePass?.costCredits ?? 30;
              return (
                <article key={f} className={`earn-pass ${unlock === f ? 'is-target' : ''} ${active ? 'is-active' : ''}`} style={{ ['--wc' as string]: w.color } as React.CSSProperties} data-testid={`pass-${f}`}>
                  <img src={w.planetSmall} alt="" />
                  <h3>{t(`earnCine.features.${f}`)}</h3>
                  {active ? (
                    <span className="earn-pass-on">{t('earnCine.passActive', { time: dateFmt.format(new Date(active.expiresAt)) })}</span>
                  ) : (
                    <Button variant="outlined" size="small" onClick={() => buyPass(f)} disabled={passBusy !== null || (balance?.balance ?? 0) < cost}>
                      {t('earnCine.passBuy', { cost: fmt.format(cost) })}
                    </Button>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="earn-networks" aria-labelledby="earn-networks-title">
        <h2 id="earn-networks-title">{t('earnCine.networksTitle')}</h2>
        <ul>
          {AD_NETWORKS.map((id) => {
            const p = providers.find((x) => x.id === id);
            if (!p && id === 'dev-mock') return null;
            const on = Boolean(p?.enabled);
            return (
              <li key={id} className={on ? 'is-on' : ''} data-testid={`network-${id}`}>
                <strong>{t(`earnCine.networks.${id}.name`)}</strong>
                <span>{t(`earnCine.networks.${id}.where`)}</span>
                <em>{on ? t('earnCine.live') : t('earnCine.soon')}</em>
              </li>
            );
          })}
        </ul>
      </section>

      <Typography variant="h6" gutterBottom>{t('monetization.earn.history')}</Typography>
      {history.length === 0 ? (
        <Typography color="text.secondary">{t('monetization.earn.noHistory')}</Typography>
      ) : (
        <List dense>
          {history.map((tx) => (
            <ListItem key={tx.id} divider>
              <ListItemText
                primary={t(`monetization.tx.${tx.type}`, { job: tx.jobType ? t(`monetization.jobTypes.${tx.jobType}`, { defaultValue: tx.jobType }) : '' })}
                secondary={dateFmt.format(new Date(tx.createdAt))}
              />
              <Typography color={tx.amount >= 0 ? 'success.main' : 'error.main'} sx={{ fontWeight: 600 }} dir="ltr">
                {tx.amount >= 0 ? '+' : '−'}{fmt.format(Math.abs(tx.amount))}
              </Typography>
            </ListItem>
          ))}
        </List>
      )}

      <div style={{ marginTop: 24 }}>
        <Button component={RouterLink} to="/plus">{t('monetization.earn.seePlus')}</Button>
      </div>

      <Dialog open={Boolean(mock)} onClose={skipMock} maxWidth="xs" fullWidth>
        <DialogTitle>{t('monetization.earn.mockTitle')}</DialogTitle>
        <DialogContent>
          <Typography paragraph>{t('monetization.earn.mockBody')}</Typography>
          <LinearProgress variant="determinate" value={mock ? ((mock.seconds - mock.left) / mock.seconds) * 100 : 0} />
          <Typography sx={{ mt: 1 }} data-testid="mock-countdown">{t('monetization.earn.secondsLeft', { count: mock?.left ?? 0 })}</Typography>
          <Button sx={{ mt: 2 }} onClick={skipMock}>{t('monetization.earn.skip')}</Button>
        </DialogContent>
      </Dialog>
    </Container>
    </div>
  );
};

export default EarnCredits;
