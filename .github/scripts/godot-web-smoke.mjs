// Loads a Godot web build in headless Chromium (SwiftShader WebGL2) with the same
// sandbox CSP the preview route sends, and checks the game boots and runs.
// Usage: node godot-web-smoke.mjs <game-web-dir> <engine-web-dir> <runner-web-dir> <screenshot.png> [WxH]
// A portrait WxH (e.g. 412x915) opens the page as a touch phone.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [gameDir, engineDir, runnerDir, shot, size = '1000x600'] = process.argv.slice(2);
const [vw, vh] = size.split('x').map(Number);
const phone = vh > vw;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.pck': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const name = path.basename((req.url || '/').split('?')[0]) || 'index.html';
  const file = ['index.html', 'index.pck'].includes(name) ? path.join(gameDir, name)
    : name.startsWith('sina-') ? path.join(runnerDir, name) : path.join(engineDir, name);
  if (!fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
  const origin = 'http://127.0.0.1:8799';
  res.setHeader('Content-Security-Policy', ["default-src 'none'", `script-src 'self' ${origin} 'wasm-unsafe-eval'`, `style-src 'self' ${origin} 'unsafe-inline'`,
    "img-src 'self' data: blob:", `connect-src 'self' ${origin}`, "media-src 'self' blob:", "worker-src 'self' blob:", 'sandbox allow-scripts allow-pointer-lock'].join('; '));
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(8799);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: phone, hasTouch: phone });
const page = await context.newPage();
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto('http://127.0.0.1:8799/index.html');
await page.waitForFunction(() => window.__SINA_GAME_STARTED__ || window.__SINA_GAME_ERROR__, null, { timeout: 90000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: shot });
const state = await page.evaluate(() => ({ started: !!window.__SINA_GAME_STARTED__, error: window.__SINA_GAME_ERROR__ || null }));
await browser.close();
server.close();
const ready = logs.some((l) => l.includes('SINA_GAME_READY'));
const scriptErrors = logs.filter((l) => /SCRIPT ERROR/.test(l));
console.log(JSON.stringify({ ...state, ready, scriptErrors }, null, 2));
console.log(logs.slice(0, 30).join('\n'));
if (!state.started || !ready || scriptErrors.length) process.exit(1);
