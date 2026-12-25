/**
 * Glue between the Orchestrator and monetization: the gating policy
 * (policy.ts) and credit charges before a job is created, refunds when it
 * fails or is cancelled. Order at creation:
 *
 *   1. Plus gate      (PLUS_GATING_ENABLED): website/game/3D character -> 402 PLUS_REQUIRED for free users
 *   2. Ad gate        (VIDEO_AD_GATE_ENABLED, defaults to PLUS_GATING_ENABLED): video needs a fresh
 *                     verified ad view (one-time token) -> 403 AD_REQUIRED / 409 AD_GATE_USED / 410 AD_GATE_EXPIRED
 *   3. Plus quota     (Plus subscribers): counts against the monthly quota, no credits
 *   4. Credits        (CREDITS_ENFORCEMENT_ENABLED): free features debit credits -> 402 INSUFFICIENT_CREDITS
 *
 * With every flag off (the default) this does nothing at creation time.
 */

import { getMonetizationConfig } from './config';
import { creditLedger, refundJobSafely } from './CreditLedger';
import { assertJobEntitled, getUserPlan } from './plans';
import { costForJob } from './plusCatalog';
import { isCharacterPurpose, requiresAdGate } from './policy';
import { consumeAdGateToken, releaseAdGateToken } from './ads/adGate';
import { consumeQuota, metricForJobType, releaseQuota, unitsForJob } from './quota';

export interface JobBillingContext {
  userId: string;
  jobType: string;
  jobId: string;
  role?: string;
  /** Job input, read only to price game builds per genre (server-side table). */
  input?: Record<string, unknown>;
  /** `<adSessionId>.<nonce>` of a verified ad-gate view (video). */
  adGateToken?: unknown;
}

export interface JobBillingResult {
  charged: number;
  /** Set when an ad view was used; release it with releaseJobGate if the job is not created. */
  adGateSessionId?: string;
}

/** Whether this job must be unlocked by a fresh ad view for this user. */
export async function needsAdGate(userId: string, jobType: string, role?: string): Promise<boolean> {
  const cfg = getMonetizationConfig();
  if (!cfg.adGate.enabled || !requiresAdGate(jobType)) return false;
  if (role === 'admin') return false;
  // Assumption (owner to confirm): Plus subscribers skip the video ad.
  if (cfg.adGate.exemptPlus && (await getUserPlan(userId)) === 'plus') return false;
  return true;
}

export async function beforeJobCreate(ctx: JobBillingContext): Promise<JobBillingResult> {
  const cfg = getMonetizationConfig();
  if (cfg.plusGatingEnabled) await assertJobEntitled(ctx.userId, ctx.jobType, ctx.role, ctx.input ?? {});

  let adGateSessionId: string | undefined;
  if (await needsAdGate(ctx.userId, ctx.jobType, ctx.role)) {
    adGateSessionId = (await consumeAdGateToken(ctx.userId, ctx.jobType, ctx.adGateToken, ctx.jobId)).sessionId;
  }

  try {
    // Plus subscribers: the job counts against the plan's monthly quota instead of credits.
    // A 3D figure for a character counts against the 3D-character quota, not 3D assets.
    const metric = isCharacterPurpose(ctx.input) && ctx.jobType === 'asset_3d_generation' ? 'characters_3d' : metricForJobType(ctx.jobType);
    if (metric && (await consumeQuota(ctx.userId, metric, unitsForJob(metric, ctx.input), `job:${ctx.jobId}`, ctx.role))) {
      return { charged: 0, adGateSessionId };
    }
    if (!cfg.creditsEnforced) return { charged: 0, adGateSessionId };
    const tx = await creditLedger.spendForJob(ctx.userId, ctx.jobId, ctx.jobType, new Date(), costForJob(ctx.jobType, ctx.input));
    return { charged: tx ? -tx.amount : 0, adGateSessionId };
  } catch (error) {
    // Not enough credits (or a store error): the ad view stays usable for a retry.
    if (adGateSessionId) await releaseAdGateToken(adGateSessionId, ctx.jobId);
    throw error;
  }
}

/** The job was not created after beforeJobCreate succeeded: give back the ad view. */
export async function releaseJobGate(billing: JobBillingResult, jobId: string): Promise<void> {
  if (billing.adGateSessionId) await releaseAdGateToken(billing.adGateSessionId, jobId);
}

/** Refund whatever was charged for this job (no-op when nothing was). */
export async function refundJob(jobId: string, reason: string): Promise<void> {
  await refundJobSafely(jobId, reason);
  await releaseQuota(`job:${jobId}`).catch(() => undefined);
}
