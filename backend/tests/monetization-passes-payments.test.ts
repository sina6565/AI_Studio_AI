/**
 * Feature passes (ad-earned credits -> temporary Plus builder access), the
 * Adivery provider and the Zarinpal checkout/verify/activate flow.
 */

jest.mock('axios', () => {
  const post = jest.fn();
  return { __esModule: true, default: { post, create: jest.fn(() => ({ post, get: jest.fn(), interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } } })) }, post };
});

import axios from 'axios';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';
import { activePasses, buyFeaturePass } from '../src/monetization/featurePass';
import { getUserPlan, hasEntitlement } from '../src/monetization/plans';
import { AdiveryProvider } from '../src/monetization/ads/providers';
import { ZarinpalGateway, checkCallbackSignature, signCallback } from '../src/monetization/payments';
import type { AdSession } from '../src/monetization/store/types';

const post = (axios as unknown as { post: jest.Mock }).post;
const KEYS = ['PLUS_GATING_ENABLED', 'CREDITS_DAILY_FREE', 'FEATURE_PASS_COST_CREDITS', 'FEATURE_PASS_HOURS', 'FEATURE_PASS_ENABLED',
  'ADIVERY_ENABLED', 'ADIVERY_APP_ID', 'ZARINPAL_MERCHANT_ID', 'ZARINPAL_CALLBACK_URL', 'PLUS_PROMO_ENABLED'];
const saved: Record<string, string | undefined> = {};
let store: MemoryCreditStore;

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  process.env.PLUS_GATING_ENABLED = 'true';
  process.env.CREDITS_DAILY_FREE = '40';
  process.env.FEATURE_PASS_COST_CREDITS = '30';
  process.env.FEATURE_PASS_HOURS = '24';
  // Passes are off by default since the 2026-12-23 owner rule; these tests cover the opt-in.
  process.env.FEATURE_PASS_ENABLED = 'true';
  store = new MemoryCreditStore();
  setCreditStore(store);
  post.mockReset();
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  setCreditStore(null);
});

describe('feature passes', () => {
  it('unlocks one Plus builder for a free user for the pass window, charged once', async () => {
    // Relative to the real clock: hasEntitlement() reads Date.now(), so a fixed date would make this test expire.
    const now = new Date();
    expect(await hasEntitlement('u1', 'game_build')).toBe(false);
    const first = await buyFeaturePass('u1', 'game_build', now);
    expect(first).toMatchObject({ charged: 30, balance: 10, pass: { feature: 'game_build' } });
    const again = await buyFeaturePass('u1', 'game_build', new Date(now.getTime() + 60_000));
    expect(again.charged).toBe(0);
    expect(await hasEntitlement('u1', 'game_build')).toBe(true);
    expect(await hasEntitlement('u1', 'website_build')).toBe(false);
    expect(await activePasses('u1', new Date(now.getTime() + 25 * 3600_000))).toEqual([]);
  });

  it('refuses a pass without enough credits or for an unknown feature', async () => {
    process.env.FEATURE_PASS_COST_CREDITS = '500';
    await expect(buyFeaturePass('u2', 'character_3d')).rejects.toMatchObject({ code: 'INSUFFICIENT_CREDITS', statusCode: 402 });
    await expect(buyFeaturePass('u2', 'nope' as never)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    // 3D assets are free with credits now: nothing to buy a pass for.
    await expect(buyFeaturePass('u2', 'asset_3d')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    process.env.FEATURE_PASS_ENABLED = 'false';
    await expect(buyFeaturePass('u2', 'character_3d')).rejects.toMatchObject({ code: 'PASS_DISABLED' });
    delete process.env.FEATURE_PASS_ENABLED;
    await expect(buyFeaturePass('u2', 'character_3d')).rejects.toMatchObject({ code: 'PASS_DISABLED' }); // default off
  });
});

describe('Adivery (Iranian fallback)', () => {
  const session = { id: 's' } as AdSession;
  it('is off until configured and needs the SDK reward event', async () => {
    const p = new AdiveryProvider();
    expect(p.info()).toMatchObject({ region: 'iran', enabled: false, verification: 'client' });
    process.env.ADIVERY_ENABLED = 'true';
    process.env.ADIVERY_APP_ID = 'app-123';
    expect(p.isEnabled()).toBe(true);
    expect(await p.verify(session, { event: 'closed' })).toMatchObject({ ok: false });
    expect(await p.verify(session, { event: 'rewarded' })).toMatchObject({ ok: true });
  });
});

describe('Zarinpal', () => {
  const configure = () => {
    process.env.ZARINPAL_MERCHANT_ID = 'merchant-uuid';
    process.env.ZARINPAL_CALLBACK_URL = 'https://api.example.com/api/v1/plans/callback/zarinpal';
    // Promo off so the amount is the list price whatever today's date is.
    process.env.PLUS_PROMO_ENABLED = 'false';
  };

  it('stays closed until merchant and callback are set', async () => {
    const z = new ZarinpalGateway();
    expect(z.isConfigured()).toBe(false);
    await expect(z.createCheckout({ userId: 'u1', plan: 'plus', planId: 'plus_monthly' })).rejects.toMatchObject({ code: 'PAYMENTS_COMING_SOON' });
    expect(post).not.toHaveBeenCalled();
  });

  it('requests a payment and redirects to StartPay with a signed callback', async () => {
    configure();
    post.mockResolvedValueOnce({ status: 200, data: { data: { code: 100, authority: 'A0000000000000000000000000000000001' } } });
    const s = await new ZarinpalGateway().createCheckout({ userId: 'u1', plan: 'plus', planId: 'plus_monthly' });
    expect(s.redirectUrl).toBe('https://sandbox.zarinpal.com/pg/StartPay/A0000000000000000000000000000000001');
    const [url, body] = post.mock.calls[0];
    expect(url).toBe('https://sandbox.zarinpal.com/pg/v4/payment/request.json');
    // Plus Monthly: 1,500,000 toman = 15,000,000 rial, priced on the server.
    expect(body).toMatchObject({ merchant_id: 'merchant-uuid', amount: 15_000_000, currency: 'IRR' });
    const cb = new URL(body.callback_url);
    expect(cb.searchParams.get('p')).toBe('plus_monthly');
    expect(checkCallbackSignature(cb.searchParams.get('u')!, Number(cb.searchParams.get('t')), cb.searchParams.get('s')!, Date.now(), 'plus_monthly', 15_000_000)).toBe(true);
    // the signature binds plan and amount: a cheaper amount does not verify
    expect(checkCallbackSignature(cb.searchParams.get('u')!, Number(cb.searchParams.get('t')), cb.searchParams.get('s')!, Date.now(), 'plus_monthly', 100)).toBe(false);
  });

  it('activates Plus only after a verified callback, once per authority', async () => {
    configure();
    const now = new Date();
    const t = now.getTime();
    const q = { u: 'u1', t: String(t), p: 'plus_monthly', a: '15000000', s: signCallback('u1', t, 'plus_monthly', 15_000_000), Authority: 'A0000000000000000000000000000000001', Status: 'OK' };
    expect(await new ZarinpalGateway().handleCallback({ ...q, p: 'plus_yearly' }, now)).toMatchObject({ ok: false, reason: 'bad_signature' });
    expect(await new ZarinpalGateway().handleCallback({ ...q, s: 'forged' }, now)).toMatchObject({ ok: false, reason: 'bad_signature' });
    expect(await new ZarinpalGateway().handleCallback({ ...q, Status: 'NOK' }, now)).toMatchObject({ ok: false, reason: 'canceled' });
    post.mockResolvedValueOnce({ status: 200, data: { data: { code: -50 } } });
    expect(await new ZarinpalGateway().handleCallback(q, now)).toMatchObject({ ok: false, reason: 'not_verified' });
    expect(await getUserPlan('u1')).toBe('free');
    post.mockResolvedValueOnce({ status: 200, data: { data: { code: 100, ref_id: 777 } } });
    expect(await new ZarinpalGateway().handleCallback(q, now)).toMatchObject({ ok: true, refId: '777' });
    expect(await getUserPlan('u1')).toBe('plus');
    const end = (await store.getSubscription('u1'))!.currentPeriodEnd!.getTime();
    // replay: no second verify call, no extension
    expect(await new ZarinpalGateway().handleCallback(q, now)).toMatchObject({ ok: true });
    expect(post).toHaveBeenCalledTimes(2);
    expect((await store.getSubscription('u1'))!.currentPeriodEnd!.getTime()).toBe(end);
    expect(await hasEntitlement('u1', 'website_build')).toBe(true);
  });
});
