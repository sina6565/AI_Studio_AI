/**
 * Glue between the Orchestrator and monetization: Plus gating and credit
 * charges before a job is created, refunds when it fails or is cancelled.
 * With both flags off (the default) this does nothing at creation time.
 */

import { getMonetizationConfig } from './config';
import { creditLedger, refundJobSafely } from './CreditLedger';
import { assertJobEntitled } from './plans';
import { costForJob } from './plusCatalog';

export interface JobBillingContext {
  userId: string;
  jobType: string;
  jobId: string;
  role?: string;
  /** Job input, read only to price game builds per genre (server-side table). */
  input?: Record<string, unknown>;
}

export async function beforeJobCreate(ctx: JobBillingContext): Promise<{ charged: number }> {
  const cfg = getMonetizationConfig();
  if (cfg.plusGatingEnabled) await assertJobEntitled(ctx.userId, ctx.jobType, ctx.role);
  if (!cfg.creditsEnforced) return { charged: 0 };
  const tx = await creditLedger.spendForJob(ctx.userId, ctx.jobId, ctx.jobType, new Date(), costForJob(ctx.jobType, ctx.input));
  return { charged: tx ? -tx.amount : 0 };
}

/** Refund whatever was charged for this job (no-op when nothing was). */
export async function refundJob(jobId: string, reason: string): Promise<void> {
  await refundJobSafely(jobId, reason);
}
