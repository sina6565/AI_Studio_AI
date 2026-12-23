/**
 * Storage contract for the credits ledger, rewarded-ad sessions and plans.
 *
 * Two implementations share these semantics:
 *  - MongoCreditStore: production, conditional single-document updates
 *    (balance can never go negative, caps hold under concurrency) plus a
 *    unique idempotency key on every ledger entry.
 *  - MemoryCreditStore: tests and API-only local runs; operations complete
 *    synchronously inside one tick, so they are atomic in-process.
 *
 * Ledger entries are append-only: nothing in the code updates or deletes one.
 */

import type { PlanId } from '../config';

export type TxType = 'daily_grant' | 'ad_reward' | 'spend' | 'refund' | 'admin_adjust' | 'signup_bonus';

export interface CreditTx {
  id: string;
  userId: string;
  type: TxType;
  /** Signed: positive credits in, negative credits out. */
  amount: number;
  balanceAfter: number;
  idempotencyKey: string;
  jobId?: string;
  jobType?: string;
  adSessionId?: string;
  provider?: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

export interface TxInput {
  type: TxType;
  idempotencyKey: string;
  jobId?: string;
  jobType?: string;
  adSessionId?: string;
  provider?: string;
  meta?: Record<string, unknown>;
}

export interface CreditAccount {
  userId: string;
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  adDay?: string;
  adCount: number;
}

export type DebitResult =
  | { ok: true; balance: number; tx: CreditTx }
  | { ok: false; reason: 'insufficient'; balance: number }
  | { ok: false; reason: 'duplicate'; balance: number; tx: CreditTx };

export type CreditResult =
  | { ok: true; balance: number; tx: CreditTx }
  | { ok: false; reason: 'duplicate'; balance: number; tx: CreditTx }
  | { ok: false; reason: 'daily_cap' | 'balance_cap'; balance: number };

export interface CreditOptions {
  /** Count this credit against the per-day rewarded-ad cap. */
  adCap?: { day: string; cap: number };
  /** Only apply while the balance stays at or below this value afterwards. */
  maxBalanceAfter?: number;
}

export type AdSessionStatus = 'started' | 'verifying' | 'completed' | 'rejected' | 'expired';

export interface AdSession {
  id: string;
  userId: string;
  provider: string;
  placement: string;
  nonceHash: string;
  status: AdSessionStatus;
  startedAt: Date;
  expiresAt: Date;
  claimedAt?: Date;
  completedAt?: Date;
  reward: number;
  /** Provider-side unique id of the rewarded view (AdMob transaction_id, Tapsell suggestionId). */
  providerRef?: string;
  failureReason?: string;
  txId?: string;
  /** Ad-gate sessions (placement `gate:<jobType>`): when the verified view unlocked a job, and which. */
  gateConsumedAt?: Date;
  gateJobId?: string;
}

export interface Subscription {
  userId: string;
  plan: PlanId;
  status: 'active' | 'canceled' | 'past_due';
  provider?: string;
  providerRef?: string;
  currentPeriodEnd?: Date;
  /** Which Plus plan (pricing.ts). Missing on older rows = plus_monthly. */
  planId?: 'plus_monthly' | 'plus_quarterly' | 'plus_yearly';
  /** Start of the paid period; billing months (quota resets) count from here. */
  periodStart?: Date;
  updatedAt: Date;
}

export interface UsageConsumeResult {
  ok: boolean;
  /** Units used in this period after the call. */
  used: number;
  /** true when `ref` had already been counted (no double count). */
  duplicate?: boolean;
}

export interface CreditStore {
  readonly kind: 'mongo' | 'memory';
  getAccount(userId: string): Promise<CreditAccount>;
  debit(userId: string, amount: number, tx: TxInput): Promise<DebitResult>;
  credit(userId: string, amount: number, tx: TxInput, opts?: CreditOptions): Promise<CreditResult>;
  findTransaction(idempotencyKey: string): Promise<CreditTx | null>;
  listTransactions(userId: string, limit: number): Promise<CreditTx[]>;

  createAdSession(session: AdSession): Promise<void>;
  getAdSession(id: string): Promise<AdSession | null>;
  /** Atomically move a session from `started` to `verifying` (single use). */
  claimAdSession(id: string, nonceHash: string, now: Date, userId?: string): Promise<AdSession | null>;
  finishAdSession(id: string, patch: Partial<Pick<AdSession, 'status' | 'completedAt' | 'failureReason' | 'txId' | 'providerRef'>>): Promise<void>;
  /**
   * Atomically attach a provider-side reference to a session that is being
   * verified. Returns false when any session already holds that reference
   * (replay of one provider reward across sessions).
   */
  reserveProviderRef(id: string, provider: string, providerRef: string): Promise<boolean>;
  countAdSessionsSince(userId: string, since: Date): Promise<number>;
  countOpenAdSessions(userId: string, now: Date): Promise<number>;
  /** Paid (completed) sessions of one provider since `since` – per-provider daily caps. */
  countCompletedAdSessionsSince(userId: string, provider: string, since: Date): Promise<number>;
  listAdSessions(userId: string, limit: number): Promise<AdSession[]>;
  /**
   * Ad gate (mandatory ad before a video): atomically mark a COMPLETED session
   * of `placement`, owned by `userId`, with matching nonce, completed at or
   * after `completedAfter` and not used yet, as used by `jobId`. Single use.
   */
  consumeAdGate(
    id: string,
    nonceHash: string,
    userId: string,
    placement: string,
    completedAfter: Date,
    jobId: string,
    now: Date,
  ): Promise<AdSession | null>;
  /** Undo consumeAdGate when the job it unlocked was never created. */
  releaseAdGate(id: string, jobId: string): Promise<void>;

  getSubscription(userId: string): Promise<Subscription | null>;
  /** Create or replace the user's subscription (only after a verified payment). */
  upsertSubscription(sub: Subscription): Promise<void>;

  /**
   * Plan quotas. Atomically add `amount` to the user's counter for one metric
   * in one billing period, only if the result stays within `limit`. `ref`
   * (e.g. a job id) makes it idempotent and lets a refund release it.
   */
  consumeUsage(userId: string, period: string, metric: string, amount: number, limit: number, ref: string): Promise<UsageConsumeResult>;
  /** Give back what `ref` consumed (failed/cancelled job). No-op when unknown or already released. */
  releaseUsage(ref: string): Promise<void>;
  getUsage(userId: string, period: string): Promise<Record<string, number>>;
}
