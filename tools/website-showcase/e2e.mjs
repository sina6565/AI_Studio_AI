// Chromium E2E for Website Builder showcase sites: serves each built site with
// the same Content-Security-Policy and font CORS header as the studio's
// preview route, then checks that the preview loads, navigation works, the
// colour-mode toggle works, Persian is RTL without horizontal overflow, the
// self-hosted fonts load, and there are no page or console errors. Saves
// desktop + mobile screenshots.
// Usage: node e2e.mjs <showcaseRoot> <screenshotDir> <backendDist>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const [root = 'showcase-out', shots = 'showcase-shots', dist = '../../backend/dist'] = process.argv.slice(2);
const { previewCspFor } = require(path.resolve(dist, 'website/v2/artifacts.js'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };

function serve(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0]);
      const file = path.resolve(dir, '.' + (url.endsWith('/') ? url + 'index.html' : url));
      if (!file.startsWith(path.resolve(dir)) || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
      const ext = path.extname(file);
      const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Security-Policy': previewCspFor(`http://${req.headers.host}`), 'Referrer-Policy': 'no-referrer' };
      if (ext === '.woff2') headers['Access-Control-Allow-Origin'] = '*';
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const report = [];
let failed = false;
for (const name of fs.readdirSync(root).filter((entry) => fs.existsSync(path.join(root, entry, 'index.html')))) {
  const server = await serve(path.join(root, name));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const result = { name, checks: {}, errors: [] };
  for (const viewport of [{ label: 'desktop', width: 1440, height: 900 }, { label: 'mobile', width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await context.newPage();
    // Never load real OpenStreetMap pages from CI (no headless bots on OSMF services): stub the embed.
    await page.route('https://www.openstreetmap.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>OSM stub</title><body style="margin:0;background:#dfe9d8;font:14px sans-serif;display:grid;place-items:center;height:100vh">OpenStreetMap embed (stubbed in E2E)</body>' }));
    page.on('pageerror', (error) => result.errors.push(`${viewport.label} pageerror: ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') result.errors.push(`${viewport.label} console: ${message.text()}`); });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1', { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    const info = await page.evaluate(() => ({
      dir: document.querySelector('[dir]')?.getAttribute('dir'),
      lang: document.documentElement.lang,
      h1: document.querySelector('h1')?.textContent?.trim(),
      navLinks: document.querySelectorAll('.site-nav a').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      fonts: Array.from(document.fonts).filter((face) => face.status === 'loaded').map((face) => face.family),
      sections: document.querySelectorAll('main .section').length,
    }));
    result.checks[viewport.label] = info;
    await page.screenshot({ path: path.join(shots, `${name}-${viewport.label}.png`), fullPage: viewport.label === 'desktop' });
    if (viewport.label === 'desktop') {
      await page.click('.icon-btn');
      result.checks.modeToggle = await page.evaluate(() => document.documentElement.getAttribute('data-mode'));
      await page.screenshot({ path: path.join(shots, `${name}-desktop-altmode.png`) });
      await page.click('.icon-btn');
      const links = await page.$$eval('.site-nav a', (as) => as.map((a) => a.getAttribute('href')));
      const contact = links[links.length - 1];
      await page.click(`.site-nav a[href="${contact}"]`);
      await page.waitForSelector('.form', { timeout: 10000 });
      result.checks.contactRoute = await page.evaluate(() => location.hash);
      result.checks.mapIframe = await page.$('.map iframe') !== null;
      await page.screenshot({ path: path.join(shots, `${name}-contact.png`), fullPage: true });
    }
    await context.close();
  }
  server.close();
  const d = result.checks.desktop;
  const m = result.checks.mobile;
  const fa = name.startsWith('fa');
  const problems = [];
  if (!d.h1) problems.push('no h1');
  if (d.navLinks < 2) problems.push('nav missing');
  if (fa && d.dir !== 'rtl') problems.push('fa site is not rtl');
  if (!fa && d.dir !== 'ltr') problems.push('en site is not ltr');
  if (m.overflow > 1) problems.push(`mobile horizontal overflow ${m.overflow}px`);
  if (result.checks.modeToggle !== 'alt') problems.push('mode toggle did not switch');
  if (!String(result.checks.contactRoute).includes('contact')) problems.push('contact route did not load');
  if (!d.fonts.length) problems.push('self-hosted fonts did not load');
  if (fa && !d.fonts.some((family) => family.includes('Vazirmatn'))) problems.push('Vazirmatn not loaded on fa site');
  if (result.errors.length) problems.push('page/console errors');
  result.status = problems.length ? 'FAIL' : 'PASS';
  result.problems = problems;
  if (problems.length) failed = true;
  report.push(result);
}
await browser.close();
fs.writeFileSync(path.join(shots, 'e2e-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.map((r) => ({ name: r.name, status: r.status, problems: r.problems, errors: r.errors.slice(0, 5), fonts: r.checks.desktop.fonts, map: r.checks.mapIframe })), null, 2));
if (!report.length) { console.error('no sites found'); process.exit(1); }
if (failed) process.exit(1);
