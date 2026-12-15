/**
 * Rewarded-ad flow: nonce single use, replay, min watch time, expiry, caps,
 * provider verification (dev-mock, AdMob SSV signatures, Tapsell S2S).
 */

import { generateKeyPairSync, sign as cryptoSign } from 'crypto';
import axios from 'axios';
import { AdRewardService, hashNonce } from '../src/monetization/ads/AdRewardService';
import { AdMobSsvProvider, parseSsvQuery } from '../src/monetization/ads/admobSsv';
import { DevMockAdProvider, TapsellProvider, YektanetProvider, AdSenseH5Provider } from '../src/monetization/ads/providers';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';
import { getMonetizationConfig } from '../src/monetization/config';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const ENV = {
  ADS_REWARD_CREDITS: '5',
  ADS_DAILY_CAP_PER_USER: '3',
  ADS_MAX_STARTS_PER_DAY: '6',
  ADS_MAX_OPEN_SESSIONS: '2',
  ADS_MIN_WATCH_SECONDS: '15',
  ADS_SESSION_TTL_SECONDS: '600',
  CREDITS_DAILY_FREE: '0',
  ADMOB_SSV_ENABLED: 'true',
  ADMOB_AD_UNIT_IDS: 'ca-app-pub-123/2747237135',
  TAPSELL_S2S_ENABLED: 'true',
};
const saved: Record<string, string | undefined> = {};

const at = (base: Date, seconds: number) => new Date(base.getTime() + seconds * 1000);

describe('AdRewardService', () => {
  let store: MemoryCreditStore;
  let svc: AdRewardService;
  const t0 = new Date('2026-12-10T08:00:00Z');

  // AdMob test key pair (P-256) standing in for Google's published keys.
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const fetcher = jest.fn(async () => [{ keyId: 3335741209, pem }]);
  const admob = new AdMobSsvProvider(fetcher);

  function signedAdmobQuery(params: Record<string, string>, keyId = '3335741209', key = privateKey): string {
    const message = new URLSearchParams(params).toString();
    const sig = cryptoSign('sha256', Buffer.from(message), { key, dsaEncoding: 'der' }).toString('base64url');
    return `${message}&signature=${sig}&key_id=${keyId}`;
  }

  beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    store = new MemoryCreditStore();
    setCreditStore(store);
    svc = new AdRewardService([new DevMockAdProvider(), admob, new TapsellProvider(), new YektanetProvider(), new AdSenseH5Provider()]);
    mockedAxios.post.mockReset();
  });
  afterEach(() => {
    for (const k of Object.keys(ENV)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    setCreditStore(null);
  });

  it('issues a session with a one-time nonce stored only as a hash', async () => {
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    expect(s.nonce.length).toBeGreaterThanOrEqual(40);
    const stored = await store.getAdSession(s.sessionId);
    expect(stored!.nonceHash).toBe(hashNonce(s.nonce));
    expect(JSON.stringify(stored)).not.toContain(s.nonce);
    expect(s.customData).toBe(`${s.sessionId}.${s.nonce}`);
  });

  it('pays once for a completed dev-mock ad and rejects nonce replay', async () => {
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    const done = await svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 16));
    expect(done).toMatchObject({ status: 'completed', credited: 5, balance: 5 });
    await expect(svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 17)))
      .rejects.toMatchObject({ code: 'AD_NONCE_USED', statusCode: 409 });
    // concurrent replays of a fresh session: only one payout
    const s2 = await svc.start('u1', 'dev-mock', 'earn_credits', at(t0, 20));
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => svc.complete('u1', s2.sessionId, s2.nonce, { mockCompleted: true }, at(t0, 40))),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await store.getAccount('u1')).balance).toBe(10);
  });

  it('rejects a wrong nonce and another user’s session', async () => {
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    await expect(svc.complete('u1', s.sessionId, 'x'.repeat(43), { mockCompleted: true }, at(t0, 20)))
      .rejects.toMatchObject({ code: 'AD_NONCE_INVALID', statusCode: 403 });
    await expect(svc.complete('u2', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 20)))
      .rejects.toMatchObject({ code: 'AD_SESSION_NOT_FOUND' });
    // still usable by its owner afterwards
    await expect(svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 20))).resolves.toMatchObject({ credited: 5 });
  });

  it('enforces the minimum watch time without burning the nonce', async () => {
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    await expect(svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 5)))
      .rejects.toMatchObject({ code: 'AD_TOO_EARLY', statusCode: 425 });
    await expect(svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 15))).resolves.toMatchObject({ credited: 5 });
  });

  it('expires sessions', async () => {
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    await expect(svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 601)))
      .rejects.toMatchObject({ code: 'AD_SESSION_EXPIRED', statusCode: 410 });
    expect((await store.getAdSession(s.sessionId))!.status).toBe('expired');
  });

  it('burns the session when the provider says the ad was not watched', async () => {
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    await expect(svc.complete('u1', s.sessionId, s.nonce, {}, at(t0, 20))).rejects.toMatchObject({ code: 'AD_NOT_VERIFIED' });
    expect((await store.getAdSession(s.sessionId))!.status).toBe('rejected');
    expect((await store.getAccount('u1')).balance).toBe(0);
  });

  it('enforces the daily reward cap, open-session cap and start cap', async () => {
    let t = t0;
    for (let i = 0; i < 3; i += 1) {
      const s = await svc.start('u1', 'dev-mock', 'earn_credits', t);
      t = at(t, 20);
      await svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, t);
    }
    expect((await store.getAccount('u1')).balance).toBe(15);
    await expect(svc.start('u1', 'dev-mock', 'earn_credits', t)).rejects.toMatchObject({ code: 'AD_DAILY_CAP', statusCode: 429 });

    // open sessions: user 2 may hold at most 2 unfinished sessions
    await svc.start('u2', 'dev-mock', 'earn_credits', t0);
    await svc.start('u2', 'dev-mock', 'earn_credits', t0);
    await expect(svc.start('u2', 'dev-mock', 'earn_credits', t0)).rejects.toMatchObject({ code: 'AD_SESSION_OPEN' });

    // starts per day: abandoned sessions still count (6/day)
    let tt = t0;
    for (let i = 0; i < 6; i += 1) {
      await svc.start('u3', 'dev-mock', 'earn_credits', tt);
      tt = at(tt, 601); // previous one expired -> not "open"
    }
    await expect(svc.start('u3', 'dev-mock', 'earn_credits', tt)).rejects.toMatchObject({ code: 'AD_START_CAP' });
  });

  it('enforces the daily cap at payout under concurrency', async () => {
    process.env.ADS_MAX_OPEN_SESSIONS = '10';
    const sessions = [];
    for (let i = 0; i < 5; i += 1) sessions.push(await svc.start('u1', 'dev-mock', 'earn_credits', t0));
    const results = await Promise.allSettled(
      sessions.map((s) => svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, at(t0, 30))),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect((await store.getAccount('u1')).balance).toBe(15);
  });

  it('never enables dev-mock in production', () => {
    expect(getMonetizationConfig({ NODE_ENV: 'production', ADS_DEV_MOCK_ENABLED: 'true' }).ads.devMockEnabled).toBe(false);
    expect(getMonetizationConfig({ NODE_ENV: 'development' }).ads.devMockEnabled).toBe(true);
  });

  it('refuses disabled providers and stubs', async () => {
    await expect(svc.start('u1', 'yektanet', 'earn_credits', t0)).rejects.toMatchObject({ code: 'AD_PROVIDER_UNAVAILABLE' });
    await expect(svc.start('u1', 'adsense-h5', 'earn_credits', t0)).rejects.toMatchObject({ code: 'AD_PROVIDER_UNAVAILABLE' });
    await expect(svc.start('u1', 'nope', 'earn_credits', t0)).rejects.toMatchObject({ code: 'AD_PROVIDER_UNAVAILABLE' });
  });

  describe('AdMob SSV', () => {
    const base = (sessionId: string, nonce: string, tx = 'abc123', user = 'u1') => ({
      ad_network: '5450213213286189855',
      ad_unit: '2747237135',
      custom_data: `${sessionId}.${nonce}`,
      reward_amount: '1',
      reward_item: 'credits',
      timestamp: '1765353600000',
      transaction_id: tx,
      user_id: user,
    });

    it('parses the signed message exactly as Google defines it', () => {
      const q = signedAdmobQuery({ a: '1', b: 'x y' });
      const parsed = parseSsvQuery(q)!;
      expect(parsed.message).toBe('a=1&b=x+y');
      expect(parsed.keyId).toBe('3335741209');
      expect(parseSsvQuery('a=1&key_id=1&signature=abc')).toBeNull(); // wrong order
      expect(parseSsvQuery('signature=abc&key_id=1')).toBeNull();
    });

    it('pays for a correctly signed callback and only once per transaction', async () => {
      const s = await svc.start('u1', 'admob', 'earn_credits', t0);
      // the app cannot complete an AdMob session itself
      await expect(svc.complete('u1', s.sessionId, s.nonce, {}, at(t0, 30))).rejects.toMatchObject({ code: 'AD_SERVER_CALLBACK_ONLY' });
      const q = signedAdmobQuery(base(s.sessionId, s.nonce));
      await expect(svc.completeFromAdmobCallback(q, at(t0, 30))).resolves.toMatchObject({ credited: 5 });
      await expect(svc.completeFromAdmobCallback(q, at(t0, 31))).rejects.toMatchObject({ code: 'AD_NONCE_USED' });
      // same Google transaction_id replayed into a new session
      const s2 = await svc.start('u1', 'admob', 'earn_credits', at(t0, 40));
      const q2 = signedAdmobQuery(base(s2.sessionId, s2.nonce, 'abc123'));
      await expect(svc.completeFromAdmobCallback(q2, at(t0, 70))).rejects.toMatchObject({ code: 'AD_REPLAYED' });
      expect((await store.getAccount('u1')).balance).toBe(5);
    });

    it('rejects tampered, unknown-key, wrong-user and wrong-ad-unit callbacks', async () => {
      const s = await svc.start('u1', 'admob', 'earn_credits', t0);
      const good = signedAdmobQuery(base(s.sessionId, s.nonce));
      const tampered = good.replace('reward_amount=1', 'reward_amount=9');
      expect((await admob.verifySignature(tampered)).reason).toBe('bad_signature');
      expect((await admob.verifySignature(signedAdmobQuery(base(s.sessionId, s.nonce), '999'))).reason).toBe('unknown_key_id');
      const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;
      expect((await admob.verifySignature(signedAdmobQuery(base(s.sessionId, s.nonce), '3335741209', other))).ok).toBe(false);

      await expect(svc.completeFromAdmobCallback(signedAdmobQuery(base(s.sessionId, s.nonce, 't2', 'mallory')), at(t0, 30)))
        .rejects.toMatchObject({ code: 'AD_NOT_VERIFIED', details: { reason: 'user_mismatch' } });
      const s2 = await svc.start('u1', 'admob', 'earn_credits', at(t0, 40));
      const wrongUnit = { ...base(s2.sessionId, s2.nonce, 't3'), ad_unit: '111' };
      await expect(svc.completeFromAdmobCallback(signedAdmobQuery(wrongUnit), at(t0, 80)))
        .rejects.toMatchObject({ details: { reason: 'unknown_ad_unit' } });
      expect((await store.getAccount('u1')).balance).toBe(0);
    });
  });

  describe('Tapsell S2S', () => {
    it('pays when Tapsell validates the suggestion id, once per id', async () => {
      mockedAxios.post.mockResolvedValue({ status: 200, data: { valid: true } });
      const s = await svc.start('u1', 'tapsell', 'earn_credits', t0);
      await expect(svc.complete('u1', s.sessionId, s.nonce, { suggestionId: 'sugg-123456' }, at(t0, 20)))
        .resolves.toMatchObject({ credited: 5 });
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://api.tapsell.ir/v2/suggestions/validate-suggestion',
        { suggestionId: 'sugg-123456' },
        expect.objectContaining({ headers: { 'Content-Type': 'application/json' } }),
      );
      const s2 = await svc.start('u1', 'tapsell', 'earn_credits', at(t0, 30));
      await expect(svc.complete('u1', s2.sessionId, s2.nonce, { suggestionId: 'sugg-123456' }, at(t0, 50)))
        .rejects.toMatchObject({ code: 'AD_REPLAYED' });
    });

    it('rejects invalid ids and Tapsell "valid: false"', async () => {
      mockedAxios.post.mockResolvedValue({ status: 200, data: { valid: false } });
      const s = await svc.start('u1', 'tapsell', 'earn_credits', t0);
      await expect(svc.complete('u1', s.sessionId, s.nonce, { suggestionId: 'sugg-999999' }, at(t0, 20)))
        .rejects.toMatchObject({ details: { reason: 'not_valid' } });
      const s2 = await svc.start('u1', 'tapsell', 'earn_credits', t0);
      await expect(svc.complete('u1', s2.sessionId, s2.nonce, { suggestionId: '../../x' }, at(t0, 20)))
        .rejects.toMatchObject({ details: { reason: 'invalid_suggestion_id' } });
      expect((await store.getAccount('u1')).balance).toBe(0);
    });
  });
});
