/**
 * Telegram channel discount (owner decision 2026-12-25): link via bot deep link,
 * membership via getChatMember, one Telegram account per SINA account, 50% off
 * Plus re-checked at checkout. The Telegram Bot API is mocked (axios.post).
 */

type UserRow = { _id: string; telegramId?: string; telegramUsername?: string; abuseReviewStatus?: string; abuseFlags?: any[] };
const users = new Map<string, UserRow>();

const chain = (value: unknown) => ({ select: () => ({ lean: async () => value }), lean: async () => value });

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: {
    findById: jest.fn((id: string) => chain(users.get(String(id)) ?? null)),
    findOne: jest.fn((q: { telegramId?: string }) => chain([...users.values()].find((u) => q.telegramId && u.telegramId === q.telegramId) ?? null)),
    updateOne: jest.fn(async (q: { _id: string }, update: { $set: Partial<UserRow> }) => {
      const u = users.get(String(q._id));
      if (!u || u.telegramId) return { matchedCount: 0 };
      if ([...users.values()].some((o) => o.telegramId && o.telegramId === update.$set.telegramId)) {
        throw Object.assign(new Error('dup'), { code: 11000 });
      }
      Object.assign(u, update.$set);
      return { matchedCount: 1 };
    }),
    updateMany: jest.fn(async (q: { _id: { $in: string[] } }, update: any) => {
      for (const id of q._id.$in) {
        const u = users.get(id);
        if (u) { u.abuseFlags = [...(u.abuseFlags || []), ...update.$push.abuseFlags.$each]; u.abuseReviewStatus = 'pending'; }
      }
      return {};
    }),
  },
}));

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: false, state: 'connecting' }),
    enqueueJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

jest.mock('axios', () => {
  const post = jest.fn();
  return { __esModule: true, default: { post, get: jest.fn(), create: jest.fn(() => ({ post, get: jest.fn() })) }, post };
});

import axios from 'axios';
import request from 'supertest';
import { createApp } from '../src/app';
import { generateToken } from '../src/api/middleware/auth';
import { MemoryOtpStore, setOtpStore } from '../src/auth/otpStore';
import { getTelegramConfig, channelUrlFor } from '../src/telegram/config';
import { isChannelMember } from '../src/telegram/TelegramClient';
import { processUpdate, syncUpdates, telegramDiscountPercent, createLinkCode, checkWebhookSecret } from '../src/telegram/discount';
import { priceFor } from '../src/monetization/pricing';
import { ZarinpalGateway } from '../src/monetization/payments';
import { setClock } from '../src/monetization/clock';

const mockPost = (axios as unknown as { post: jest.Mock }).post;

const ENV = [
  'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHANNEL_ID', 'TELEGRAM_BOT_USERNAME', 'TELEGRAM_DISCOUNT_ENABLED', 'TELEGRAM_DISCOUNT_PERCENT',
  'TELEGRAM_DISCOUNT_STACKS_WITH_PROMO', 'TELEGRAM_UPDATES_MODE', 'TELEGRAM_WEBHOOK_SECRET', 'TELEGRAM_MEMBER_CACHE_SECONDS',
  'PLUS_PROMO_ENABLED', 'ZARINPAL_MERCHANT_ID', 'ZARINPAL_CALLBACK_URL',
];
const saved: Record<string, string | undefined> = {};

/** Telegram fake: membership per Telegram user id, pending updates for getUpdates, sent messages. */
let members: Record<string, string>;
let pending: any[];
let sent: Array<{ chat_id: unknown; text: string }>;
let zarinpalRequests: any[];

function installTelegramFake() {
  mockPost.mockReset().mockImplementation(async (url: string, body: any) => {
    if (url.includes('zarinpal')) {
      zarinpalRequests.push(body);
      return { status: 200, data: { data: { code: 100, authority: 'A0000000000000000000000000000000001' } } };
    }
    const method = url.split('/').pop();
    if (!url.includes('/botTEST-TOKEN/')) return { status: 401, data: { ok: false, error_code: 401, description: 'Unauthorized' } };
    switch (method) {
      case 'getMe': return { status: 200, data: { ok: true, result: { id: 1, is_bot: true, username: 'SinaStudioBot' } } };
      case 'getUpdates': {
        const offset = body.offset || 0;
        return { status: 200, data: { ok: true, result: pending.filter((u) => u.update_id >= offset) } };
      }
      case 'getChatMember': {
        expect(body.chat_id).toBe('@Sina_studio_AI');
        const status = members[String(body.user_id)];
        if (!status) return { status: 400, data: { ok: false, error_code: 400, description: 'Bad Request: user not found' } };
        return { status: 200, data: { ok: true, result: { status, user: { id: body.user_id } } } };
      }
      case 'sendMessage': sent.push(body); return { status: 200, data: { ok: true, result: {} } };
      default: return { status: 404, data: { ok: false, error_code: 404, description: 'Not Found' } };
    }
  });
}

const startMsg = (updateId: number, tgId: number, text: string) => ({
  update_id: updateId,
  message: { message_id: updateId, from: { id: tgId, is_bot: false, username: `u${tgId}` }, chat: { id: tgId, type: 'private' }, text },
});

const tokenFor = (id: string) => generateToken(id, `${id}@example.com`, 'user');

beforeEach(() => {
  for (const k of ENV) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.TELEGRAM_BOT_TOKEN = 'TEST-TOKEN';
  process.env.TELEGRAM_CHANNEL_ID = '@Sina_studio_AI';
  process.env.TELEGRAM_MEMBER_CACHE_SECONDS = '0';
  users.clear();
  users.set('u1', { _id: 'u1' });
  users.set('u2', { _id: 'u2' });
  members = {};
  pending = [];
  sent = [];
  zarinpalRequests = [];
  setOtpStore(new MemoryOtpStore());
  installTelegramFake();
});

afterEach(() => {
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  setClock(null);
});

describe('config / feature flag', () => {
  it('is off when the token or the channel is missing', async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect(getTelegramConfig().enabled).toBe(false);
    const app = createApp();
    const cfg = await request(app).get('/api/v1/telegram/config');
    expect(cfg.body.data).toEqual({ enabled: false, discountPercent: 0, channelUrl: '' });
    const st = await request(app).get('/api/v1/telegram/status').set('Authorization', `Bearer ${tokenFor('u1')}`);
    expect(st.status).toBe(503);
    expect(st.body.error.code).toBe('TELEGRAM_DISABLED');
    expect(await telegramDiscountPercent('u1')).toBe(0);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('defaults: 50%, channel link from @username, poll mode, no stacking', () => {
    const cfg = getTelegramConfig();
    expect(cfg).toMatchObject({ enabled: true, discountPercent: 50, channelUrl: 'https://t.me/Sina_studio_AI', updatesMode: 'poll', stacksWithPromo: false });
    expect(channelUrlFor('-1001234567890')).toBe('');
  });

  it('webhook mode needs a secret of at least 16 characters', () => {
    process.env.TELEGRAM_UPDATES_MODE = 'webhook';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'short';
    expect(getTelegramConfig().updatesMode).toBe('poll');
    process.env.TELEGRAM_WEBHOOK_SECRET = 'a-long-random-webhook-secret';
    expect(getTelegramConfig().updatesMode).toBe('webhook');
    expect(checkWebhookSecret('a-long-random-webhook-secret')).toBe(true);
    expect(checkWebhookSecret('wrong-secret-of-same-size!!!')).toBe(false);
    expect(checkWebhookSecret(undefined)).toBe(false);
  });
});

describe('membership statuses', () => {
  it('counts member, administrator, creator and restricted+is_member', () => {
    expect(isChannelMember({ status: 'member' })).toBe(true);
    expect(isChannelMember({ status: 'administrator' })).toBe(true);
    expect(isChannelMember({ status: 'creator' })).toBe(true);
    expect(isChannelMember({ status: 'restricted', is_member: true })).toBe(true);
    expect(isChannelMember({ status: 'restricted', is_member: false })).toBe(false);
    expect(isChannelMember({ status: 'left' })).toBe(false);
    expect(isChannelMember({ status: 'kicked' })).toBe(false);
    expect(isChannelMember(null)).toBe(false);
  });
});

describe('linking', () => {
  it('links through the deep link (poll mode), then reports the discount', async () => {
    const app = createApp();
    const auth = `Bearer ${tokenFor('u1')}`;
    const link = await request(app).post('/api/v1/telegram/link').set('Authorization', auth);
    expect(link.status).toBe(200);
    const { code, deepLink } = link.body.data;
    expect(deepLink).toBe(`https://t.me/SinaStudioBot?start=${code}`);
    expect(code).toMatch(/^[A-Za-z0-9_-]{8,64}$/);

    // Not linked yet.
    let st = await request(app).get('/api/v1/telegram/status').set('Authorization', auth);
    expect(st.body.data).toMatchObject({ enabled: true, linked: false, eligible: false });

    // The user presses Start in the bot but has not joined the channel yet.
    pending.push(startMsg(10, 777, `/start ${code}`));
    st = await request(app).get('/api/v1/telegram/status').set('Authorization', auth);
    expect(st.body.data).toMatchObject({ linked: true, member: false, eligible: false, discountPercent: 50 });
    expect(users.get('u1')!.telegramId).toBe('777');
    expect(sent[0].text).toContain('Join the channel');

    // Joins the channel: discount on, discounted prices returned.
    members['777'] = 'member';
    st = await request(app).get('/api/v1/telegram/status').set('Authorization', auth);
    expect(st.body.data).toMatchObject({ linked: true, member: true, eligible: true });
    expect(st.body.data.prices).toHaveLength(3);
    // getUpdates offset moved past the handled update: no second reply.
    expect(sent).toHaveLength(1);
  });

  it('a code works once and only for the account that asked for it', async () => {
    const { code } = await createLinkCode('u1');
    expect(await processUpdate(startMsg(1, 555, `/start ${code}`))).toBe('linked');
    expect(await processUpdate(startMsg(2, 556, `/start ${code}`))).toBe('bad_code');
    expect(await processUpdate(startMsg(3, 556, '/start nope-not-a-code'))).toBe('bad_code');
    expect(await processUpdate(startMsg(4, 556, '/start'))).toBe('no_code');
    expect(await processUpdate(startMsg(5, 556, 'hello'))).toBe('ignored');
  });

  it('one Telegram account -> one SINA account (second account refused and flagged)', async () => {
    const a = await createLinkCode('u1');
    expect(await processUpdate(startMsg(1, 900, `/start ${a.code}`))).toBe('linked');
    const b = await createLinkCode('u2');
    expect(await processUpdate(startMsg(2, 900, `/start ${b.code}`))).toBe('telegram_in_use');
    expect(users.get('u2')!.telegramId).toBeUndefined();
    expect(users.get('u2')!.abuseFlags?.[0]).toMatchObject({ reason: 'shared_telegram', relatedUserIds: ['u2', 'u1'] });
    expect(users.get('u1')!.abuseReviewStatus).toBe('pending');
  });

  it('one SINA account -> one Telegram account', async () => {
    const a = await createLinkCode('u1');
    expect(await processUpdate(startMsg(1, 901, `/start ${a.code}`))).toBe('linked');
    const b = await createLinkCode('u1');
    expect(await processUpdate(startMsg(2, 902, `/start ${b.code}`))).toBe('account_has_other_telegram');
    expect(users.get('u1')!.telegramId).toBe('901');
  });

  it('ignores group chats, bots and forged webhooks', async () => {
    const { code } = await createLinkCode('u1');
    const group = startMsg(1, 903, `/start ${code}`);
    group.message.chat.type = 'supergroup';
    expect(await processUpdate(group)).toBe('ignored');
    const bot = startMsg(2, 904, `/start ${code}`);
    (bot.message.from as any).is_bot = true;
    expect(await processUpdate(bot)).toBe('ignored');

    process.env.TELEGRAM_UPDATES_MODE = 'webhook';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'a-long-random-webhook-secret';
    const app = createApp();
    const forged = await request(app).post('/api/v1/telegram/webhook').send(startMsg(3, 905, `/start ${code}`));
    expect(forged.status).toBe(404);
    expect(users.get('u1')!.telegramId).toBeUndefined();
    const real = await request(app).post('/api/v1/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token', 'a-long-random-webhook-secret').send(startMsg(4, 905, `/start ${code}`));
    expect(real.status).toBe(200);
    expect(users.get('u1')!.telegramId).toBe('905');
    // Webhook mode never calls getUpdates.
    expect(await syncUpdates()).toBe(0);
  });
});

describe('discount at purchase time', () => {
  it('re-checks membership live: leaving the channel removes the discount', async () => {
    users.get('u1')!.telegramId = '777';
    members['777'] = 'member';
    expect(await telegramDiscountPercent('u1')).toBe(50);
    members['777'] = 'left';
    expect(await telegramDiscountPercent('u1')).toBe(0);
    delete members['777']; // "user not found"
    expect(await telegramDiscountPercent('u1')).toBe(0);
  });

  it('fails closed when Telegram is unreachable, and for confirmed abusers', async () => {
    users.get('u1')!.telegramId = '777';
    members['777'] = 'member';
    process.env.TELEGRAM_BOT_TOKEN = 'WRONG';
    expect(await telegramDiscountPercent('u1')).toBe(0);
    process.env.TELEGRAM_BOT_TOKEN = 'TEST-TOKEN';
    users.get('u1')!.abuseReviewStatus = 'confirmed';
    expect(await telegramDiscountPercent('u1')).toBe(0);
  });

  it('priceFor: the larger discount applies by default; stacking is opt-in', () => {
    process.env.PLUS_PROMO_ENABLED = 'false';
    const now = new Date('2026-12-25T12:00:00Z');
    expect(priceFor('plus_monthly', 'IRT', now, process.env, 50)).toMatchObject({ amount: 750_000, original: 1_500_000, discounted: true, memberDiscountPercent: 50 });
    expect(priceFor('plus_monthly', 'IRT', now, process.env, 0)).toEqual({ currency: 'IRT', amount: 1_500_000, original: 1_500_000, discounted: false });
    process.env.PLUS_PROMO_ENABLED = 'true'; // New Year promo, 50%, active on this date
    expect(priceFor('plus_monthly', 'IRT', now, process.env, 50).amount).toBe(750_000);
    process.env.TELEGRAM_DISCOUNT_STACKS_WITH_PROMO = 'true';
    expect(priceFor('plus_monthly', 'IRT', now, process.env, 50).amount).toBe(375_000);
    // Out-of-range values are ignored.
    process.env.PLUS_PROMO_ENABLED = 'false';
    expect(priceFor('plus_monthly', 'USD', now, process.env, 95).amount).toBe(2_000);
  });

  it('checkout sends the discounted amount to the gateway (signed into the callback)', async () => {
    process.env.PLUS_PROMO_ENABLED = 'false';
    process.env.ZARINPAL_MERCHANT_ID = '00000000-0000-0000-0000-000000000000';
    process.env.ZARINPAL_CALLBACK_URL = 'https://api.example.com/api/v1/plans/callback/zarinpal';
    users.get('u1')!.telegramId = '777';
    members['777'] = 'member';
    const app = createApp();
    const res = await request(app).post('/api/v1/plans/checkout').set('Authorization', `Bearer ${tokenFor('u1')}`).send({ gateway: 'zarinpal', planId: 'plus_monthly' });
    expect(res.status).toBe(200);
    expect(zarinpalRequests[0].amount).toBe(7_500_000); // 750,000 toman in rial
    expect(new URL(zarinpalRequests[0].callback_url).searchParams.get('a')).toBe('7500000');

    members['777'] = 'left';
    await request(app).post('/api/v1/plans/checkout').set('Authorization', `Bearer ${tokenFor('u1')}`).send({ gateway: 'zarinpal', planId: 'plus_monthly' });
    expect(zarinpalRequests[1].amount).toBe(15_000_000);
    expect(new ZarinpalGateway().isConfigured()).toBe(true);
  });
});
