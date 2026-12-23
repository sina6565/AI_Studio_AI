#!/usr/bin/env node
// Builds the SINA interface sound kit: bundles render-ui-sounds.ts with the
// esbuild that ships with the frontend's Vite, renders WAVs, then encodes MP3
// (mono, 96 kb/s) with ffmpeg into frontend/public/sfx and mobile/assets/sfx.
// Usage (repo root, after `npm ci` in frontend/): node tools/audio/build.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const require = createRequire(path.join(root, 'frontend/package.json'));
const esbuild = require('esbuild');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-sfx-'));
const bundle = path.join(tmp, 'render.cjs');
esbuild.buildSync({ entryPoints: [path.join(here, 'render-ui-sounds.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'error' });
const wavDir = path.join(tmp, 'wav');
execFileSync(process.execPath, [bundle, wavDir], { stdio: 'inherit' });
const manifest = JSON.parse(fs.readFileSync(path.join(wavDir, 'manifest.json'), 'utf8'));

const web = path.join(root, 'frontend/public/sfx');
const mobile = path.join(root, 'mobile/assets/sfx');
fs.mkdirSync(web, { recursive: true });
fs.mkdirSync(mobile, { recursive: true });
const mobileOnly = new Set(manifest.mobileOnly || []);
for (const name of Object.keys(manifest.sounds)) {
  // mobile-only cues are encoded straight into mobile/assets/sfx (the web kit is untouched)
  const out = mobileOnly.has(name) ? path.join(mobile, `${name}.mp3`) : path.join(web, `${name}.mp3`);
  // music loops are soft and long: 64 kb/s keeps each ~160 KB; UI cues stay at 96 kb/s
  const rate = name.startsWith('music-') ? '64k' : '96k';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(wavDir, `${name}.wav`), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', out]);
  if (manifest.mobile.includes(name) && !mobileOnly.has(name)) fs.copyFileSync(out, path.join(mobile, `${name}.mp3`));
}
fs.writeFileSync(path.join(here, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`[sfx] ${Object.keys(manifest.sounds).length} sounds → frontend/public/sfx, ${manifest.mobile.length} → mobile/assets/sfx`);
