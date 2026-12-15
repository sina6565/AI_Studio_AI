// Builds the static public demo (GitHub Pages): `vite build --mode demo`, then copies
// the build-time content made by tools/demo/build-demo-content.js into dist-demo/demo/.
// Usage: node scripts/build-demo.mjs [contentDir]   (default: ./demo-content)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const content = path.resolve(process.argv[2] || process.env.DEMO_CONTENT_DIR || path.join(root, 'demo-content'));
if (!fs.existsSync(path.join(content, 'manifest.json'))) {
  console.error(`[build-demo] no manifest.json in ${content}; run tools/demo/build-demo-content.js first`);
  process.exit(1);
}
const vite = spawnSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'demo'], { cwd: root, stdio: 'inherit' });
if (vite.status !== 0) process.exit(vite.status ?? 1);
const out = path.join(root, 'dist-demo');
fs.cpSync(content, path.join(out, 'demo'), { recursive: true });
// GitHub Pages: serve files as-is (no Jekyll), and send unknown paths back to the app.
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html'));
let bytes = 0;
const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else bytes += fs.statSync(p).size; } };
walk(out);
console.log(`[build-demo] ${out} — ${(bytes / 1048576).toFixed(1)} MB`);
