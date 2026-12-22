// Preview Worker for the campaign site: serves the built site (branch `site-preview`,
// pinned commit) from jsDelivr / raw GitHub, with SPA fallback, and answers
// POST /api/waitlist with a friendly "opens very soon" until the Pages project
// (with MONGODB_URI) takes over. Used because the sandbox can't upload Pages assets.
const SHA = '8697d57ea62c3bd58c77bb36b1331156e3c0501a';
const SOURCES = [
  (p) => `https://cdn.jsdelivr.net/gh/sina6565/AI_Studio_AI@${SHA}${p}`,
  (p) => `https://raw.githubusercontent.com/sina6565/AI_Studio_AI/${SHA}${p}`,
];
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', wasm: 'application/wasm', glb: 'model/gltf-binary', txt: 'text/plain; charset=utf-8', xml: 'application/xml' };
const json = (s, b) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function fetchFile(path) {
  for (const src of SOURCES) {
    const r = await fetch(src(path), { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (r.ok) return r;
  }
  return null;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/waitlist' || url.pathname === '/api/v1/waitlist') {
      if (request.method !== 'POST') return json(405, { success: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST' } });
      return json(503, { success: false, error: { code: 'NOT_OPEN_YET', message: 'Early-access sign-up opens very soon. Your email was not saved yet — please try again later.' } });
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
