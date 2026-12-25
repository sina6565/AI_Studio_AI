/**
 * Plans and entitlements: Free vs Plus.
 *
 * Plus unlocks the website builder, the game builder (incl. its Android
 * export) and the 3D character (policy.ts is the source of truth). Everything
 * else is free with credits. Feature passes (featurePass.ts) are off by
 * default since 2026-12-23. The gate is OFF
 * by default (PLUS_GATING_ENABLED=false) so the current testers keep every
 * builder; flip it only once Plus can actually be bought.
 */

import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../api/middleware/auth';
import { AppError } from '../types/errors';
import { Feature, PLAN_FEATURES, PlanId, getMonetizationConfig } from './config';
import { getCreditStore } from './store';
import { featureForJob, isPlusLocked } from './policy';
import { hasActivePass } from './featurePass';
import { now as clockNow } from './clock';

export class PlusRequiredError extends AppError {
  constructor(feature: Feature) {
    const messages = {
      fa: 'این بخش مخصوص اشتراک SINA Plus است. برای استفاده، یکی از پلن‌های Plus را فعال کنید.',
      en: 'This feature is part of SINA Plus. Choose a Plus plan to use it.',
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
  // Not Plus-locked (e.g. 3D assets since 2026-12-23): open to everyone.
  if (!isPlusLocked(feature)) return true;
  const plan = await getUserPlan(userId);
  if (PLAN_FEATURES[plan].includes(feature)) return true;
  // Free users can hold a temporary pass bought with ad-earned credits.
  return hasActivePass(userId, feature);
}

/** Throws PlusRequiredError when gating is on and the job type is a Plus feature the user lacks. */
export async function assertJobEntitled(userId: string, jobType: string, role?: string, input?: unknown): Promise<void> {
  const feature = featureForJob(jobType, input);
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
