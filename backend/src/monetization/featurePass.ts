/**
 * Feature passes: temporary access to one Plus builder (website, game, 3D
 * character) bought with credits, which free users earn by watching rewarded
 * ads. A pass is a ledger debit with `meta.pass` + `meta.expiresAt`, so it is
 * auditable in the credit history and needs no extra collection.
 *
 *   FEATURE_PASS_ENABLED=false (default)  FEATURE_PASS_COST_CREDITS=30   FEATURE_PASS_HOURS=24
 */

import { AppError } from '../types/errors';
import { creditLedger } from './CreditLedger';
import { Feature, getMonetizationConfig } from './config';
import { PLUS_ONLY_FEATURES } from './policy';
import { getCreditStore } from './store';

export interface ActivePass {
  feature: Feature;
  expiresAt: string;
}

export class FeaturePassError extends AppError {
  constructor(code: string, message: string, status: number, details?: Record<string, unknown>) {
    super(code, message, status, details);
    this.name = 'FeaturePassError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

// Only the Plus-only builders can have a pass (never the APK export). Passes are
// off by default (FEATURE_PASS_ENABLED=false) since the 2026-12-23 owner rule.
export const isPassFeature = (f: unknown): f is Feature => typeof f === 'string' && (PLUS_ONLY_FEATURES as readonly string[]).includes(f);

/** Passes still running at `now` (latest expiry per feature). */
export async function activePasses(userId: string, now = new Date()): Promise<ActivePass[]> {
  const txs = await getCreditStore().listTransactions(userId, 200);
  const best = new Map<Feature, number>();
  for (const tx of txs) {
    const feature = tx.meta?.pass;
    const exp = Date.parse(String(tx.meta?.expiresAt ?? ''));
    if (!isPassFeature(feature) || !Number.isFinite(exp) || exp <= now.getTime()) continue;
    best.set(feature, Math.max(best.get(feature) ?? 0, exp));
  }
  return [...best.entries()].map(([feature, exp]) => ({ feature, expiresAt: new Date(exp).toISOString() }));
}

export async function hasActivePass(userId: string, feature: Feature, now = new Date()): Promise<boolean> {
  return (await activePasses(userId, now)).some((p) => p.feature === feature);
}

/**
 * Spend credits for a pass. Returns the running pass without charging again
 * when one is already active. Idempotent per user/feature/hour.
 */
export async function buyFeaturePass(userId: string, feature: Feature, now = new Date()): Promise<{ pass: ActivePass; charged: number; balance: number }> {
  const cfg = getMonetizationConfig().featurePass;
  if (!cfg.enabled) throw new FeaturePassError('PASS_DISABLED', 'Feature passes are not available.', 403);
  if (!isPassFeature(feature)) throw new FeaturePassError('INVALID_INPUT', 'Unknown feature.', 400);
  const running = (await activePasses(userId, now)).find((p) => p.feature === feature);
  const view = await creditLedger.getBalance(userId, now);
  if (running) return { pass: running, charged: 0, balance: view.balance };
  const expiresAt = new Date(now.getTime() + cfg.hours * 3600_000).toISOString();
  const hour = Math.floor(now.getTime() / 3600_000);
  const res = await getCreditStore().debit(userId, cfg.costCredits, {
    type: 'spend',
    idempotencyKey: `pass:${userId}:${feature}:${hour}`,
    meta: { pass: feature, expiresAt, hours: cfg.hours },
  });
  if (!res.ok && res.reason === 'insufficient') {
    throw new FeaturePassError('INSUFFICIENT_CREDITS', 'Not enough credits for this pass.', 402, {
      required: cfg.costCredits,
      balance: res.balance,
    });
  }
  if (!res.ok) {
    // duplicate within the hour: the earlier debit already bought it
    const exp = String(res.tx.meta?.expiresAt ?? expiresAt);
    return { pass: { feature, expiresAt: exp }, charged: 0, balance: res.balance };
  }
  return { pass: { feature, expiresAt }, charged: cfg.costCredits, balance: res.balance };
}
