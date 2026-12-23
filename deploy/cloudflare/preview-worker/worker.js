// Preview Worker for the campaign site: serves the built site (branch `site-preview`,
// pinned commit) from jsDelivr / raw GitHub, with SPA fallback, and answers
// POST /api/waitlist with a friendly "opens very soon" until the Pages project
// (with MONGODB_URI) takes over. Used because the sandbox can't upload Pages assets.
//
// Backend link (2026-12-23): the few API calls the browse-only campaign site makes
// (GET /api/v1/health, POST /api/v1/contact; POST /api/v1/waitlist only when
// WAITLIST_VIA_BACKEND="true") are forwarded same-origin to BACKEND_URL (the SINA
// backend on SnapDeploy), so the browser needs no CORS. Every other /api path stays
// 404 here: campaign mode runs no feature. See docs/DEPLOY_SNAPDEPLOY.md.
const SHA = '8913db1f70c8f900e65ab7cfd5f1947804426c6f';
const SOURCES = [
  (p) => `https://cdn.jsdelivr.net/gh/sina6565/AI_Studio_AI@${SHA}${p}`,
  (p) => `https://raw.githubusercontent.com/sina6565/AI_Studio_AI/${SHA}${p}`,
];
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', wasm: 'application/wasm', glb: 'model/gltf-binary', txt: 'text/plain; charset=utf-8', xml: 'application/xml' };
const json = (s, b, extra = {}) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });

async function fetchFile(path) {
  for (const src of SOURCES) {
    const r = await fetch(src(path), { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (r.ok) return r;
  }
  return null;
}

const NOT_OPEN_YET = { success: false, error: { code: 'NOT_OPEN_YET', message: 'Early-access sign-up opens very soon. Your email was not saved yet — please try again later.' } };
const BACKEND_TIMEOUT_MS = 25000;
const FORWARD_HEADERS = ['content-type', 'accept', 'accept-language', 'user-agent'];

/** Which API calls may reach the backend: [method, exact path]. */
export function backendRoute(method, path, env = {}) {
  const m = method.toUpperCase();
  if ((m === 'GET' || m === 'HEAD') && (path === '/api/v1/health' || path === '/api/health')) return '/api/v1/health';
  if (m === 'POST' && path === '/api/v1/contact') return '/api/v1/contact';
  if (m === 'POST' && (path === '/api/v1/waitlist' || path === '/api/waitlist') && env.WAITLIST_VIA_BACKEND === 'true') return '/api/v1/waitlist';
  return null;
}

/**
 * Forward one call to the backend. A sleeping SnapDeploy free container answers
 * server-to-server calls with an HTML 503 "wake" page and is not woken by them,
 * so any non-JSON answer becomes a JSON 503 BACKEND_ASLEEP.
 */
export async function forwardToBackend(request, target, env, fetchImpl = fetch) {
  const base = String(env.BACKEND_URL || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return null;
  const headers = new Headers();
  for (const h of FORWARD_HEADERS) { const v = request.headers.get(h); if (v) headers.set(h, v); }
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) headers.set('x-forwarded-for', ip);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BACKEND_TIMEOUT_MS);
  try {
    const init = { method: request.method, headers, signal: ctrl.signal, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.text();
    const r = await fetchImpl(base + target, init);
    const type = r.headers.get('content-type') || '';
    if (!type.includes('application/json')) {
      return json(503, { success: false, error: { code: 'BACKEND_ASLEEP', message: 'The SINA server is starting up. Please try again in a minute.' } }, { 'x-sina-api': 'backend', 'retry-after': '60' });
    }
    const out = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store', 'x-sina-api': 'backend' });
    for (const h of ['retry-after', 'ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset']) { const v = r.headers.get(h); if (v) out.set(h, v); }
    return new Response(r.body, { status: r.status, headers: out });
  } catch {
    return json(503, { success: false, error: { code: 'BACKEND_UNREACHABLE', message: 'The SINA server did not answer. Please try again in a minute.' } }, { 'x-sina-api': 'backend' });
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const target = backendRoute(request.method, url.pathname, env);
    if (target) {
      const res = await forwardToBackend(request, target, env);
      // Waitlist: anything but a real answer from the backend keeps the friendly 503.
      if (target === '/api/v1/waitlist' && (!res || res.status === 404 || res.status >= 500)) return json(503, NOT_OPEN_YET);
      if (res) return res;
    }
    if (url.pathname === '/api/waitlist' || url.pathname === '/api/v1/waitlist') {
      if (request.method !== 'POST') return json(405, { success: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST' } });
      return json(503, NOT_OPEN_YET);
    }
    if (url.pathname.startsWith('/api/')) return json(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not available in the preview' } });
    let path = url.pathname;
    const ext = (path.split('/').pop() || '').includes('.') ? path.split('.').pop().toLowerCase() : '';
    if (!ext) path = '/index.html'; // SPA route
    let res = await fetchFile(path);
    if (!res && ext) return new Response('Not found', { status: 404 });
    if (!res) res = await fetchFile('/index.html');
    const type = TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream';
    const headers = new Headers({ 'content-type': type, 'x-content-type-options': 'nosniff' });
    headers.set('cache-control', path === '/index.html' ? 'public, max-age=60' : path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    return new Response(res.body, { status: 200, headers });
  },
};
