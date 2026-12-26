/**
 * Studio home E2E (Chromium, campaign build, no backend).
 *   node studio-home.e2e.mjs <dist dir> <screenshot dir>
 * The calm studio home moved to /studio-home on 2026-12-25 ("/" is now the orbit home).
 * Checks: home renders (EN), hero CTA → early-access email dialog, FA is RTL,
 * phone layout has no horizontal overflow, /plus region switch (EN + FA).
 * Run with playwright installed next to this file (CI: npm i playwright).
 */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const [dist, shots = 'studio-home-shots'] = process.argv.slice(2);
if (!dist) { console.error('usage: node studio-home.e2e.mjs <dist> [shots]'); process.exit(2); }
fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg' };
const ROOT = path.resolve(dist);
const INDEX = path.join(ROOT, 'index.html');
const server = http.createServer((req, res) => {
  let f = INDEX;
  try {
    const p = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname);
    const candidate = path.resolve(ROOT, `.${p}`);
    // Serve only files inside the build folder; anything else falls back to the SPA shell.
    if (candidate.startsWith(ROOT + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) f = candidate;
  } catch {
    f = INDEX;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failures += 1; };

const browser = await chromium.launch();
async function open(url, { phone = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}${url}`, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="studio-home"], [data-testid="section-plus"], [data-testid="cosmos-universe"]', { timeout: 30000 });
  return { ctx, page, errors };
}

try {
  // 0. "/" is the orbit home (mirrors the mobile Home): entry splash → planets + section cards
  {
    const { ctx, page, errors } = await open('/?lang=en');
    check(await page.locator('[data-testid="entry-splash"]').count() === 1, 'entry splash shown on first visit');
    await page.click('[data-testid="entry-skip"]');
    await page.waitForSelector('[data-testid="entry-splash"]', { state: 'detached', timeout: 5000 });
    check(await page.locator('[data-testid^="cosmos-planet-"]').count() === 7, 'seven planets on the home orbit');
    check(await page.locator('[data-testid^="pro-card-"]').count() === 7, 'seven section cards');
    check(errors.length === 0, `no page errors on / (${errors.join(' | ')})`);
    await ctx.close();
  }
  // 1. Home renders (EN desktop)
  {
    const { ctx, page, errors } = await open('/studio-home?lang=en');
    // textContent: the promo v2 headline is upper-cased by CSS only; the copy itself is unchanged.
    const h1 = (await page.locator('h1').first().textContent()) || '';
    check(/Describe it\./.test(h1) && /SINA builds the website, game, video, music or 3D\./.test(h1.replace(/\s+/g, ' ')), `home h1: "${h1.replace(/\s+/g, ' ')}"`);
    check(await page.locator('#sxh-prompt-text').isVisible(), 'prompt box visible');
    check((await page.locator('section[id]').count()) >= 9, 'all home sections present');
    check(await page.locator('[data-testid="work-rally"]').count() === 1, 'studio-at-work cards present');
    await page.screenshot({ path: path.join(shots, 'home-desktop-en.png') });
    // 2. CTA → early-access dialog with the email form
    await page.fill('#sxh-prompt-text', 'A neon racing game');
    await page.click('[data-testid="hero-cta"]');
    const gate = page.locator('[data-testid="guest-gate"]');
    await gate.waitFor({ timeout: 5000 });
    check(await gate.locator('input[type="email"]').isVisible(), 'CTA opens early-access dialog with email field');
    check(await page.locator('#sxh-prompt-text').inputValue() === 'A neon racing game', 'prompt text stays in the box (nothing sent)');
    await page.screenshot({ path: path.join(shots, 'home-desktop-en-dialog.png') });
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await ctx.close();
  }
  // 3. FA RTL
  {
    const { ctx, page, errors } = await open('/studio-home?lang=fa');
    const dir = await page.evaluate(() => document.documentElement.dir);
    check(dir === 'rtl', `FA document dir = ${dir}`);
    const h1 = await page.locator('h1').first().innerText();
    check(h1.includes('بنویسید چه می‌خواهید'), 'FA h1 is Persian');
    const box = await page.locator('.sxh-hero .sx-h1').boundingBox();
    check(box && box.x + box.width > 1440 / 2, 'FA hero copy sits on the right');
    await page.screenshot({ path: path.join(shots, 'home-desktop-fa.png') });
    check(errors.length === 0, `FA no page errors (${errors.join(' | ')})`);
    await ctx.close();
  }
  // 4. Phone layout (EN + FA): no horizontal overflow, CTA reachable
  for (const lang of ['en', 'fa']) {
    const { ctx, page } = await open(`/studio-home?lang=${lang}`, { phone: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `phone ${lang}: no horizontal overflow (${overflow}px)`);
    const cta = await page.locator('[data-testid="hero-cta"]').boundingBox();
    check(cta && cta.width >= 300, `phone ${lang}: full-width CTA (${cta && Math.round(cta.width)}px)`);
    await page.screenshot({ path: path.join(shots, `home-phone-${lang}.png`) });
    await ctx.close();
  }
  // 5. Pricing region switch on /plus
  for (const [lang, def, other, otherText] of [['en', 'international', 'iran', 'Toman'], ['fa', 'iran', 'international', '$']]) {
    const { ctx, page } = await open(`/plus?lang=${lang}`);
    await page.waitForSelector('[data-testid="plan-plus_monthly"]', { timeout: 15000 });
    check(await page.getAttribute(`[data-testid="region-${def}"]`, 'aria-checked') === 'true', `/plus ${lang}: default region ${def}`);
    check(await page.locator('[data-testid="plan-free"]').count() === 1, `/plus ${lang}: free plan card`);
    await page.click(`[data-testid="region-${other}"]`);
    await page.waitForFunction((txt) => document.querySelector('[data-testid="plan-plus_monthly"]')?.textContent?.includes(txt), otherText, { timeout: 5000 }).then(() => check(true, `/plus ${lang}: switch to ${other}`), () => check(false, `/plus ${lang}: switch to ${other}`));
    const stored = await page.evaluate(() => localStorage.getItem('sina-pricing-region'));
    check(stored === other, `/plus ${lang}: choice remembered (${stored})`);
    await page.screenshot({ path: path.join(shots, `plus-desktop-${lang}.png`), fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
