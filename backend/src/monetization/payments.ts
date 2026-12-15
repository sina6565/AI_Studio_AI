/**
 * Payment gateway adapters for the Plus subscription.
 *
 * BOTH ARE STUBS ON PURPOSE. No request ever leaves the server and no charge
 * is possible until the owner opens merchant accounts, adds the keys as env
 * vars and a follow-up change implements and tests the real calls.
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

import { AppError } from '../types/errors';
import { getMonetizationConfig } from './config';

export interface CheckoutRequest {
  userId: string;
  plan: 'plus';
  interval: 'monthly';
}

export interface CheckoutSession {
  gateway: string;
  redirectUrl: string;
  reference: string;
}

export interface PaymentGateway {
  readonly id: 'zarinpal' | 'stripe';
  readonly region: 'iran' | 'international';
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

export class ZarinpalGateway implements PaymentGateway {
  readonly id = 'zarinpal' as const;
  readonly region = 'iran' as const;
  readonly implemented = false;
  isConfigured(): boolean {
    const z = getMonetizationConfig().payments.zarinpal;
    return Boolean(z.merchantId && z.callbackUrl);
  }
  async createCheckout(_req: CheckoutRequest): Promise<CheckoutSession> {
    // TODO(owner keys): implement payment/request.json + verify.json, store the
    // authority, activate the Subscription only after a verified callback.
    throw new PaymentsNotAvailableError(this.id, this.isConfigured() ? 'not_implemented' : 'not_configured');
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

export const paymentGateways: PaymentGateway[] = [new ZarinpalGateway(), new StripeGateway()];

export function getGateway(id: string): PaymentGateway | undefined {
  return paymentGateways.find((g) => g.id === id);
}
