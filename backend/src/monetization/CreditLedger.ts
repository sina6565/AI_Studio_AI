/**
 * Credits ledger: per-user balance, append-only history, a daily free grant
 * (capped), atomic spends priced per job type and idempotent refunds.
 *
 * Every balance change carries an idempotency key, so retries never double
 * charge or double pay:
 *   daily:<userId>:<day>     the day's free grant
 *   spend:<jobId>            the charge for one job
 *   refund:<jobId>           the refund of that charge
 *   ad:<adSessionId>         one rewarded-ad payout
 */

import { AppError } from '../types/errors';
import logger from '../utils/logger';
import { dayKey, getMonetizationConfig } from './config';
import { getCreditStore } from './store';
import type { CreditTx } from './store/types';
import { freeCreditsRequirePhone, freeGrantAllowed } from '../auth/antiAbuse/freeCredits';

export class InsufficientCreditsError extends AppError {
  constructor(required: number, balance: number) {
    super('INSUFFICIENT_CREDITS', `This needs ${required} credits; you have ${balance}.`, 402, { required, balance });
    this.name = 'InsufficientCreditsError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

export interface BalanceView {
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  dailyGrant: { amount: number; cap: number; grantedToday: number; requiresVerifiedPhone?: boolean; eligible?: boolean };
  ads: { todayCount: number; dailyCap: number; rewardCredits: number };
  enforcement: boolean;
}

export class CreditLedger {
  /** Grant today's free credits once (topping up to the cap). Returns the amount granted now. */
  async applyDailyGrant(userId: string, now = new Date()): Promise<number> {
    const cfg = getMonetizationConfig();
    if (cfg.dailyFreeCredits <= 0) return 0;
    // Anti multi-account: the free grant needs a verified phone when that rule is on.
    if (!(await freeGrantAllowed(userId))) return 0;
    const store = getCreditStore();
    const key = `daily:${userId}:${dayKey(now, cfg.dayTimeZone)}`;
    if (await store.findTransaction(key)) return 0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const acc = await store.getAccount(userId);
      const amount = Math.min(cfg.dailyFreeCredits, Math.max(0, cfg.freeBalanceCap - acc.balance));
      if (amount <= 0) return 0; // already at or above the cap: nothing to top up today
      const res = await store.credit(
        userId,
        amount,
        { type: 'daily_grant', idempotencyKey: key, meta: { cap: cfg.freeBalanceCap } },
        { maxBalanceAfter: cfg.freeBalanceCap },
      );
      if (res.ok) return amount;
      if (res.reason === 'duplicate') return 0;
      // balance moved between read and write: recompute once
    }
    return 0;
  }

  async getBalance(userId: string, now = new Date()): Promise<BalanceView> {
    const cfg = getMonetizationConfig();
    await this.applyDailyGrant(userId, now);
    const store = getCreditStore();
    const acc = await store.getAccount(userId);
    const today = dayKey(now, cfg.dayTimeZone);
    const grant = await store.findTransaction(`daily:${userId}:${today}`);
    return {
      balance: acc.balance,
      lifetimeEarned: acc.lifetimeEarned,
      lifetimeSpent: acc.lifetimeSpent,
      dailyGrant: {
        amount: cfg.dailyFreeCredits, cap: cfg.freeBalanceCap, grantedToday: grant?.amount ?? 0,
        ...(freeCreditsRequirePhone() ? { requiresVerifiedPhone: true, eligible: await freeGrantAllowed(userId) } : {}),
      },
      ads: {
        todayCount: acc.adDay === today ? acc.adCount : 0,
        dailyCap: cfg.ads.dailyCapPerUser,
        rewardCredits: cfg.ads.rewardCredits,
      },
      enforcement: cfg.creditsEnforced,
    };
  }

  costOf(jobType: string): number {
    return getMonetizationConfig().jobCosts[jobType] ?? 1;
  }

  /**
   * Atomically charge a job. Idempotent per jobId: charging the same job twice
   * returns the first charge. Throws InsufficientCreditsError (HTTP 402).
   */
  async spendForJob(
    userId: string,
    jobId: string,
    jobType: string,
    now = new Date(),
    /** Server-computed price (e.g. per game genre). Never taken from the client. */
    costOverride?: number,
  ): Promise<CreditTx | null> {
    const cost = costOverride ?? this.costOf(jobType);
    if (cost <= 0) return null;
    await this.applyDailyGrant(userId, now);
    const res = await getCreditStore().debit(userId, cost, {
      type: 'spend',
      idempotencyKey: `spend:${jobId}`,
      jobId,
      jobType,
    });
    if (res.ok) return res.tx;
    if (res.reason === 'duplicate') return res.tx;
    throw new InsufficientCreditsError(cost, res.balance);
  }

  /**
   * Refund a job's charge (failed, cancelled or never enqueued). Safe to call
   * for any job and any number of times: refunds only an existing charge, once.
   */
  async refundJob(jobId: string, reason: string): Promise<CreditTx | null> {
    const store = getCreditStore();
    const spend = await store.findTransaction(`spend:${jobId}`);
    if (!spend) return null;
    const res = await store.credit(spend.userId, -spend.amount, {
      type: 'refund',
      idempotencyKey: `refund:${jobId}`,
      jobId,
      jobType: spend.jobType,
      meta: { reason },
    });
    if (res.ok) {
      logger.info(`[Credits] Refunded ${-spend.amount} credit(s) for job ${jobId} (${reason})`);
      return res.tx;
    }
    return res.reason === 'duplicate' ? res.tx : null;
  }

  async history(userId: string, limit = 50): Promise<CreditTx[]> {
    return getCreditStore().listTransactions(userId, Math.min(Math.max(limit, 1), 200));
  }
}

export const creditLedger = new CreditLedger();

/** Never let a refund problem mask the job error that triggered it. */
export async function refundJobSafely(jobId: string, reason: string): Promise<void> {
  try {
    await creditLedger.refundJob(jobId, reason);
  } catch (error) {
    logger.error(`[Credits] Refund failed for job ${jobId}`, error);
  }
}
