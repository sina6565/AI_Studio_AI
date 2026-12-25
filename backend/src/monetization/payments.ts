/**
 * Payment gateway adapters for the Plus subscription.
 *
 * zarinpal is implemented (request -> StartPay -> verify) and only goes live
 * when ZARINPAL_MERCHANT_ID and ZARINPAL_CALLBACK_URL are set (sandbox by
 * default). The amount is the chosen plan's price from pricing.ts at checkout
 * time (promo included), in rial (toman x 10). Plus is activated ONLY after a
 * successful server-side verify call; the callback URL carries an HMAC over
 * the user id, issue time, plan and amount, so none of them can be changed.
 * stripe stays a stub until the owner has an eligible entity and keys.
 *
 *  zarinpal (Iran, IRR/IRT)  REST v4:
 *    POST https://payment.zarinpal.com/pg/v4/payment/request.json
 *    redirect https://payment.zarinpal.com/pg/StartPay/{authority}
 *    POST https://payment.zarinpal.com/pg/v4/payment/verify.json
 *    (sandbox: same paths on sandbox.zarinpal.com).
 *    Docs: https://www.zarinpal.com/docs/paymentGateway/connectToGateway
 *  stripe (international)  Checkout Session (mode=subscription) + webhook
 *    `checkout.session.completed` / `customer.subscription.*` verified with
 *    STRIPE_WEBHOOK_SECRET. Docs: https://docs.stripe.com/billing/subscriptions
 *    Note: Stripe does not onboard Iran-based businesses; the owner needs an
 *    eligible legal entity abroad for this gateway.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import axios from 'axios';
import { AppError } from '../types/errors';
import logger from '../utils/logger';
import { getMonetizationConfig } from './config';
import { getCreditStore } from './store';
import { now as clockNow } from './clock';
import { Currency, PlusPlanId, getPlan, priceFor, tomanToRial } from './pricing';
import { addMonthsClamped } from './quota';

export interface CheckoutRequest {
  userId: string;
  plan: 'plus';
  /** Which Plus plan (pricing.ts); the server prices it, never the client. */
  planId: PlusPlanId;
  /** Display currency picked from the locale (fa = toman, otherwise USD). */
  currency?: Currency;
  /** Per-user discount percent the server verified just now (Telegram channel member), 0 = none. */
  discountPercent?: number;
}

export interface CheckoutSession {
  gateway: string;
  redirectUrl: string;
  reference: string;
}

export interface PaymentGateway {
  readonly id: 'zarinpal' | 'stripe' | 'mock';
  readonly region: 'iran' | 'international' | 'dev';
  /** Keys present in the environment. */
  isConfigured(): boolean;
  /** Whether real checkout is implemented (false for both stubs). */
  readonly implemented: boolean;
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;
}

export class PaymentsNotAvailableError extends AppError {
  constructor(gateway: string, reason: 'not_configured' | 'not_implemented') {
    super('PAYMENTS_COMING_SOON', 'Plus purchases are coming soon.', 503, { gateway, reason });
    this.name = 'PaymentsNotAvailableError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

const zarinpalBase = (sandbox: boolean) => (sandbox ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com');

function signingSecret(): string {
  return process.env.PAYMENT_CALLBACK_SECRET || process.env.JWT_SECRET || 'dev-secret-key';
}

/**
 * HMAC over the user id + issue time (+ plan and amount), so a callback cannot
 * be pointed at another account, another plan or a cheaper amount.
 */
export function signCallback(userId: string, issuedAt: number, planId?: string, amount?: number): string {
  const payload = planId ? `${userId}.${issuedAt}.${planId}.${amount}` : `${userId}.${issuedAt}`;
  return createHmac('sha256', signingSecret()).update(payload).digest('base64url');
}

export function checkCallbackSignature(userId: string, issuedAt: number, sig: string, now = Date.now(), planId?: string, amount?: number): boolean {
  if (!userId || !Number.isFinite(issuedAt) || now - issuedAt > 2 * 3600_000 || issuedAt - now > 60_000) return false;
  const want = Buffer.from(signCallback(userId, issuedAt, planId, amount));
  const got = Buffer.from(String(sig || ''));
  return want.length === got.length && timingSafeEqual(want, got);
}

export interface VerifyOutcome {
  ok: boolean;
  userId?: string;
  refId?: string;
  reason?: string;
}

export class ZarinpalGateway implements PaymentGateway {
  readonly id = 'zarinpal' as const;
  readonly region = 'iran' as const;
  get implemented(): boolean {
    return true;
  }
  isConfigured(): boolean {
    const z = getMonetizationConfig().payments.zarinpal;
    return Boolean(z.merchantId && z.callbackUrl);
  }
  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    if (!this.isConfigured()) throw new PaymentsNotAvailableError(this.id, 'not_configured');
    const plan = getPlan(req.planId);
    if (!plan) throw new AppError('INVALID_INPUT', 'Unknown plan', 400);
    const z = getMonetizationConfig().payments.zarinpal;
    const at = clockNow();
    const issuedAt = at.getTime();
    const amount = tomanToRial(priceFor(plan.id, 'IRT', at, process.env, req.discountPercent || 0).amount);
    const cb = new URL(z.callbackUrl);
    cb.searchParams.set('u', req.userId);
    cb.searchParams.set('t', String(issuedAt));
    cb.searchParams.set('p', plan.id);
    cb.searchParams.set('a', String(amount));
    cb.searchParams.set('s', signCallback(req.userId, issuedAt, plan.id, amount));
    const res = await axios.post(
      `${zarinpalBase(z.sandbox)}/pg/v4/payment/request.json`,
      { merchant_id: z.merchantId, amount, currency: 'IRR', callback_url: cb.toString(), description: `SINA AI STUDIO ${plan.id}` },
      { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: z.timeoutMs, validateStatus: () => true },
    );
    const data = res.data?.data;
    if (!data || data.code !== 100 || typeof data.authority !== 'string') {
      logger.warn('zarinpal request failed', { status: res.status, code: data?.code, errors: res.data?.errors });
      throw new AppError('PAYMENT_GATEWAY_ERROR', 'The payment gateway did not accept the request.', 502);
    }
    return { gateway: this.id, redirectUrl: `${zarinpalBase(z.sandbox)}/pg/StartPay/${data.authority}`, reference: data.authority };
  }

  /**
   * Handles the browser's return from Zarinpal: checks the signed user id,
   * verifies the payment server-to-server and activates Plus. Idempotent:
   * replaying the same authority never extends the period twice.
   */
  async handleCallback(query: Record<string, unknown>, now = clockNow()): Promise<VerifyOutcome> {
    const z = getMonetizationConfig().payments.zarinpal;
    const userId = String(query.u || '');
    const issuedAt = Number(query.t);
    const authority = String(query.Authority || '');
    const plan = getPlan(String(query.p || ''));
    const amount = Number(query.a);
    if (!plan || !Number.isInteger(amount) || amount <= 0) return { ok: false, reason: 'bad_signature' };
    if (!checkCallbackSignature(userId, issuedAt, String(query.s || ''), now.getTime(), plan.id, amount)) return { ok: false, reason: 'bad_signature' };
    if (String(query.Status || '') !== 'OK' || !/^[A-Za-z0-9]{10,64}$/.test(authority)) return { ok: false, userId, reason: 'canceled' };
    if (!this.isConfigured()) return { ok: false, userId, reason: 'not_configured' };
    const store = getCreditStore();
    const existing = await store.getSubscription(userId);
    if (existing?.provider === this.id && existing.providerRef === authority && existing.status === 'active') {
      return { ok: true, userId, refId: authority };
    }
    let res;
    try {
      res = await axios.post(
        `${zarinpalBase(z.sandbox)}/pg/v4/payment/verify.json`,
        { merchant_id: z.merchantId, amount, authority },
        { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: z.timeoutMs, validateStatus: () => true },
      );
    } catch {
      return { ok: false, userId, reason: 'gateway_unavailable' };
    }
    const data = res.data?.data;
    if (!data || (data.code !== 100 && data.code !== 101)) return { ok: false, userId, reason: 'not_verified' };
    const renewing = existing?.status === 'active' && existing.currentPeriodEnd && new Date(existing.currentPeriodEnd) > now;
    const base = renewing ? new Date(existing!.currentPeriodEnd!) : now;
    await store.upsertSubscription({
      userId,
      plan: 'plus',
      planId: plan.id,
      status: 'active',
      provider: this.id,
      providerRef: authority,
      // Renewal keeps the billing-month anchor; a new subscription starts now.
      periodStart: renewing && existing!.periodStart ? new Date(existing!.periodStart) : now,
      currentPeriodEnd: addMonthsClamped(base, plan.months),
      updatedAt: now,
    });
    logger.info('plus activated via zarinpal', { userId, refId: data.ref_id });
    return { ok: true, userId, refId: String(data.ref_id ?? authority) };
  }
}

export class StripeGateway implements PaymentGateway {
  readonly id = 'stripe' as const;
  readonly region = 'international' as const;
  readonly implemented = false;
  isConfigured(): boolean {
    const s = getMonetizationConfig().payments.stripe;
    return Boolean(s.secretKey && s.webhookSecret && s.pricePlusMonthly);
  }
  async createCheckout(_req: CheckoutRequest): Promise<CheckoutSession> {
    // TODO(owner keys): create a Checkout Session (mode=subscription) and
    // activate the Subscription from the signed webhook only.
    throw new PaymentsNotAvailableError(this.id, this.isConfigured() ? 'not_implemented' : 'not_configured');
  }
}

/**
 * Development-only fake gateway so the Plus purchase flow can be tested end to
 * end without money. OFF unless PAYMENTS_MOCK_ENABLED=true, and impossible in
 * production whatever the flag says. Its "payment" is a server-issued,
 * single-use, short-lived reference bound to the user who started checkout;
 * confirming it is the only way the mock activates Plus.
 */
export class MockGateway implements PaymentGateway {
  readonly id = 'mock' as const;
  readonly region = 'dev' as const;
  readonly implemented = true;
  private pending = new Map<string, { userId: string; planId: PlusPlanId; expiresAt: number }>();
  static readonly TTL_MS = 10 * 60_000;

  isConfigured(): boolean {
    return getMonetizationConfig().payments.mock.enabled;
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    if (!this.isConfigured()) throw new PaymentsNotAvailableError(this.id, 'not_configured');
    if (!getPlan(req.planId)) throw new AppError('INVALID_INPUT', 'Unknown plan', 400);
    const now = clockNow().getTime();
    for (const [ref, p] of this.pending) if (p.expiresAt <= now) this.pending.delete(ref);
    for (const [ref, p] of this.pending) if (p.userId === req.userId) this.pending.delete(ref); // one open checkout per user
    const reference = `mock_${randomBytes(24).toString('base64url')}`;
    this.pending.set(reference, { userId: req.userId, planId: req.planId, expiresAt: now + MockGateway.TTL_MS });
    return { gateway: this.id, redirectUrl: `/plus?mockCheckout=${encodeURIComponent(reference)}`, reference };
  }

  /** Confirms a mock payment for the same user, once. Returns the new period end. */
  async confirm(userId: string, reference: string, now = clockNow()): Promise<Date> {
    if (!this.isConfigured()) throw new PaymentsNotAvailableError(this.id, 'not_configured');
    const p = this.pending.get(reference);
    if (!p || p.userId !== userId) throw new AppError('PAYMENT_NOT_FOUND', 'Checkout not found', 404);
    this.pending.delete(reference); // single use, even when expired
    if (p.expiresAt <= now.getTime()) throw new AppError('PAYMENT_EXPIRED', 'Checkout expired', 410);
    const plan = getPlan(p.planId)!;
    const periodEnd = addMonthsClamped(now, plan.months);
    await getCreditStore().upsertSubscription({
      userId,
      plan: 'plus',
      planId: plan.id,
      periodStart: now,
      status: 'active',
      provider: this.id,
      providerRef: reference,
      currentPeriodEnd: periodEnd,
      updatedAt: now,
    });
    return periodEnd;
  }
}

export const mockGateway = new MockGateway();

export const paymentGateways: PaymentGateway[] = [new ZarinpalGateway(), new StripeGateway(), mockGateway];

export function getGateway(id: string): PaymentGateway | undefined {
  return paymentGateways.find((g) => g.id === id);
}
