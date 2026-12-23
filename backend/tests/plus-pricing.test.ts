/**
 * SINA Plus plans: prices (owner-decided), the New Year promo window, currency
 * by locale, server-authoritative monthly quotas with FA/EN refusals, monthly
 * reset, refunds, and the Plus-only Android export.
 *
 * Every date here comes from an injected clock (setClock) or explicit env
 * windows, never from "today", so these tests cannot expire.
 */

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn(), findOne: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn() },
}));

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: false, state: 'connecting' }),
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => true),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { generateToken } from '../src/api/middleware/auth';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';
import { setClock } from '../src/monetization/clock';
import {
  PLUS_PLAN_IDS,
  PlusPlanId,
  QUOTA_METRICS,
  QuotaMetric,
  currencyForLocale,
  getPlans,
  priceFor,
  promoActive,
  parseCurrencyChoice,
  pricingView,
  tomanToRial,
} from '../src/monetization/pricing';
import { QuotaExceededError, billingMonth, consumeQuota, metricForJobType, usageView } from '../src/monetization/quota';
import { beforeJobCreate, refundJob } from '../src/monetization/jobBilling';
import { MockGateway } from '../src/monetization/payments';

const ENV_KEYS = [
  'PLUS_PROMO_ENABLED',
  'PLUS_PROMO_PERCENT',
  'PLUS_PROMO_START',
  'PLUS_PROMO_END',
  'PLUS_PLANS_JSON',
  'PLUS_GATING_ENABLED',
  'CREDITS_ENFORCEMENT_ENABLED',
  'CREDITS_DAILY_FREE',
  'PAYMENTS_MOCK_ENABLED',
];
const saved: Record<string, string | undefined> = {};

// Fixed instants (UTC). Inside the default promo window: 1 Jan 2027 and Nowruz 2027.
const NEW_YEAR = new Date(Date.UTC(2027, 0, 1, 12));
const NOWRUZ = new Date(Date.UTC(2027, 2, 21, 12));
// Default window bounds: 2026-12-20 00:00 and 2027-04-03 00:00 Tehran (+03:30).
const PROMO_START = new Date(Date.UTC(2026, 11, 19, 20, 30));
const PROMO_END = new Date(Date.UTC(2027, 3, 2, 20, 30));
const OUTSIDE = new Date(Date.UTC(2027, 5, 15, 12));

const token = (id: string, role = 'user') => generateToken(id, `${id}@example.com`, role);
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

let store: MemoryCreditStore;
let clock: Date;

beforeEach(() => {
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  store = new MemoryCreditStore();
  setCreditStore(store);
  clock = new Date(OUTSIDE);
  setClock(() => clock);
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  setClock(null);
  setCreditStore(null);
});

function subscribe(userId: string, planId: PlusPlanId, start: Date): void {
  const months = getPlans()[planId].months;
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + months);
  store.setSubscriptionForTest({ userId, plan: 'plus', planId, status: 'active', periodStart: start, currentPeriodEnd: end, updatedAt: start });
}

describe('plan prices (owner-decided)', () => {
  it('has the three plans with integer minor-unit prices in USD cents and toman', () => {
    const p = getPlans();
    expect(PLUS_PLAN_IDS).toEqual(['plus_monthly', 'plus_quarterly', 'plus_yearly']);
    expect([p.plus_monthly.priceUsdCents, p.plus_quarterly.priceUsdCents, p.plus_yearly.priceUsdCents]).toEqual([2000, 5000, 10000]);
    expect([p.plus_monthly.priceToman, p.plus_quarterly.priceToman, p.plus_yearly.priceToman]).toEqual([1_500_000, 3_500_000, 7_000_000]);
    expect([p.plus_monthly.months, p.plus_quarterly.months, p.plus_yearly.months]).toEqual([1, 3, 12]);
    for (const id of PLUS_PLAN_IDS) {
      expect(Number.isInteger(p[id].priceUsdCents)).toBe(true);
      expect(Number.isInteger(p[id].priceToman)).toBe(true);
    }
    expect(tomanToRial(1_500_000)).toBe(15_000_000);
  });

  it('has the per-month quotas from the owner, plus the proposed media quotas', () => {
    const p = getPlans();
    expect(p.plus_monthly.quotas).toEqual({ websites: 2, games: 1, website_exports: 1, game_exports: 1, apk_exports: 1, characters_3d: 1, images: 100, music: 30, tts_minutes: 60, assets_3d: 10, storyboards: 5 });
    expect(p.plus_quarterly.quotas).toEqual({ websites: 5, games: 3, website_exports: 2, game_exports: 2, apk_exports: 2, characters_3d: 3, images: 300, music: 90, tts_minutes: 180, assets_3d: 30, storyboards: 15 });
    expect(p.plus_yearly.quotas).toEqual({ websites: 10, games: 5, website_exports: 5, game_exports: 5, apk_exports: 5, characters_3d: 5, images: 1000, music: 300, tts_minutes: 600, assets_3d: 100, storyboards: 50 });
  });

  it('takes a partial operator override and ignores invalid values', () => {
    process.env.PLUS_PLANS_JSON = JSON.stringify({ plus_monthly: { quotas: { images: 120, music: -3 } }, nope: { priceToman: 1 } });
    const p = getPlans();
    expect(p.plus_monthly.quotas.images).toBe(120);
    expect(p.plus_monthly.quotas.music).toBe(30);
    process.env.PLUS_PLANS_JSON = '{broken';
    expect(getPlans().plus_monthly.quotas.images).toBe(100);
  });
});

describe('New Year promo window (injected clock)', () => {
  it('is 50% off on New Year and Nowruz with the default window', () => {
    for (const at of [NEW_YEAR, NOWRUZ]) {
      expect(promoActive(at)).toBe(true);
      expect(PLUS_PLAN_IDS.map((id) => priceFor(id, 'USD', at).amount)).toEqual([1000, 2500, 5000]);
      expect(PLUS_PLAN_IDS.map((id) => priceFor(id, 'IRT', at).amount)).toEqual([750_000, 1_750_000, 3_500_000]);
      expect(priceFor('plus_yearly', 'IRT', at)).toEqual({ currency: 'IRT', amount: 3_500_000, original: 7_000_000, discounted: true });
    }
  });

  it('starts at the window start (inclusive) and expires at the window end (exclusive)', () => {
    expect(promoActive(new Date(PROMO_START.getTime() - 1))).toBe(false);
    expect(promoActive(PROMO_START)).toBe(true);
    expect(promoActive(new Date(PROMO_END.getTime() - 1))).toBe(true);
    expect(promoActive(PROMO_END)).toBe(false);
    expect(priceFor('plus_monthly', 'USD', PROMO_END)).toEqual({ currency: 'USD', amount: 2000, original: 2000, discounted: false });
    expect(priceFor('plus_monthly', 'IRT', OUTSIDE).amount).toBe(1_500_000);
  });

  it('can be switched off, moved and re-sized from the environment', () => {
    process.env.PLUS_PROMO_ENABLED = 'false';
    expect(promoActive(NEW_YEAR)).toBe(false);
    expect(priceFor('plus_quarterly', 'USD', NEW_YEAR).amount).toBe(5000);
    process.env.PLUS_PROMO_ENABLED = 'true';
    process.env.PLUS_PROMO_START = new Date(OUTSIDE.getTime() - 3600_000).toISOString();
    process.env.PLUS_PROMO_END = new Date(OUTSIDE.getTime() + 3600_000).toISOString();
    process.env.PLUS_PROMO_PERCENT = '20';
    expect(promoActive(NEW_YEAR)).toBe(false);
    expect(priceFor('plus_monthly', 'USD', OUTSIDE).amount).toBe(1600);
    expect(promoActive(new Date(OUTSIDE.getTime() + 3600_000))).toBe(false);
  });

  it('serves /plans/pricing from the injected clock, currency by locale', async () => {
    const app = createApp();
    clock = new Date(NEW_YEAR);
    const fa = await request(app).get('/api/v1/plans/pricing?locale=fa');
    expect(fa.status).toBe(200);
    expect(fa.body.data.currency).toBe('IRT');
    expect(fa.body.data.promo.active).toBe(true);
    expect(fa.body.data.promo.label.fa).toBe('تخفیف ۵۰٪ سال نو');
    expect(fa.body.data.promo.label.en).toBe('New Year 50% off');
    expect(fa.body.data.plans.map((p: any) => [p.price.original, p.price.amount])).toEqual([[1_500_000, 750_000], [3_500_000, 1_750_000], [7_000_000, 3_500_000]]);
    const en = await request(app).get('/api/v1/plans/pricing').set('Accept-Language', 'en-US,en;q=0.9');
    expect(en.body.data.currency).toBe('USD');
    expect(en.body.data.plans.map((p: any) => p.price.amount)).toEqual([1000, 2500, 5000]);
    expect(en.body.data.plusOnly).toEqual(['website_build', 'game_build', 'character_3d']);
    clock = new Date(OUTSIDE);
    const later = await request(app).get('/api/v1/plans/pricing?locale=en');
    expect(later.body.data.promo.active).toBe(false);
    expect(later.body.data.plans.map((p: any) => p.price.amount)).toEqual([2000, 5000, 10000]);
  });

  it('picks toman only for Persian', () => {
    expect(currencyForLocale('fa')).toBe('IRT');
    expect(currencyForLocale('fa-IR')).toBe('IRT');
    expect(currencyForLocale('en')).toBe('USD');
    expect(currencyForLocale('de-DE')).toBe('USD');
    expect(currencyForLocale(undefined)).toBe('USD');
    expect(pricingView(OUTSIDE, 'fa').plans[0].prices.USD.amount).toBe(2000);
  });

  it('lets every visitor pick Iran (toman) or International (USD), whatever the language', async () => {
    expect(parseCurrencyChoice('iran', undefined)).toBe('IRT');
    expect(parseCurrencyChoice('international', undefined)).toBe('USD');
    expect(parseCurrencyChoice('INTL', 'IRT')).toBe('USD');
    expect(parseCurrencyChoice(undefined, 'irr')).toBe('IRT');
    expect(parseCurrencyChoice('mars', 'EUR')).toBeNull();
    const app = createApp();
    clock = new Date(NEW_YEAR);
    const faIntl = await request(app).get('/api/v1/plans/pricing?locale=fa&region=international');
    expect(faIntl.body.data.currency).toBe('USD');
    expect(faIntl.body.data.region).toBe('international');
    expect(faIntl.body.data.plans.map((p: any) => [p.price.original, p.price.amount])).toEqual([[2000, 1000], [5000, 2500], [10000, 5000]]);
    const enIran = await request(app).get('/api/v1/plans/pricing?locale=en&region=iran');
    expect(enIran.body.data.currency).toBe('IRT');
    expect(enIran.body.data.region).toBe('iran');
    expect(enIran.body.data.plans.map((p: any) => p.price.amount)).toEqual([750_000, 1_750_000, 3_500_000]);
    const byCurrency = await request(app).get('/api/v1/plans/pricing?locale=en&currency=IRT');
    expect(byCurrency.body.data.currency).toBe('IRT');
    const bogus = await request(app).get('/api/v1/plans/pricing?locale=fa&region=mars');
    expect(bogus.body.data.currency).toBe('IRT');
    expect(enIran.body.data.free).toEqual({ dailyCredits: 20, balanceCap: 100 });
  });
});

describe('monthly quotas (server-authoritative)', () => {
  beforeEach(() => {
    process.env.PLUS_GATING_ENABLED = 'true';
  });

  it.each(PLUS_PLAN_IDS)('%s: every metric stops at its monthly limit with a FA/EN 403', async (planId) => {
    const start = new Date(Date.UTC(2027, 4, 10));
    clock = new Date(Date.UTC(2027, 4, 12));
    subscribe('q-user', planId, start);
    const quotas = getPlans()[planId].quotas;
    for (const metric of QUOTA_METRICS) {
      const limit = quotas[metric];
      // Fill the quota in one call, then one more unit is refused.
      expect(await consumeQuota('q-user', metric, limit, `fill:${planId}:${metric}`)).toBe(true);
      let err: unknown;
      try {
        await consumeQuota('q-user', metric, 1, `over:${planId}:${metric}`);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(QuotaExceededError);
      const q = err as QuotaExceededError;
      expect(q.statusCode).toBe(403);
      expect(q.code).toBe('QUOTA_EXCEEDED');
      const d = q.details as any;
      expect(d).toMatchObject({ metric, limit, used: limit, planId });
      expect(d.messages.fa).toMatch(/سهمیه/);
      expect(d.messages.en).toMatch(/this month's/);
    }
  });

  it('resets every billing month, also on quarterly and yearly plans', async () => {
    const start = new Date(Date.UTC(2027, 0, 31, 9));
    subscribe('r-user', 'plus_quarterly', start);
    clock = new Date(Date.UTC(2027, 1, 5));
    for (let i = 0; i < 3; i += 1) await consumeQuota('r-user', 'games', 1, `g1-${i}`);
    await expect(consumeQuota('r-user', 'games', 1, 'g1-x')).rejects.toBeInstanceOf(QuotaExceededError);
    // Billing month 2 starts on the anchor day (clamped to 28 Feb): quota refilled.
    clock = new Date(Date.UTC(2027, 1, 28, 10));
    expect(await consumeQuota('r-user', 'games', 1, 'g2-0')).toBe(true);
    const m = billingMonth(start, clock);
    expect(m.start.toISOString()).toBe(new Date(Date.UTC(2027, 1, 28, 9)).toISOString());
    expect(m.end.toISOString()).toBe(new Date(Date.UTC(2027, 2, 31, 9)).toISOString());
    const usage = await usageView('r-user');
    expect(usage.metrics.find((x) => x.metric === 'games')).toEqual({ metric: 'games', used: 1, limit: 3 });
  });

  it('counts a Plus job against its quota instead of credits, and gives it back on refund', async () => {
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    process.env.CREDITS_DAILY_FREE = '20';
    subscribe('j-user', 'plus_monthly', new Date(Date.UTC(2027, 4, 1)));
    clock = new Date(Date.UTC(2027, 4, 2));
    expect(await beforeJobCreate({ userId: 'j-user', jobType: 'website_build', jobId: 'w1' })).toEqual({ charged: 0 });
    expect(await beforeJobCreate({ userId: 'j-user', jobType: 'website_build', jobId: 'w2' })).toEqual({ charged: 0 });
    await expect(beforeJobCreate({ userId: 'j-user', jobType: 'website_build', jobId: 'w3' })).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED', statusCode: 403 });
    // the same job id is never counted twice
    expect(await beforeJobCreate({ userId: 'j-user', jobType: 'website_build', jobId: 'w2' })).toEqual({ charged: 0 });
    await refundJob('w2', 'failed');
    expect(await beforeJobCreate({ userId: 'j-user', jobType: 'website_build', jobId: 'w4' })).toEqual({ charged: 0 });
    expect((await store.getAccount('j-user')).balance).toBe(0);
  });

  it('maps job types to quotas (TTS counts minutes, video is a storyboard)', () => {
    const map: Record<string, QuotaMetric | null> = {
      website_build: 'websites',
      game_build: 'games',
      game_3d_build: 'games',
      game_edit: null,
      character_generation: 'characters_3d',
      asset_3d_generation: 'assets_3d',
      image_generation: 'images',
      audio_generation: 'music',
      text_to_speech: 'tts_minutes',
      video_generation: 'storyboards',
      text_generation: null,
    };
    for (const [job, metric] of Object.entries(map)) expect(metricForJobType(job)).toBe(metric);
  });

  it('does not limit admins, free users, or anyone while gating is off', async () => {
    subscribe('a-user', 'plus_monthly', new Date(Date.UTC(2027, 4, 1)));
    clock = new Date(Date.UTC(2027, 4, 2));
    for (let i = 0; i < 5; i += 1) expect(await consumeQuota('a-user', 'games', 1, `adm-${i}`, 'admin')).toBe(false);
    expect(await consumeQuota('free-user', 'games', 1, 'free-1')).toBe(false);
    process.env.PLUS_GATING_ENABLED = 'false';
    for (let i = 0; i < 5; i += 1) expect(await consumeQuota('a-user', 'games', 1, `off-${i}`)).toBe(false);
  });

  it('stops counting when the subscription has ended', async () => {
    subscribe('e-user', 'plus_monthly', new Date(Date.UTC(2027, 4, 1)));
    clock = new Date(Date.UTC(2027, 5, 1, 0, 0, 1));
    expect(await consumeQuota('e-user', 'games', 1, 'late')).toBe(false);
  });

  it('reports usage on /plans/usage', async () => {
    subscribe('u-route', 'plus_yearly', new Date(Date.UTC(2027, 4, 1)));
    clock = new Date(Date.UTC(2027, 4, 3));
    await consumeQuota('u-route', 'images', 7, 'img-batch');
    const res = await request(createApp()).get('/api/v1/plans/usage').set(auth(token('u-route')));
    expect(res.status).toBe(200);
    expect(res.body.data.planId).toBe('plus_yearly');
    expect(res.body.data.metrics.find((m: any) => m.metric === 'images')).toEqual({ metric: 'images', used: 7, limit: 1000 });
    expect((await request(createApp()).get('/api/v1/plans/usage')).status).toBe(401);
  });
});

describe('Plus-only features', () => {
  it('refuses Android (APK) export without Plus: 402 with FA/EN messages', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    const res = await request(createApp()).post('/api/v1/game/job-1/export/android').set(auth(token('free-apk')));
    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('PLUS_REQUIRED');
    expect(res.body.error.details.feature).toBe('apk_export');
    expect(res.body.error.details.messages.fa).toMatch(/SINA Plus/);
    expect(res.body.error.details.messages.en).toMatch(/SINA Plus/);
  });

  it('lists website, game, 3D character and APK export as Plus entitlements; 3D assets are free; no credit pass for APK', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    const me = await request(createApp()).get('/api/v1/plans/me').set(auth(token('free-ent')));
    expect(me.body.data.entitlements).toMatchObject({ apk_export: false, website_build: false, game_build: false, character_3d: false, asset_3d: true });
    // Passes are off by default (owner rule 2026-12-23) ...
    const off = await request(createApp()).post('/api/v1/plans/pass').set(auth(token('free-ent'))).send({ feature: 'website_build' });
    expect(off.status).toBe(403);
    expect(off.body.error.code).toBe('PASS_DISABLED');
    // ... and even when an operator turns them on, never for the APK export.
    const saved = process.env.FEATURE_PASS_ENABLED;
    process.env.FEATURE_PASS_ENABLED = 'true';
    try {
      const pass = await request(createApp()).post('/api/v1/plans/pass').set(auth(token('free-ent'))).send({ feature: 'apk_export' });
      expect(pass.status).toBe(400);
    } finally {
      if (saved === undefined) delete process.env.FEATURE_PASS_ENABLED;
      else process.env.FEATURE_PASS_ENABLED = saved;
    }
  });
});

describe('checkout prices on the server per plan', () => {
  it('mock gateway activates the chosen plan for its full period', async () => {
    process.env.PAYMENTS_MOCK_ENABLED = 'true';
    clock = new Date(Date.UTC(2027, 6, 1));
    const app = createApp();
    const t = token('buyer');
    expect((await request(app).post('/api/v1/plans/checkout').set(auth(t)).send({ gateway: 'mock', planId: 'plus_forever' })).status).toBe(400);
    const co = await request(app).post('/api/v1/plans/checkout').set(auth(t)).send({ gateway: 'mock', planId: 'plus_quarterly' });
    expect(co.status).toBe(200);
    const ok = await request(app).post('/api/v1/plans/checkout/mock/confirm').set(auth(t)).send({ reference: co.body.data.reference });
    expect(ok.status).toBe(200);
    expect(ok.body.data.planId).toBe('plus_quarterly');
    const sub = (await store.getSubscription('buyer'))!;
    expect(sub.planId).toBe('plus_quarterly');
    expect(new Date(sub.currentPeriodEnd!).toISOString()).toBe(new Date(Date.UTC(2027, 9, 1)).toISOString());
  });

  it('mock gateway refuses an unknown plan', async () => {
    process.env.PAYMENTS_MOCK_ENABLED = 'true';
    await expect(new MockGateway().createCheckout({ userId: 'x', plan: 'plus', planId: 'nope' as PlusPlanId })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
