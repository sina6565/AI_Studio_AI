/**
 * Plan quotas: server-authoritative monthly limits for SINA Plus subscribers.
 *
 * - A billing month starts on the subscription's `periodStart` day and resets
 *   every month for every plan (quarterly/yearly get their quota each month).
 * - Enforced while PLUS_GATING_ENABLED=true (the same switch as the Plus gate),
 *   so current testers are not limited until Plus can actually be bought.
 * - Admins are never limited. Free users are not quota-limited: they pay per
 *   build with credits (and feature passes), as before.
 * - Every refusal is a typed error with a Persian and an English message.
 */

import logger from '../utils/logger';
import { AppError } from '../types/errors';
import { JobType } from '../types';
import { getMonetizationConfig } from './config';
import { now as clockNow } from './clock';
import { getCreditStore } from './store';
import type { Subscription } from './store/types';
import { PlanDefinition, PlusPlanId, QuotaMetric, QUOTA_METRICS, getPlans } from './pricing';

const METRIC_LABEL: Record<QuotaMetric, { fa: string; en: string }> = {
  websites: { fa: 'ساخت وب‌سایت', en: 'website builds' },
  games: { fa: 'ساخت بازی', en: 'game builds' },
  website_exports: { fa: 'خروجی وب‌سایت', en: 'website exports' },
  game_exports: { fa: 'خروجی بازی', en: 'game exports' },
  apk_exports: { fa: 'خروجی اندروید (APK)', en: 'Android (APK) exports' },
  characters_3d: { fa: 'کاراکتر سه‌بعدی', en: '3D characters' },
  images: { fa: 'تصویر', en: 'images' },
  music: { fa: 'موسیقی و افکت صوتی', en: 'music & sound effects' },
  tts_minutes: { fa: 'دقیقهٔ گفتار (TTS)', en: 'text-to-speech minutes' },
  assets_3d: { fa: 'دارایی سه‌بعدی', en: '3D assets' },
  storyboards: { fa: 'استوری‌بورد ویدیو', en: 'video storyboards' },
};

export class QuotaExceededError extends AppError {
  constructor(metric: QuotaMetric, limit: number, used: number, resetsAt: Date, planId: PlusPlanId) {
    const l = METRIC_LABEL[metric];
    const messages = {
      fa: `سهمیهٔ ماهانهٔ ${l.fa} در پلن شما تمام شده است (${used.toLocaleString('fa-IR')} از ${limit.toLocaleString('fa-IR')}). سهمیه در ابتدای ماه بعدیِ اشتراک دوباره پر می‌شود.`,
      en: `You have used this month's ${l.en} on your plan (${used} of ${limit}). It refills at the start of your next billing month.`,
    };
    super('QUOTA_EXCEEDED', messages.en, 403, { metric, limit, used, resetsAt: resetsAt.toISOString(), planId, messages, upgradeUrl: '/plus' });
    this.name = 'QuotaExceededError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

/** Which quota a job type counts against (null = not quota-limited). */
export function metricForJobType(jobType: string): QuotaMetric | null {
  switch (jobType) {
    case JobType.WEBSITE_BUILD:
      return 'websites';
    case JobType.GAME_BUILD:
    case JobType.GAME_CREATION:
    case JobType.GAME_3D_BUILD:
      return 'games';
    case JobType.CHARACTER_GENERATION:
      return 'characters_3d';
    case JobType.ASSET_3D_GENERATION:
      return 'assets_3d';
    case JobType.IMAGE_GENERATION:
      return 'images';
    case JobType.AUDIO_GENERATION:
      return 'music';
    case JobType.TEXT_TO_SPEECH:
      return 'tts_minutes';
    case JobType.VIDEO_GENERATION:
      // Real video rendering needs a GPU; today a video job produces a storyboard.
      return 'storyboards';
    default:
      return null;
  }
}

/** Units one job uses: TTS counts estimated minutes (~900 characters per minute), everything else 1. */
export function unitsForJob(metric: QuotaMetric, input?: Record<string, unknown>): number {
  if (metric !== 'tts_minutes') return 1;
  const text = typeof input?.text === 'string' ? input.text : typeof input?.prompt === 'string' ? input.prompt : '';
  return Math.max(1, Math.ceil(text.length / 900));
}

export function addMonthsClamped(d: Date, months: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const target = new Date(Date.UTC(y, m, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target;
}

export interface BillingMonth {
  /** Stable key of this billing month (ISO start). */
  key: string;
  start: Date;
  end: Date;
}

/** The billing month containing `at`, counted from `anchor`. */
export function billingMonth(anchor: Date, at: Date): BillingMonth {
  let k = (at.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (at.getUTCMonth() - anchor.getUTCMonth());
  if (k < 0) k = 0;
  let start = addMonthsClamped(anchor, k);
  if (start.getTime() > at.getTime() && k > 0) {
    k -= 1;
    start = addMonthsClamped(anchor, k);
  }
  return { key: start.toISOString(), start, end: addMonthsClamped(anchor, k + 1) };
}

export interface ActivePlan {
  sub: Subscription;
  plan: PlanDefinition;
  month: BillingMonth;
}

/** The caller's active Plus plan at `at`, or null (free / expired). */
export async function activePlan(userId: string, at: Date = clockNow()): Promise<ActivePlan | null> {
  let sub;
  try {
    sub = await getCreditStore().getSubscription(userId);
  } catch (error) {
    // Store unreachable (e.g. MongoDB down): no Plus quota is counted; free features keep working.
    // Plus-only features stay closed: their entitlement check (plans.getUserPlan) does not swallow errors.
    logger.warn('[Quota] subscription lookup failed; treating as no active plan', { error: (error as Error).message });
    return null;
  }
  if (!sub || sub.plan !== 'plus' || sub.status !== 'active') return null;
  if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() <= at.getTime()) return null;
  const plans = getPlans();
  const plan = plans[sub.planId ?? 'plus_monthly'] ?? plans.plus_monthly;
  const anchor = sub.periodStart
    ? new Date(sub.periodStart)
    : sub.currentPeriodEnd
      ? addMonthsClamped(new Date(sub.currentPeriodEnd), -plan.months)
      : new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
  return { sub, plan, month: billingMonth(anchor, at) };
}

const quotasEnforced = (role?: string): boolean => getMonetizationConfig().plusGatingEnabled && role !== 'admin';

/**
 * Count `units` of `metric` for a Plus subscriber. Returns true when it was
 * counted against the plan (the caller then does not charge credits), false
 * when the user has no plan or quotas are off. Throws QuotaExceededError when
 * the plan's monthly limit would be passed.
 */
export async function consumeQuota(
  userId: string,
  metric: QuotaMetric,
  units: number,
  ref: string,
  role?: string,
  at: Date = clockNow(),
): Promise<boolean> {
  if (!quotasEnforced(role)) return false;
  const active = await activePlan(userId, at);
  if (!active) return false;
  const limit = active.plan.quotas[metric];
  const res = await getCreditStore().consumeUsage(userId, active.month.key, metric, units, limit, ref);
  if (!res.ok) throw new QuotaExceededError(metric, limit, res.used, active.month.end, active.plan.id);
  return true;
}

/** Check without counting (e.g. before an export that is not available yet). */
export async function assertQuotaAvailable(userId: string, metric: QuotaMetric, role?: string, at: Date = clockNow()): Promise<void> {
  if (!quotasEnforced(role)) return;
  const active = await activePlan(userId, at);
  if (!active) return;
  const used = (await getCreditStore().getUsage(userId, active.month.key))[metric] ?? 0;
  const limit = active.plan.quotas[metric];
  if (used + 1 > limit) throw new QuotaExceededError(metric, limit, used, active.month.end, active.plan.id);
}

export async function releaseQuota(ref: string): Promise<void> {
  await getCreditStore().releaseUsage(ref);
}

export interface UsageView {
  planId: PlusPlanId | null;
  enforced: boolean;
  month: { start: string; end: string } | null;
  metrics: Array<{ metric: QuotaMetric; used: number; limit: number | null }>;
}

export async function usageView(userId: string, role?: string, at: Date = clockNow()): Promise<UsageView> {
  const active = await activePlan(userId, at);
  if (!active) {
    return { planId: null, enforced: quotasEnforced(role), month: null, metrics: QUOTA_METRICS.map((metric) => ({ metric, used: 0, limit: null })) };
  }
  const used = await getCreditStore().getUsage(userId, active.month.key);
  return {
    planId: active.plan.id,
    enforced: quotasEnforced(role),
    month: { start: active.month.start.toISOString(), end: active.month.end.toISOString() },
    metrics: QUOTA_METRICS.map((metric) => ({ metric, used: used[metric] ?? 0, limit: active.plan.quotas[metric] })),
  };
}
