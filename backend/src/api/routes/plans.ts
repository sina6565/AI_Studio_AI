/**
 * Plans (Free vs Plus), mounted at /api/v1/plans.
 *
 *  GET  /            (public) plans, features, gateway availability
 *  GET  /me          (auth)   the caller's plan and entitlements
 *  POST /checkout    (auth)   503 PAYMENTS_COMING_SOON until a gateway is live
 *  GET  /callback/zarinpal (public, signed) verify + activate Plus, then redirect
 *  POST /pass        (auth)   buy a temporary feature pass with credits {feature}
 */

import { Router } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../../types/errors';
import { getMonetizationConfig, PLAN_FEATURES } from '../../monetization/config';
import { getUserPlan, hasEntitlement, listPlans } from '../../monetization/plans';
import { ZarinpalGateway, getGateway, paymentGateways } from '../../monetization/payments';
import { activePasses, buyFeaturePass } from '../../monetization/featurePass';

const router = Router();

router.get('/', (_req, res) => {
  const cfg = getMonetizationConfig();
  res.json({
    success: true,
    data: {
      plans: listPlans(),
      gatingEnabled: cfg.plusGatingEnabled,
      purchasesAvailable: paymentGateways.some((g) => g.implemented && g.isConfigured()),
      featurePass: cfg.featurePass,
      gateways: paymentGateways.map((g) => ({ id: g.id, region: g.region, configured: g.isConfigured(), implemented: g.implemented })),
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
    res.json({ success: true, data: { plan, entitlements, passes, gatingEnabled: getMonetizationConfig().plusGatingEnabled } });
  } catch (error) { next(error); }
});

router.post('/checkout', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const gatewayId = typeof req.body?.gateway === 'string' ? req.body.gateway : '';
    const gateway = getGateway(gatewayId);
    if (!gateway) throw new AppError('INVALID_INPUT', 'gateway must be "zarinpal" or "stripe"', 400);
    const session = await gateway.createCheckout({ userId: req.user!.userId, plan: 'plus', interval: 'monthly' });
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

export default router;
