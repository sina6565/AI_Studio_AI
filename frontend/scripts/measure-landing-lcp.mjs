#!/usr/bin/env node
// Landing performance probe (dev tool, not shipped).
// Usage (from frontend/): node scripts/measure-landing-lcp.mjs dist <outDir> [prefix]
// Serves a Vite dist and measures FCP / LCP (+ the LCP element) for the landing
// at desktop 1440x900 and mobile 390x844, EN + FA, and screenshots the first
// paint and the settled 3D scene.
//   VIEW=desktop|mobile  LANGS=en,fa  WAIT=<ms>  RES=1 (print resource timings)
//   SLOWNET=1 THROTTLE=cpu   -> mobile: 4x CPU (CDP) + server-shaped 1.6 Mbps / 150 ms
//   (CDP network emulation makes headless Chromium drop image LCP entries, so
//   the network is shaped by this server instead.)
//   PLAYWRIGHT_MODULE=<path to playwright/index.mjs> when playwright is installed elsewhere.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const [dist, out, prefix = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.glb': 'model/gltf-binary', '.json': 'application/json' };
const PORT = 8812;
// Server-side network shaping (SLOWNET=1): 150 ms latency per request and one
// shared 1.6 Mbps pipe for all responses. CDP network emulation in headless
// Chromium drops image LCP entries, so mobile shaping happens here instead.
const SLOW = !!process.env.SLOWNET;
const BPS = (1.6 * 1024 * 1024) / 8;
let pipeFree = 0;
async function sendShaped(res, buf) {
  await new Promise((r) => setTimeout(r, 150));
  const CH = 16 * 1024;
  for (let i = 0; i < buf.length; i += CH) {
    const now = Date.now();
    const start = Math.max(now, pipeFree);
    const chunk = buf.subarray(i, i + CH);
    pipeFree = start + (chunk.length / BPS) * 1000;
    const wait = pipeFree - now;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    res.write(chunk);
  }
  res.end();
}
/**
 * Every file under `root`, keyed by its URL path ("/assets/x.js"). Requests are
 * answered only from this map, so a request path never reaches the file system
 * (no traversal outside the build folder).
 */
function indexFiles(root) {
  const files = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else files.set('/' + path.relative(root, abs).split(path.sep).join('/'), abs);
    }
  };
  walk(root);
  return files;
}
const FILES = indexFiles(path.resolve(dist));
const INDEX_HTML = FILES.get('/index.html');
const server = http.createServer((req, res) => {
  let key = '/';
  try {
    key = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    /* malformed escape: fall back to index.html */
  }
  const f = FILES.get(key) ?? INDEX_HTML;
  const ext = path.extname(f);
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  if (SLOW) {
    let buf = fs.readFileSync(f);
    if (['.html', '.js', '.css', '.json', '.svg'].includes(ext)) {
      res.setHeader('Content-Encoding', 'gzip');
      buf = zlib.gzipSync(buf);
    }
    void sendShaped(res, buf);
    return;
  }
  if (['.html', '.js', '.css', '.json', '.svg'].includes(ext)) {
    res.setHeader('Content-Encoding', 'gzip');
    fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res);
  } else fs.createReadStream(f).pipe(res);
}).listen(PORT);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, mobile: false },
  { name: 'mobile', viewport: { width: 390, height: 844 }, mobile: true },
];
const LANGS = (process.env.LANGS || 'en,fa').split(',');
const results = [];
for (const v of VIEWS.filter((x) => !process.env.VIEW || x.name === process.env.VIEW)) for (const lang of LANGS) {
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.mobile ? 2 : 1, isMobile: v.mobile, hasTouch: v.mobile });
  await ctx.addInitScript((l) => {
    sessionStorage.setItem('sina-cine-intro', 'seen');
    localStorage.setItem('language', l);
    window.__lcp = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const el = e.element;
        window.__lcp.push({ t: Math.round(e.startTime), size: e.size, url: e.url || '', el: el ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : ''}` : '' });
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  }, lang);
  if (process.env.TEST_CSS) await ctx.addInitScript((css) => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }); }, process.env.TEST_CSS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (process.env.BLOCK_SCENE) await page.route(/CosmosScene-.*\.js$/, () => {});
  if (v.mobile && !process.env.NOTHROTTLE) {
    const cdp = await ctx.newCDPSession(page);
    if (process.env.THROTTLE !== 'net') await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.enable');
    if (process.env.THROTTLE !== 'cpu') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  }
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'commit' });
  // Poster state: as early as the first paint lands.
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(v.mobile ? 600 : 250);
  const early = path.join(out, `${prefix}${lang}-${v.name}-early.png`);
  if (!process.env.NOEARLY) await page.screenshot({ path: early, timeout: 90000 }).catch((e) => errors.push('early shot: ' + e.message.split('\n')[0]));
  await page.waitForTimeout(Number(process.env.WAIT || (v.mobile ? 14000 : 9000)));
  const late = path.join(out, `${prefix}${lang}-${v.name}.png`);
  await page.screenshot({ path: late, timeout: 90000 });
  // An input ends LCP observation in real browsers; read the last candidate.
  const m = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1;
    const lcp = window.__lcp;
    const sceneReady = document.querySelector('.cine-canvas canvas') ? 'canvas' : 'none';
    const poster = document.querySelector('.cine-poster img, img.cine-poster-img');
    const res = performance.getEntriesByType('resource').filter((r) => /poster|index-|\.css|boot/.test(r.name)).map((r) => `${r.name.split('/').pop()} start=${Math.round(r.startTime)} end=${Math.round(r.responseEnd)}`);
    return { res, fcp: Math.round(fcp), lcp: lcp[lcp.length - 1] ?? null, candidates: lcp, sceneReady, posterVisible: poster ? getComputedStyle(poster.closest('.cine-poster') || poster).opacity : 'n/a' };
  });
  results.push({ view: v.name, lang, ...m, wall: Date.now() - t0, errors: errors.slice(0, 5), shots: [early, late] });
  if (process.env.RES) console.log(m.res.join('\n'));
  console.log(`${v.name} ${lang} FCP=${m.fcp}ms LCP=${m.lcp?.t}ms el=${m.lcp?.el} url=${m.lcp?.url?.split('/').pop()} scene=${m.sceneReady} posterOpacity=${m.posterVisible} errors=${errors.length}`);
  await ctx.close();
}
fs.writeFileSync(path.join(out, `${prefix}metrics.json`), JSON.stringify(results, null, 2));
await browser.close();
server.close();
