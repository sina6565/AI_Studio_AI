// Public demo smoke test: serves frontend/dist-demo the way GitHub Pages does (under
// /<repo>/, no COOP/COEP headers) and checks in headless Chromium (SwiftShader WebGL2) that
// the landing renders, the showcase reveals a pre-generated universe, a Godot game boots
// inside it, every file in the manifest is served, and the console stays free of errors.
// Usage: node demo-smoke.mjs <dist-demo> <shots-dir> [base=/AI_Studio_AI/]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [distArg, shotsArg, base = '/AI_Studio_AI/'] = process.argv.slice(2);
const dist = path.resolve(distArg);
const shots = path.resolve(shotsArg);
fs.mkdirSync(shots, { recursive: true });
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm',
  '.json': 'application/json', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.pck': 'application/octet-stream',
};
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (!url.startsWith(base)) { res.writeHead(404); res.end(); return; }
  let rel = url.slice(base.length) || 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(dist, rel);
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
  fs.createReadStream(file).pipe(res);
}).listen(8798);
const origin = `http://127.0.0.1:8798${base}`;

const problems = [];
const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'demo/manifest.json'), 'utf8'));
const files = [];
for (const p of manifest.presets) {
  const o = p.outputs;
  files.push(o.audio.music.path, ...o.audio.sfx.map((s) => s.path), o.model.path);
  if (o.voice.available) files.push(o.voice.path);
  for (const s of Object.values(o.site || {})) files.push(s.path);
  for (const g of Object.values(o.game || {})) files.push(g.path, g.path.replace(/index\.html$/, 'index.pck'));
}
for (const f of manifest.engine?.files || []) files.push(`games/engine/${f}`);
for (const f of files) if (!fs.existsSync(path.join(dist, 'demo', f))) problems.push(`missing demo file: ${f}`);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
const result = {};
try {
  await page.goto(`${origin}?lang=en`, { waitUntil: 'load' });
  result.lcpMs = await page.evaluate(() => new Promise((resolve) => {
    let v = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) v = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    setTimeout(() => resolve(Math.round(v)), 3000);
  }));
  await page.waitForSelector('[data-testid="demo-try"]', { timeout: 30000 });
  await page.screenshot({ path: path.join(shots, 'landing-1440.png') });
  await page.click('[data-testid="demo-try"]');
  await page.waitForSelector('[data-testid="demo-preset-forest"]', { timeout: 30000 });
  await page.waitForTimeout(2000);
  await page.click('[data-testid="demo-create"]');
  await page.waitForSelector('[data-testid="demo-outputs"]', { timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(shots, 'outputs-1440.png') });
  await page.evaluate(() => document.querySelector('.demo-card-game')?.scrollIntoView({ block: 'center' }));
  await page.click('[data-testid="demo-play-game"]');
  const frame = await (await page.waitForSelector('iframe.demo-game-frame')).contentFrame();
  await frame.waitForFunction(() => window.__SINA_GAME_STARTED__ || window.__SINA_GAME_ERROR__, null, { timeout: 120000 });
  result.game = await frame.evaluate(() => ({ started: !!window.__SINA_GAME_STARTED__, error: window.__SINA_GAME_ERROR__ || null }));
  await page.waitForTimeout(3000);
  await (await page.$('.demo-card-game')).screenshot({ path: path.join(shots, 'game-in-showcase.png') });
  if (!result.game.started) problems.push(`game did not start: ${result.game.error}`);
} catch (error) {
  problems.push(`flow failed: ${error.message.split('\n')[0]}`);
  await page.screenshot({ path: path.join(shots, 'failure.png') }).catch(() => undefined);
}
// Review screenshots only (never fail the smoke): landing FA desktop, EN + FA phone.
for (const [name, lang, mobile] of [['landing-fa-1440', 'fa', false], ['landing-en-390', 'en', true], ['landing-fa-390', 'fa', true]]) {
  try {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
    const p2 = await ctx.newPage();
    await p2.goto(`${origin}?lang=${lang}`, { waitUntil: 'load' });
    await p2.waitForTimeout(6000);
    await p2.screenshot({ path: path.join(shots, `${name}.png`) });
    await ctx.close();
  } catch { /* review shots are best-effort */ }
}
// Public site pages (footer links) in the demo: each must render, and contact forms must
// show the demo notice instead of sending (there is no backend on Pages).
for (const [name, route, lang, mobile] of [
  ['site-about-en-1440', '#/about', 'en', false], ['site-contact-fa-390', '#/contact', 'fa', true],
  ['site-investors-en-1440', '#/investors', 'en', false], ['site-terms-fa-1440', '#/terms', 'fa', false],
  ['site-privacy-en-390', '#/privacy', 'en', true],
]) {
  try {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
    const p3 = await ctx.newPage();
    p3.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    await p3.goto(`${origin}?lang=${lang}${route}`, { waitUntil: 'load' });
    await p3.waitForSelector('[data-testid="site-footer"]', { timeout: 15000 });
    if (route.includes('contact') || route.includes('investors')) {
      await p3.waitForSelector('[data-testid="contact-demo-note"]', { timeout: 5000 });
    }
    await p3.waitForTimeout(1500);
    await p3.screenshot({ path: path.join(shots, `${name}.png`) });
    await ctx.close();
  } catch (error) {
    problems.push(`site page ${name} failed: ${error.message.split('\n')[0]}`);
  }
}
await browser.close();
server.close();
problems.push(...errors);
console.log(JSON.stringify({ ...result, checkedFiles: files.length, problems }, null, 2));
if (problems.length) process.exit(1);
