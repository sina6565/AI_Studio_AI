import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import { creditsApi, errorCode, type PlanInfo, type PlanPrice, type PlusPlanId, type PricingInfo, type QuotaMetric } from '../../services/credits';
import PlusBadge from './PlusBadge';
import { CAMPAIGN_MODE } from '../../launch/campaign';
import { openGuestGate } from '../../explore/guest';
import RegionSwitch from './RegionSwitch';
import { currencyForRegion, gatewayForRegion, usePricingRegion } from './region';
import './pricing.css';

/** Rows of the comparison, in order. Plus-only features first. */
const BUILD_ROWS: QuotaMetric[] = ['websites', 'apk_exports', 'characters_3d', 'games', 'website_exports', 'game_exports'];
const MEDIA_ROWS: QuotaMetric[] = ['images', 'music', 'tts_minutes', 'assets_3d', 'storyboards'];
// Plus-only builders (components/plus/policy.ts): websites, games, 3D characters.
const PLUS_ONLY_METRIC: Partial<Record<QuotaMetric, true>> = { websites: true, games: true, characters_3d: true };
const PLAN_HUE: Record<PlusPlanId, string> = { plus_monthly: '#38a8ff', plus_quarterly: '#ff5fc1', plus_yearly: '#ffd36b' };

export function formatPrice(p: Pick<PlanPrice, 'currency'> & { value: number }, fa: boolean): string {
  if (p.currency === 'IRT') {
    return `${new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US').format(p.value)} ${fa ? 'تومان' : 'Toman'}`;
  }
  const dollars = p.value / 100;
  const digits = Number.isInteger(dollars) ? 0 : 2;
  return new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(dollars);
}

interface Props {
  /** Plans/gateways (from /plans), to know whether a purchase can start. */
  info: PlanInfo | null;
  currentPlanId?: PlusPlanId | null;
}

/**
 * SINA Plus pricing table: three plans priced by the server (New Year promo
 * shown as struck-through list price), monthly quotas and the Plus-only
 * features. Buying stays "coming soon" until a gateway is live, except the
 * development-only mock gateway.
 */
const PricingTable: React.FC<Props> = ({ info, currentPlanId }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa');
  const [pricing, setPricing] = useState<PricingInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<PlusPlanId | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [params, setParams] = useSearchParams();
  const mockRef = params.get('mockCheckout');
  const loggedIn = Boolean(apiClient.getToken());
  const num = useMemo(() => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US'), [fa]);
  const [region, setRegion] = usePricingRegion(i18n.language);
  const currency = currencyForRegion(region);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    Promise.resolve()
      .then(() => creditsApi.pricing(fa ? 'fa' : 'en', region))
      .then((p) => alive && (p ? setPricing(p) : setFailed(true)))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [fa, region]);

  // The region's own gateway (Iran → Zarinpal, International → Stripe); the dev mock works for both.
  const live = (info?.gateways || []).filter((g) => g.implemented && g.configured);
  const gateway = live.find((g) => g.id === gatewayForRegion(region)) || live.find((g) => g.id === 'mock');
  const canBuy = Boolean(info?.purchasesAvailable && gateway);

  const buy = async (planId: PlusPlanId) => {
    if (!loggedIn) {
      window.location.assign('/login?redirect=%2Fplus');
      return;
    }
    if (!gateway) return;
    setBusy(planId);
    setNotice(null);
    try {
      const session = await creditsApi.checkout(gateway.id as 'zarinpal' | 'stripe' | 'mock', planId);
      window.location.assign(session.redirectUrl);
    } catch (e) {
      setNotice({ kind: 'error', text: errorCode(e) === 'PAYMENTS_COMING_SOON' ? t('plusPricing.comingSoon') : t('monetization.errors.generic') });
      setBusy(null);
    }
  };

  const confirmMock = async () => {
    if (!mockRef) return;
    try {
      await apiClient.confirmMockPayment(mockRef);
      setNotice({ kind: 'success', text: t('plusPricing.mockDone') });
    } catch {
      setNotice({ kind: 'error', text: t('monetization.errors.generic') });
    } finally {
      params.delete('mockCheckout');
      setParams(params, { replace: true });
    }
  };

  if (failed) return <Alert severity="warning" className="pp-wrap">{t('plusPricing.loadFailed')}</Alert>;
  if (!pricing) return <div className="pp-wrap pp-loading" aria-busy="true" />;

  const promo = pricing.promo.active;
  const priceOf = (plan: PricingInfo['plans'][number]): PlanPrice => plan.prices?.[currency] || plan.price;
  const free = pricing.free || { dailyCredits: 20, balanceCap: 100 };
  const promoLabel = fa ? pricing.promo.label.fa : pricing.promo.label.en;
  const price = (p: PlanPrice, value: number) => formatPrice({ currency: p.currency, value }, Boolean(fa));
  const quota = (metric: QuotaMetric, n: number) => (metric === 'tts_minutes' ? t('plusPricing.minutes', { n: num.format(n) }) : num.format(n));

  return (
    <section className="pp-wrap" aria-labelledby="pp-title" data-testid="plus-pricing">
      <header className="pp-head">
        <span className="pp-kicker">{t('plusPricing.kicker')}</span>
        <h2 id="pp-title">{t('plusPricing.title')}</h2>
        <p>{t('plusPricing.lead')}</p>
        <div className="pp-region">
          <RegionSwitch value={region} onChange={setRegion} />
          <span className="pp-region-note" data-testid="region-note">{t(`pricingRegion.${region}.note`)}</span>
        </div>
        {promo && (
          <span className="pp-promo" data-testid="plus-promo">
            <span aria-hidden="true">✦</span> {promoLabel}
          </span>
        )}
      </header>

      {mockRef && (
        <Alert severity="info" className="pp-mock" action={<Button color="inherit" size="small" onClick={confirmMock} data-testid="mock-confirm">{t('plusPricing.mockConfirm')}</Button>}>
          {t('plusPricing.mockTitle')}
        </Alert>
      )}
      {notice && <Alert severity={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      <div className="pp-plans">
        <article className="pp-plan pp-plan-free" style={{ ['--pc' as string]: '#9fb4d9' } as React.CSSProperties} data-testid="plan-free">
          <h3>{t('pricingRegion.free.name')}</h3>
          <span className="pp-period">{t('pricingRegion.free.period')}</span>
          <div className="pp-price"><strong dir={fa ? 'rtl' : 'ltr'}>{formatPrice({ currency, value: 0 }, Boolean(fa))}</strong></div>
          <ul className="pp-highlights">
            <li>{t('pricingRegion.free.daily', { n: num.format(free.dailyCredits), cap: num.format(free.balanceCap) })}</li>
            <li>{t('pricingRegion.free.worlds')}</li>
            <li>{t('pricingRegion.free.ads')}</li>
            <li>{t('pricingRegion.free.noCard')}</li>
          </ul>
          <Button variant="outlined" fullWidth className="pp-free-btn" onClick={() => (CAMPAIGN_MODE ? openGuestGate() : window.location.assign(loggedIn ? '/dashboard' : '/login?mode=signup'))} data-testid="buy-free">
            {CAMPAIGN_MODE ? t('pricingRegion.free.waitlist') : t('pricingRegion.free.cta')}
          </Button>
        </article>
        {pricing.plans.map((rawPlan) => {
          const plan = { ...rawPlan, price: priceOf(rawPlan) };
          const current = currentPlanId === plan.id;
          return (
            <article
              key={plan.id}
              className={`pp-plan ${plan.id === 'plus_yearly' ? 'is-best' : ''}`}
              style={{ ['--pc' as string]: PLAN_HUE[plan.id] } as React.CSSProperties}
              data-testid={`plan-${plan.id}`}
            >
              {plan.id === 'plus_yearly' && <span className="pp-best">{t('plusPricing.best')}</span>}
              <h3>
                {t(`plusPricing.plans.${plan.id}.name`)} <PlusBadge />
              </h3>
              <span className="pp-period">{t(`plusPricing.plans.${plan.id}.period`)}</span>
              <div className="pp-price">
                {plan.price.discounted && (
                  <s className="pp-was" aria-label={t('plusPricing.was', { price: price(plan.price, plan.price.original) })}>
                    {price(plan.price, plan.price.original)}
                  </s>
                )}
                <strong dir={fa ? 'rtl' : 'ltr'}>{price(plan.price, plan.price.amount)}</strong>
              </div>
              <ul className="pp-highlights">
                <li>{t('plusPricing.hl.websites', { n: num.format(plan.quotas.websites) })}</li>
                <li>{t('plusPricing.hl.games', { n: num.format(plan.quotas.games) })}</li>
                <li>{t('plusPricing.hl.exports', { w: num.format(plan.quotas.website_exports), g: num.format(plan.quotas.game_exports), a: num.format(plan.quotas.apk_exports) })}</li>
                <li>{t('plusPricing.hl.characters', { n: num.format(plan.quotas.characters_3d) })}</li>
              </ul>
              {current ? (
                <Button variant="outlined" fullWidth disabled data-testid={`buy-${plan.id}`}>{t('monetization.plus.current')}</Button>
              ) : canBuy ? (
                <Button variant="contained" fullWidth className="pp-buy" disabled={busy !== null} onClick={() => buy(plan.id)} data-testid={`buy-${plan.id}`}>
                  {loggedIn ? t('plusPricing.buy') : t('plusCine.signInToBuy')}
                </Button>
              ) : CAMPAIGN_MODE ? (
                <Button variant="contained" fullWidth className="pp-buy" onClick={() => openGuestGate()} data-testid={`buy-${plan.id}`}>
                  {t('plusPricing.comingSoon')}
                </Button>
              ) : (
                <Button variant="contained" fullWidth className="pp-buy" disabled data-testid={`buy-${plan.id}`}>
                  {t('plusPricing.comingSoon')}
                </Button>
              )}
            </article>
          );
        })}
      </div>

      <div className="pp-table-wrap" role="region" aria-labelledby="pp-compare" tabIndex={0}>
        <h3 id="pp-compare" className="pp-compare-title">{t('plusPricing.compare')}</h3>
        <table className="pp-table" data-testid="plus-compare">
          <thead>
            <tr>
              <th scope="col">{t('plusPricing.perMonth')}</th>
              {pricing.plans.map((p) => (
                <th scope="col" key={p.id} style={{ ['--pc' as string]: PLAN_HUE[p.id] } as React.CSSProperties}>
                  {t(`plusPricing.plans.${p.id}.short`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="pp-row-price">
              <th scope="row">{t('plusPricing.price')}</th>
              {pricing.plans.map((p) => {
                const pp = priceOf(p);
                return (
                  <td key={p.id}>
                    {pp.discounted && <s>{price(pp, pp.original)}</s>}
                    <b>{price(pp, pp.amount)}</b>
                  </td>
                );
              })}
            </tr>
            <tr className="pp-group"><th colSpan={4} scope="rowgroup">{t('plusPricing.groupBuild')}</th></tr>
            {BUILD_ROWS.map((m) => (
              <tr key={m}>
                <th scope="row">
                  {t(`plusPricing.metrics.${m}`)} {PLUS_ONLY_METRIC[m] && <PlusBadge small />}
                </th>
                {pricing.plans.map((p) => <td key={p.id}>{quota(m, p.quotas[m])}</td>)}
              </tr>
            ))}
            <tr className="pp-group"><th colSpan={4} scope="rowgroup">{t('plusPricing.groupMedia')}</th></tr>
            {MEDIA_ROWS.map((m) => (
              <tr key={m}>
                <th scope="row">{t(`plusPricing.metrics.${m}`)}</th>
                {pricing.plans.map((p) => <td key={p.id}>{quota(m, p.quotas[m])}</td>)}
              </tr>
            ))}
            <tr>
              <th scope="row">{t('plusPricing.metrics.video_render')}</th>
              <td colSpan={3} className="pp-gpu">{t('plusPricing.needsGpu')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="pp-free">{t('plusPricing.freeNote')}</p>
      <p className="pp-reset">{t('plusPricing.resetNote')}</p>
    </section>
  );
};

export default PricingTable;
