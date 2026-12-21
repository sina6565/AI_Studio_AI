/**
 * Early-access waitlist — Cloudflare Pages Function logic (owner, 2026-12-21).
 * POST /api/waitlist (and /api/v1/waitlist, which the web app calls)
 *   { email, consent: true, locale?: 'en'|'fa', source?, website? }
 *   → 201 { success: true, data: { joined: true } }
 *
 * - validates strictly (unknown fields refused, email ≤ 254, consent required)
 * - `website` is a honeypot: filled → same 201, nothing stored
 * - rate limit per IP (hashed, never stored raw): RATE_LIMIT_MAX per 15 minutes
 * - dedupes by email (upsert); only a NEW email gets the welcome email
 * Storage and email are injected so this file runs the same in Node tests.
 */
export const SOURCES = ['hero', 'launch', 'explore', 'footer', 'other'];
export const LOCALES = ['en', 'fa'];
export const RATE_WINDOW_MS = 15 * 60 * 1000;
export const MAX_BODY_BYTES = 4096;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED = new Set(['email', 'consent', 'locale', 'source', 'website']);

export function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Invalid body' };
  const unknown = Object.keys(body).filter((k) => !ALLOWED.has(k));
  if (unknown.length) return { error: `Unknown field: ${unknown[0]}` };
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return { error: 'Please enter a valid email address' };
  if (body.consent !== true) return { error: 'Consent is required' };
  if (body.locale !== undefined && !LOCALES.includes(body.locale)) return { error: 'Unknown locale' };
  if (body.source !== undefined && !SOURCES.includes(body.source)) return { error: 'Unknown source' };
  if (body.website !== undefined && (typeof body.website !== 'string' || body.website.length > 500)) return { error: 'Invalid body' };
  return { value: { email, locale: body.locale ?? 'en', source: body.source ?? 'other', website: body.website ?? '' } };
}

export async function hashIp(ip, salt) {
  if (!ip) return undefined;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
});
const fail = (status, code, message, extra) => json(status, { success: false, error: { code, message } }, extra);

/** Per-isolate memory limiter: a cheap first line before the database count. */
const memory = new Map();
export function memoryHit(ipHash, now = Date.now(), max = 5) {
  const list = (memory.get(ipHash) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  memory.set(ipHash, list);
  if (memory.size > 5000) memory.clear();
  return list.length > max;
}
export const _resetMemory = () => memory.clear();

/**
 * @param {Request} request
 * @param {object} env  MONGODB_URI, WAITLIST_IP_SALT, RATE_LIMIT_MAX, WELCOME_EMAIL_* …
 * @param {{ openStore: (env) => Promise<Store>, sendWelcome: (env, entry) => Promise<{sent:boolean, provider?:string, error?:string}>, now?: () => Date }} deps
 */
export async function handleWaitlist(request, env, deps) {
  if (request.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', 'Use POST', { allow: 'POST' });
  if (!env.MONGODB_URI) {
    // Database not connected yet: a friendly "opens very soon, try later" (nothing is stored).
    return fail(503, 'NOT_OPEN_YET', 'Early-access sign-up opens very soon. Your email was not saved yet — please try again later.', { 'retry-after': '3600' });
  }
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY_BYTES) return fail(413, 'TOO_LARGE', 'Request too large');
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return fail(413, 'TOO_LARGE', 'Request too large');
    body = JSON.parse(text);
  } catch {
    return fail(400, 'INVALID_INPUT', 'Invalid JSON');
  }
  const { value, error } = validate(body);
  if (error) return fail(400, 'INVALID_INPUT', error);
  if (value.website.trim() !== '') return json(201, { success: true, data: { joined: true } }); // honeypot

  const now = deps.now ? deps.now() : new Date();
  const max = Number(env.RATE_LIMIT_MAX || 5);
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  const ipHash = await hashIp(ip || 'unknown', env.WAITLIST_IP_SALT || 'sina-waitlist');
  if (memoryHit(ipHash, now.getTime(), max)) return fail(429, 'RATE_LIMITED', 'Too many requests. Please try again in a few minutes.', { 'retry-after': '900' });

  let store;
  try {
    store = await deps.openStore(env);
  } catch (e) {
    console.error('[waitlist] database unavailable', String(e?.message || e));
    return fail(503, 'UNAVAILABLE', 'Early access is busy. Please try again in a moment.');
  }
  try {
    if ((await store.countHits(ipHash, new Date(now.getTime() - RATE_WINDOW_MS))) >= max) {
      return fail(429, 'RATE_LIMITED', 'Too many requests. Please try again in a few minutes.', { 'retry-after': '900' });
    }
    await store.addHit(ipHash, now);
    const entry = {
      email: value.email,
      locale: value.locale,
      source: value.source,
      consent: { accepted: true, at: now, version: env.CONSENT_VERSION || '2026-12-21' },
      ipHash,
      userAgent: (request.headers.get('user-agent') || '').slice(0, 300) || undefined,
      status: 'waiting',
      createdAt: now,
    };
    const { created } = await store.upsert(entry);
    if (created) {
      const result = await deps.sendWelcome(env, entry).catch((e) => ({ sent: false, error: String(e?.message || e) }));
      await store.markWelcome(entry.email, { ...result, at: new Date() }).catch(() => undefined);
    }
    return json(201, { success: true, data: { joined: true } });
  } catch (e) {
    console.error('[waitlist] store failed', String(e?.message || e));
    return fail(503, 'UNAVAILABLE', 'Early access is busy. Please try again in a moment.');
  } finally {
    await store.close().catch(() => undefined);
  }
}
