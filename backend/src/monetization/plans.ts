/**
 * Plans and entitlements: Free vs Plus.
 *
 * Plus unlocks the website builder, the game builder and 3D (3D characters
 * and assets). A free user can also buy a temporary feature pass with credits
 * earned from rewarded ads (featurePass.ts). The gate is OFF
 * by default (PLUS_GATING_ENABLED=false) so the current testers keep every
 * builder; flip it only once Plus can actually be bought.
 */

import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../api/middleware/auth';
import { AppError } from '../types/errors';
import { Feature, PLAN_FEATURES, PlanId, featureForJobType, getMonetizationConfig } from './config';
import { getCreditStore } from './store';
import { hasActivePass } from './featurePass';
import { now as clockNow } from './clock';

export class PlusRequiredError extends AppError {
  constructor(feature: Feature) {
    const messages = {
      fa: 'این بخش مخصوص اشتراک SINA Plus است. برای استفاده، یکی از پلن‌های Plus را فعال کنید.',
      en: 'This builder is part of SINA Plus. Choose a Plus plan to use it.',
    };
    super('PLUS_REQUIRED', messages.en, 402, { feature, plan: 'plus', upgradeUrl: '/plus', messages });
    this.name = 'PlusRequiredError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

export interface PlanView {
  id: PlanId;
  features: Feature[];
  purchasable: boolean;
}

export function listPlans(): PlanView[] {
  return (['free', 'plus'] as PlanId[]).map((id) => ({ id, features: PLAN_FEATURES[id], purchasable: false }));
}

export async function getUserPlan(userId: string, now = clockNow()): Promise<PlanId> {
  const sub = await getCreditStore().getSubscription(userId);
  if (!sub || sub.plan !== 'plus') return 'free';
  if (sub.status !== 'active') return 'free';
  if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() < now.getTime()) return 'free';
  return 'plus';
}

export async function hasEntitlement(userId: string, feature: Feature, role?: string): Promise<boolean> {
  if (!getMonetizationConfig().plusGatingEnabled) return true;
  if (role === 'admin') return true;
  const plan = await getUserPlan(userId);
  if (PLAN_FEATURES[plan].includes(feature)) return true;
  // Free users can hold a temporary pass bought with ad-earned credits.
  return hasActivePass(userId, feature);
}

/** Throws PlusRequiredError when gating is on and the job type is a Plus feature the user lacks. */
export async function assertJobEntitled(userId: string, jobType: string, role?: string): Promise<void> {
  const feature = featureForJobType(jobType);
  if (!feature) return;
  if (!(await hasEntitlement(userId, feature, role))) throw new PlusRequiredError(feature);
}

/** Express middleware for routes that are a Plus feature by themselves. */
export function requireEntitlement(feature: Feature) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user;
      if (!user) throw new AppError('UNAUTHORIZED', 'Authorization token required', 401);
      if (!(await hasEntitlement(user.userId, feature, user.role))) throw new PlusRequiredError(feature);
      next();
    } catch (error) {
      next(error);
    }
  };
}
