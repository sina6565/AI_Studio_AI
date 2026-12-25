/**
 * Plans (Free vs Plus), mounted at /api/v1/plans.
 *
 *  GET  /                      (public) plans, features, gateway availability
 *  GET  /pricing?locale=fa|en&region=iran|international  (public) Free + Plus plans: price (promo applied; currency from the visitor's region switch, else by locale), monthly quotas, Plus-only features
 *  GET  /usage                 (auth)   this billing month's quota use for the caller's plan
 *  GET  /catalog               (public) Plus features, credit price per build (game per genre), subscription price
 *  GET  /me                    (auth)   the caller's plan and entitlements
 *  GET  /quote?feature=&genre= (auth)   what one build costs the caller now, and whether they can afford it
 *  POST /checkout {gateway, planId} (auth) 503 PAYMENTS_COMING_SOON until a gateway is live
 *  GET  /callback/zarinpal     (public, signed) verify + activate Plus, then redirect
 *  POST /checkout/mock/confirm (auth)   development-only mock payment (PAYMENTS_MOCK_ENABLED, never production)
 *  POST /pass                  (auth)   buy a temporary feature pass with credits {feature}
 */

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../../types/errors';
import { getMonetizationConfig, PLAN_FEATURES } from '../../monetization/config';
import { getUserPlan, hasEntitlement, listPlans } from '../../monetization/plans';
import { ZarinpalGateway, getGateway, mockGateway, paymentGateways } from '../../monetization/payments';
import { activePasses, buyFeaturePass } from '../../monetization/featurePass';
import { getPlusCatalog, plusFeature } from '../../monetization/plusCatalog';
import { creditLedger } from '../../monetization/CreditLedger';
import { PLUS_PLAN_IDS, PlusPlanId, currencyForLocale, parseCurrencyChoice, pricingView } from '../../monetization/pricing';
import { activePlan, usageView } from '../../monetization/quota';
import { now as clockNow } from '../../monetization/clock';
import { telegramDiscountPercent } from '../../telegram/discount';

const router = Router();

const checkoutLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthenticatedRequest).user?.userId || req.ip || 'anon',
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many checkout requests.' } },
});

const visibleGateways = () => paymentGateways.filter((g) => g.id !== 'mock' || g.isConfigured());

router.get('/', (_req, res) => {
  const cfg = getMonetizationConfig();
  res.json({
    success: true,
    data: {
      plans: listPlans(),
      gatingEnabled: cfg.plusGatingEnabled,
      purchasesAvailable: paymentGateways.some((g) => g.implemented && g.isConfigured()),
      featurePass: cfg.featurePass,
      gateways: visibleGateways().map((g) => ({ id: g.id, region: g.region, configured: g.isConfigured(), implemented: g.implemented })),
    },
  });
});

/** fa for Persian users (toman), anything else USD. `?locale=` wins over Accept-Language. */
const localeOf = (req: { query: Record<string, unknown>; get(name: string): string | undefined }): string => {
  const q = typeof req.query.locale === 'string' ? req.query.locale : '';
  if (q) return q.slice(0, 10);
  return String(req.get('accept-language') || '').split(',')[0].trim().slice(0, 10);
};

router.get('/pricing', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true, data: { ...pricingView(clockNow(), localeOf(req), process.env, parseCurrencyChoice(req.query.region, req.query.currency)), gatingEnabled: getMonetizationConfig().plusGatingEnabled } });
});

router.get('/usage', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ success: true, data: await usageView(req.user!.userId, req.user!.role) });
  } catch (error) { next(error); }
});

router.get('/catalog', (_req, res) => {
  const cfg = getMonetizationConfig();
  const catalog = getPlusCatalog();
  res.json({
    success: true,
    data: {
      ...catalog,
      features: catalog.features.map(({ id, entitlement, credits, pricingStatus }) => ({ id, entitlement, credits, pricingStatus })),
      enforcement: cfg.creditsEnforced,
      gatingEnabled: cfg.plusGatingEnabled,
    },
  });
});

router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { userId, role } = req.user!;
    const plan = await getUserPlan(userId);
    const entitlements: Record<string, boolean> = {};
    for (const f of PLAN_FEATURES.plus) entitlements[f] = await hasEntitlement(userId, f, role);
    const passes = await activePasses(userId);
    const active = await activePlan(userId);
    res.json({
      success: true,
      data: {
        plan,
        planId: active?.plan.id ?? null,
        currentPeriodEnd: active?.sub.currentPeriodEnd ? new Date(active.sub.currentPeriodEnd).toISOString() : null,
        entitlements,
        passes,
        gatingEnabled: getMonetizationConfig().plusGatingEnabled,
      },
    });
  } catch (error) { next(error); }
});

router.get('/quote', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { userId, role } = req.user!;
    const featureId = typeof req.query.feature === 'string' ? req.query.feature : '';
    const feature = plusFeature(featureId);
    if (!feature) throw new AppError('INVALID_INPUT', 'feature must be "game", "website" or "character_3d"', 400);
    const catalog = getPlusCatalog();
    let credits = feature.credits;
    let genre: string | undefined;
    if (feature.id === 'game' && typeof req.query.genre === 'string' && req.query.genre) {
      const hit = catalog.gameGenres.find((g) => g.id === req.query.genre);
      if (!hit) throw new AppError('INVALID_INPUT', 'unknown game genre', 400);
      credits = hit.credits;
      genre = hit.id;
    }
    const cfg = getMonetizationConfig();
    const balance = (await creditLedger.getBalance(userId)).balance;
    const entitled = await hasEntitlement(userId, feature.entitlement, role);
    res.json({
      success: true,
      data: {
        feature: feature.id,
        genre,
        credits: cfg.creditsEnforced ? credits : 0,
        listCredits: credits,
        balance,
        affordable: !cfg.creditsEnforced || balance >= credits,
        entitled,
        enforcement: cfg.creditsEnforced,
        pricingStatus: feature.pricingStatus,
      },
    });
  } catch (error) { next(error); }
});

router.post('/checkout', authenticateToken, checkoutLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const gatewayId = typeof req.body?.gateway === 'string' ? req.body.gateway : '';
    const gateway = getGateway(gatewayId);
    if (!gateway || (gateway.id === 'mock' && !gateway.isConfigured())) {
      throw new AppError('INVALID_INPUT', 'gateway must be "zarinpal" or "stripe"', 400);
    }
    const planId = typeof req.body?.planId === 'string' ? req.body.planId : 'plus_monthly';
    if (!(PLUS_PLAN_IDS as string[]).includes(planId)) {
      throw new AppError('INVALID_INPUT', 'planId must be "plus_monthly", "plus_quarterly" or "plus_yearly"', 400);
    }
    // Telegram channel discount: membership is checked live NOW, so a user who left the channel pays full price.
    const discountPercent = await telegramDiscountPercent(req.user!.userId).catch(() => 0);
    const session = await gateway.createCheckout({
      userId: req.user!.userId,
      discountPercent,
      plan: 'plus',
      planId: planId as PlusPlanId,
      // The gateway decides the currency: Zarinpal charges toman, Stripe charges USD (region switch, 2026-12-23).
      currency: gateway.region === 'iran' ? 'IRT' : gateway.region === 'international' ? 'USD' : currencyForLocale(localeOf(req)),
    });
    res.json({ success: true, data: session });
  } catch (error) { next(error); }
});

router.get('/callback/zarinpal', async (req, res) => {
  const gateway = getGateway('zarinpal') as ZarinpalGateway;
  const outcome = await gateway.handleCallback(req.query as Record<string, unknown>).catch(() => ({ ok: false, reason: 'error' }));
  const target = getMonetizationConfig().payments.zarinpal.returnUrl || '/plus';
  const sep = target.includes('?') ? '&' : '?';
  res.redirect(302, `${target}${sep}payment=${outcome.ok ? 'success' : encodeURIComponent(outcome.reason || 'failed')}`);
});

router.post('/pass', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await buyFeaturePass(req.user!.userId, req.body?.feature);
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
});

router.post('/checkout/mock/confirm', authenticateToken, checkoutLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!mockGateway.isConfigured()) throw new AppError('NOT_FOUND', 'Not found', 404);
    const reference = typeof req.body?.reference === 'string' ? req.body.reference.slice(0, 80) : '';
    if (!/^mock_[A-Za-z0-9_-]{20,64}$/.test(reference)) throw new AppError('INVALID_INPUT', 'reference is required', 400);
    const periodEnd = await mockGateway.confirm(req.user!.userId, reference);
    const active = await activePlan(req.user!.userId);
    res.json({ success: true, data: { plan: 'plus', planId: active?.plan.id ?? null, currentPeriodEnd: periodEnd.toISOString(), gateway: 'mock' } });
  } catch (error) { next(error); }
});

export default router;
