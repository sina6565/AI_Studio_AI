/**
 * Plans (Free vs Plus), mounted at /api/v1/plans.
 *
 *  GET  /            (public) plans, features, gateway availability
 *  GET  /me          (auth)   the caller's plan and entitlements
 *  POST /checkout    (auth)   503 PAYMENTS_COMING_SOON until a gateway is live
 */

import { Router } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../../types/errors';
import { getMonetizationConfig, PLAN_FEATURES } from '../../monetization/config';
import { getUserPlan, hasEntitlement, listPlans } from '../../monetization/plans';
import { getGateway, paymentGateways } from '../../monetization/payments';

const router = Router();

router.get('/', (_req, res) => {
  const cfg = getMonetizationConfig();
  res.json({
    success: true,
    data: {
      plans: listPlans(),
      gatingEnabled: cfg.plusGatingEnabled,
      purchasesAvailable: false,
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
    res.json({ success: true, data: { plan, entitlements, gatingEnabled: getMonetizationConfig().plusGatingEnabled } });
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

export default router;
