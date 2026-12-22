#!/usr/bin/env node
// Home page E2E (Chromium) for the flagship hero. Runs against a production
// build (launch campaign ON, browse-only). Usage (from frontend/):
//   node e2e/home.e2e.mjs dist <shotsDir>
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> when playwright is installed elsewhere.
// Checks: home renders (prompt-first hero, six worlds), campaign guard (a prompt
// opens "Coming soon — register your email" and never leaves the page), planet
// click navigation (2D poster and WebGL universe), Persian RTL without
// collisions or overflow, phone layout.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const [dist, out] = process.argv.slice(2);
if (!dist || !out) {
  console.error('usage: node e2e/home.e2e.mjs <dist> <shotsDir>');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });
const distRoot = path.resolve(dist);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  if (p.startsWith('/api/')) {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end('{"success":false,"error":{"code":"NOT_OPEN_YET"}}');
    return;
  }
  // Resolve URL paths against the absolute build root. Comparing a relative
  // path (path.join(dist, p)) with path.resolve(dist) made every request fail
  // the prefix check, so JS/CSS assets were incorrectly served as index.html.
  let f = path.resolve(distRoot, `.${p}`);
  if ((f !== distRoot && !f.startsWith(`${distRoot}${path.sep}`)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(distRoot, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const results = [];
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;
async function check(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`PASS ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push({ name, ok: false, error: String(e && e.message || e).slice(0, 400) });
    console.log(`FAIL ${name}: ${String(e && e.message || e).slice(0, 400)}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

async function open(route, { lang = 'en', vp = 'desktop' } = {}) {
  const phone = vp === 'phone';
  const ctx = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone, deviceScaleFactor: 1,
  });
  await ctx.addInitScript(([l]) => {
    try {
      sessionStorage.setItem('sina-cine-intro', 'seen');
      localStorage.setItem('language', l);
      localStorage.setItem('i18nextLng', l);
    } catch { /* ignore */ }
  }, [lang]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + route, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="flagship-hero"] h1', { timeout: 30000 });
  return { ctx, page, errors };
}

const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const overlap = (page, a, b) => page.evaluate(([sa, sb]) => {
  const ra = document.querySelector(sa)?.getBoundingClientRect();
  const rb = document.querySelector(sb)?.getBoundingClientRect();
  if (!ra || !rb) return null;
  return !(ra.right <= rb.left || rb.right <= ra.left || ra.bottom <= rb.top || rb.bottom <= ra.top);
}, [a, b]);

await check('home renders: prompt-first hero, six worlds, proof (EN desktop)', async () => {
  const { ctx, page, errors } = await open('/?gl=0');
  assert(/from a single idea/i.test(await page.textContent('h1')), 'headline');
  assert(await page.isVisible('[data-testid="hero-prompt"] textarea'), 'prompt box visible');
  assert((await page.locator('[data-testid="hero-prompt"] [role="radio"]').count()) === 6, 'six world chips');
  assert((await page.locator('.gl-planet').count()) === 6, 'six planets on the poster');
  assert(await noOverflow(page), 'no horizontal overflow');
  assert(!(await overlap(page, '.fh-copy h1', '.fh-prompt')), 'headline and prompt box do not collide');
  await page.screenshot({ path: `${out}/home-en-desktop.png` });
  assert(errors.length === 0, `page errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await check('campaign guard: a prompt opens "Coming soon — register your email" and stays on the page', async () => {
  const { ctx, page } = await open('/?gl=0');
  await page.fill('[data-testid="hero-prompt"] textarea', 'a neon racing game');
  await page.press('[data-testid="hero-prompt"] textarea', 'Enter');
  const dialog = page.locator('[role="dialog"]');
  await dialog.waitFor({ timeout: 10000 });
  assert(await dialog.locator('input[type="email"]').count() > 0, 'the dialog asks for an email');
  assert(new URL(page.url()).pathname === '/', `stayed on home (got ${page.url()})`);
  await page.screenshot({ path: `${out}/campaign-guard.png` });
  await ctx.close();
});

await check('planet click navigation (2D poster): GAME planet enters the game world', async () => {
  const { ctx, page } = await open('/?gl=0');
  await page.locator('.gl-planet').first().click({ force: true });
  await page.waitForURL((u) => u.pathname !== '/', { timeout: 15000 });
  const u = new URL(page.url());
  assert(u.pathname === '/studio' && u.searchParams.get('type') === 'game', `went to ${u.pathname}${u.search}`);
  await ctx.close();
});

await check('WebGL universe (?gl=1): scene mounts with six readable labels; world nav flies into WEB', async () => {
  const { ctx, page, errors } = await open('/?gl=1');
  await page.waitForSelector('.fh.is-ready', { timeout: 90000 });
  assert((await page.locator('.ou-label').count()) === 6, 'six planet labels');
  const size = await page.locator('.ou-label').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert(size >= 14, `label font ≥ 14 px (got ${size})`);
  await page.screenshot({ path: `${out}/home-en-desktop-3d.png` });
  await page.locator('.fh-worldnav button').nth(1).click();
  await page.waitForURL((u) => u.pathname === '/website-builder', { timeout: 60000 });
  assert(errors.length === 0, `page errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await check('Persian RTL: dir=rtl, native copy, no collisions or overflow (desktop + phone)', async () => {
  for (const vp of ['desktop', 'phone']) {
    const { ctx, page } = await open('/?gl=0', { lang: 'fa', vp });
    await page.waitForFunction(() => document.documentElement.dir === 'rtl' || document.body.dir === 'rtl' || !!document.querySelector('[dir="rtl"] h1'), null, { timeout: 10000 });
    assert(/[\u0600-\u06FF]/.test(await page.textContent('h1')), 'Persian headline');
    assert(await noOverflow(page), `${vp}: no horizontal overflow`);
    assert(!(await overlap(page, '.fh-copy h1', '.fh-prompt')), `${vp}: headline and prompt box do not collide`);
    await page.screenshot({ path: `${out}/home-fa-${vp}.png` });
    await ctx.close();
  }
});

await check('phone (EN): 2D poster, prompt box usable, no overflow', async () => {
  const { ctx, page } = await open('/', { vp: 'phone' });
  assert((await page.getAttribute('[data-testid="flagship-hero"]', 'data-mode')) === '2d', 'phones keep the light 2D poster');
  assert(await page.isVisible('[data-testid="hero-prompt"] button[type="submit"]'), 'submit visible');
  assert(await noOverflow(page), 'no horizontal overflow');
  await page.screenshot({ path: `${out}/home-en-phone.png` });
  await ctx.close();
});

await browser.close();
server.close();
fs.writeFileSync(`${out}/home-e2e.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
