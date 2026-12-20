// Loads a Godot web build in headless Chromium (SwiftShader WebGL2) with the same
// sandbox CSP the preview route sends, and checks the game boots and runs.
// Usage: node godot-web-smoke.mjs <game-web-dir> <engine-web-dir> <runner-web-dir> <screenshot.png> [WxH] [--soak]
// A portrait WxH (e.g. 412x915) opens the page as a touch phone.
// --soak (Phase 2): after boot, play ~12 s with seeded random keyboard input and take 3
// screenshots with the real (SwiftShader) renderer; each must be non-trivial and the frames
// must change over time, and the console must stay free of script errors. The server-side
// soak gate runs headless (no framebuffer), so this is where the soak screenshots come from.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const soak = process.argv.includes('--soak');
const [gameDir, engineDir, runnerDir, shot, size = '1000x600'] = process.argv.slice(2).filter((a) => a !== '--soak');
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
// Pro 3D games (sky, PBR, SSAO, shadows) render slowly on SwiftShader's CPU rasteriser: allow time per frame.
await page.screenshot({ path: shot, timeout: 120000 });
const shots = [];
if (soak) {
  // Seeded LCG so a CI run is reproducible.
  let seed = 20261209;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyJ'];
  await page.mouse.click(Math.round(vw / 2), Math.round(vh / 2));
  for (let phase = 1; phase <= 3; phase += 1) {
    const until = Date.now() + 4000;
    while (Date.now() < until) {
      const key = keys[Math.floor(rand() * keys.length)];
      await page.keyboard.down(key);
      await page.waitForTimeout(80 + Math.floor(rand() * 320));
      await page.keyboard.up(key);
    }
    const file = shot.replace(/\.png$/, `-soak-${phase}.png`);
    const buffer = await page.screenshot({ path: file, timeout: 120000 });
    shots.push({ file, bytes: buffer.length, sha: (await import('node:crypto')).createHash('sha256').update(buffer).digest('hex').slice(0, 16) });
  }
}
const state = await page.evaluate(() => ({ started: !!window.__SINA_GAME_STARTED__, error: window.__SINA_GAME_ERROR__ || null }));
await browser.close();
server.close();
const ready = logs.some((l) => l.includes('SINA_GAME_READY'));
const scriptErrors = logs.filter((l) => /SCRIPT ERROR/.test(l));
// Pro 3D look: when the game uses it, the CC0 sky and the animated hero must have loaded in the browser (raw files from the pack).
const pro = logs.find((l) => l.includes('SINA_PRO3D_WORLD'));
const proOk = !pro || (/sky=true/.test(pro) && logs.some((l) => /SINA_PRO3D_MODEL slot=hero anims=[1-9]/.test(l)));
// A real frame of a SINA game is a few KB of PNG at least; a stuck game repeats one frame.
const shotsOk = !soak || (shots.length === 3 && shots.every((s) => s.bytes > 4000) && new Set(shots.map((s) => s.sha)).size > 1);
console.log(JSON.stringify({ ...state, ready, scriptErrors, ...(pro ? { pro3d: pro, proOk } : {}), ...(soak ? { soakShots: shots, shotsOk } : {}) }, null, 2));
console.log(logs.slice(0, 30).join('\n'));
if (!state.started || !ready || scriptErrors.length || !shotsOk || !proOk) process.exit(1);
