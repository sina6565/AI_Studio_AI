#!/usr/bin/env node
/**
 * Renders the landing's hero posters from the real WebGL scene (CosmosScene),
 * so the still that shows before WebGL is ready matches the live scene frame
 * for frame. Output: public/brand/poster/*.webp (original renders, no stock art).
 *
 * Usage (from frontend/):
 *   npm run build
 *   npx -y playwright@1 install chromium   # once, if no Chromium is installed
 *   node scripts/render-cosmos-posters.mjs [distDir]
 *
 * PLAYWRIGHT_MODULE can point at a playwright install outside this package.
 * Rendering runs on SwiftShader (software WebGL) so it works headless and the
 * result does not depend on the machine's GPU.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(process.argv[2] || path.join(here, '..', 'dist'));
const outDir = path.join(here, '..', 'public', 'brand', 'poster');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

/**
 * Viewports match the framing the landing uses (wide LTR, wide RTL, portrait).
 * cropTop drops the strip under the fixed header (72px wide, 64px narrow): the
 * poster is the stage below the header, not a full-viewport background, which
 * is also what lets browsers count it as the page's largest contentful paint.
 */
const TARGETS = [
  { file: 'cosmos-wide-en.webp', lang: 'en', viewport: { width: 1440, height: 900 }, dsf: 1, width: 1440, quality: 0.8, cropTop: 72 },
  { file: 'cosmos-wide-fa.webp', lang: 'fa', viewport: { width: 1440, height: 900 }, dsf: 1, width: 1440, quality: 0.8, cropTop: 72 },
  { file: 'cosmos-portrait.webp', lang: 'en', viewport: { width: 390, height: 844 }, dsf: 2, width: 585, quality: 0.82, mobile: true, cropTop: 64 },
];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.json': 'application/json', '.m4a': 'audio/mp4', '.mp4': 'video/mp4' };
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
const FILES = indexFiles(dist);
const INDEX_HTML = FILES.get('/index.html');
const server = http
  .createServer((req, res) => {
    let key = '/';
    try {
      key = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch {
      /* malformed escape: fall back to index.html */
    }
    const f = FILES.get(key) ?? INDEX_HTML;
    res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  })
  .listen(0);
const port = server.address().port;

const HIDE = '.cine-hero-layer,.cine-nav,.cine-journey,.cosmos-planet-label,.cine-core,.cine-poster,#boot-poster{visibility:hidden!important}';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(outDir, { recursive: true });
for (const t of TARGETS.filter((x) => !process.env.ONLY || x.file.includes(process.env.ONLY))) {
  const ctx = await browser.newContext({ viewport: t.viewport, deviceScaleFactor: t.dsf, isMobile: !!t.mobile, hasTouch: !!t.mobile });
  await ctx.addInitScript((lang) => {
    sessionStorage.setItem('sina-cine-intro', 'seen');
    localStorage.setItem('language', lang);
  }, t.lang);
  const page = await ctx.newPage();
  // The posters must not show themselves: block them so a stale file never leaks into a new render.
  await page.route(/\/brand\/poster\//, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  // The React poster unmounts once the live scene has drawn and faded in.
  await page.waitForFunction(() => !document.querySelector('.cine-sticky .cine-poster') && !!document.querySelector('.cine-canvas canvas'), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  if (!process.env.NOHIDE) await page.addStyleTag({ content: HIDE });
  await page.waitForTimeout(600);
  const png = await page.screenshot({ timeout: 120000 });
  // Re-encode as WebP at the target width inside Chromium (no image library needed).
  const webp = await page.evaluate(
    async ({ b64, width, quality, crop }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const sh = img.height - crop;
      const c = document.createElement('canvas');
      c.width = width;
      c.height = Math.round((sh / img.width) * width);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, crop, img.width, sh, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', quality).split(',')[1];
    },
    { b64: png.toString('base64'), width: t.width, quality: t.quality, crop: Math.round(t.cropTop * t.dsf) },
  );
  const file = path.join(outDir, t.file);
  fs.writeFileSync(file, Buffer.from(webp, 'base64'));
  console.log(`${t.file}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  await ctx.close();
}
await browser.close();
server.close();
