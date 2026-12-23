import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleWaitlist, validate, _resetMemory } from '../lib/waitlist.js';
import { renderWelcome, sendWelcome } from '../lib/welcomeEmail.js';

const env = { MONGODB_URI: 'mongodb+srv://example', WAITLIST_IP_SALT: 'salt' };
let ip = 1;
const req = (body, headers = {}) => new Request('https://sina.example/api/waitlist', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'cf-connecting-ip': `203.0.113.${ip++}`, ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

function fakeStore() {
  const rows = new Map();
  const hits = [];
  const s = {
    rows, hits, closed: 0, welcome: [],
    countHits: async (h, since) => hits.filter((x) => x.ipHash === h && x.at >= since).length,
    addHit: async (ipHash, at) => { hits.push({ ipHash, at }); },
    upsert: async (e) => { if (rows.has(e.email)) return { created: false }; rows.set(e.email, e); return { created: true }; },
    markWelcome: async (email, w) => { s.welcome.push([email, w]); },
    close: async () => { s.closed += 1; },
  };
  return s;
}

let store; let sent;
const deps = () => ({ openStore: async () => store, sendWelcome: async (_e, entry) => { sent.push(entry); return { sent: true, provider: 'test' }; } });
beforeEach(() => { store = fakeStore(); sent = []; _resetMemory(); });

test('stores email + locale + source + consent, hashes the IP, sends one welcome email', async () => {
  const res = await handleWaitlist(req({ email: ' Neda@Example.com ', consent: true, locale: 'fa', source: 'hero' }), env, deps());
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { success: true, data: { joined: true } });
  const row = store.rows.get('neda@example.com');
  assert.equal(row.locale, 'fa');
  assert.equal(row.source, 'hero');
  assert.equal(row.consent.accepted, true);
  assert.match(row.ipHash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(row).includes('203.0.113'));
  assert.equal(sent.length, 1);
  assert.equal(store.welcome[0][1].sent, true);
  assert.equal(store.closed, 1);
});

test('dedupes by email: a second sign-up answers 201 but sends no second email', async () => {
  await handleWaitlist(req({ email: 'a@b.co', consent: true }), env, deps());
  const res = await handleWaitlist(req({ email: 'A@B.co', consent: true }), env, deps());
  assert.equal(res.status, 201);
  assert.equal(store.rows.size, 1);
  assert.equal(sent.length, 1);
});

test('validates: email, consent, locale, source, unknown fields, JSON, method', async () => {
  for (const body of [{ email: 'x', consent: true }, { email: 'a@b.co' }, { email: 'a@b.co', consent: 'yes' }, { email: 'a@b.co', consent: true, locale: 'de' },
    { email: 'a@b.co', consent: true, source: 'spam' }, { email: 'a@b.co', consent: true, name: 'x' }, '{bad', '[]']) {
    const res = await handleWaitlist(req(body), env, deps());
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(store.rows.size, 0);
  const get = await handleWaitlist(new Request('https://x/api/waitlist'), env, deps());
  assert.equal(get.status, 405);
  assert.equal(validate({ email: 'A@b.co', consent: true }).value.locale, 'en');
});

test('honeypot: same answer, nothing stored, no database touched', async () => {
  let opened = false;
  const res = await handleWaitlist(req({ email: 'bot@x.co', consent: true, website: 'http://spam' }), env, { ...deps(), openStore: async () => { opened = true; return store; } });
  assert.equal(res.status, 201);
  assert.equal(opened, false);
});

test('rate limit per IP: 6th try in 15 minutes is 429', async () => {
  const codes = [];
  for (let i = 0; i < 7; i += 1) codes.push((await handleWaitlist(req({ email: `u${i}@x.co`, consent: true }, { 'cf-connecting-ip': '198.51.100.7' }), env, deps())).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429, 429]);
});

test('rate limit also counts hits stored in the database (other isolates)', async () => {
  const d = deps();
  for (let i = 0; i < 5; i += 1) await handleWaitlist(req({ email: `v${i}@x.co`, consent: true }, { 'cf-connecting-ip': '198.51.100.9' }), env, d);
  _resetMemory();
  const res = await handleWaitlist(req({ email: 'w@x.co', consent: true }, { 'cf-connecting-ip': '198.51.100.9' }), env, d);
  assert.equal(res.status, 429);
});

test('503 when MongoDB is not configured or unreachable; never leaks the error', async () => {
  const notOpen = await handleWaitlist(req({ email: 'a@b.co', consent: true }), {}, deps());
  assert.equal(notOpen.status, 503);
  assert.equal((await notOpen.json()).error.code, 'NOT_OPEN_YET');
  const res = await handleWaitlist(req({ email: 'a@b.co', consent: true }), env, { ...deps(), openStore: async () => { throw new Error('ECONNREFUSED secret-host'); } });
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes('secret-host'));
});

test('a failed welcome email does not fail the sign-up', async () => {
  const res = await handleWaitlist(req({ email: 'c@d.co', consent: true }), env, { ...deps(), sendWelcome: async () => { throw new Error('smtp down'); } });
  assert.equal(res.status, 201);
  assert.equal(store.welcome[0][1].sent, false);
});

test('welcome email: no-op without config; Brevo and Resend payloads; FA is RTL', async () => {
  assert.deepEqual(await sendWelcome({}, { email: 'a@b.co', locale: 'en' }), { sent: false, provider: 'none', error: 'not_configured' });
  const calls = [];
  const fetchOk = async (url, init) => { calls.push([url, init]); return { ok: true, status: 201 }; };
  const base = { WELCOME_EMAIL_API_KEY: 'k', WELCOME_EMAIL_FROM: 'hello@sina.example' };
  assert.equal((await sendWelcome({ ...base, WELCOME_EMAIL_PROVIDER: 'brevo' }, { email: 'a@b.co', locale: 'fa' }, fetchOk)).sent, true);
  assert.equal(calls[0][0], 'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[0][1].headers['api-key'], 'k');
  const brevo = JSON.parse(calls[0][1].body);
  assert.deepEqual(brevo.to, [{ email: 'a@b.co' }]);
  assert.match(brevo.htmlContent, /dir="rtl"/);
  assert.match(brevo.subject, /سینا/);
  await sendWelcome({ ...base, WELCOME_EMAIL_PROVIDER: 'resend' }, { email: 'a@b.co', locale: 'en' }, fetchOk);
  assert.equal(calls[1][0], 'https://api.resend.com/emails');
  assert.equal(calls[1][1].headers.authorization, 'Bearer k');
  assert.match(JSON.parse(calls[1][1].body).from, /SINA AI STUDIO <hello@sina.example>/);
  const bad = await sendWelcome({ ...base, WELCOME_EMAIL_PROVIDER: 'resend' }, { email: 'a@b.co', locale: 'en' }, async () => ({ ok: false, status: 403 }));
  assert.deepEqual(bad, { sent: false, provider: 'resend', error: 'http_403' });
  assert.match(renderWelcome('en').html, /dir="ltr"/);
});
