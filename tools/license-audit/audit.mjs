#!/usr/bin/env node
/**
 * Production-dependency license inventory for every npm package in this repo.
 * Reads each package-lock.json (lockfileVersion 2/3), skips dev-only entries,
 * and falls back to node_modules/<pkg>/package.json when the lockfile has no
 * license field. No network access. Usage:
 *   node tools/license-audit/audit.mjs            # summary to stdout
 *   node tools/license-audit/audit.mjs --json out.json
 *   node tools/license-audit/audit.mjs --notices THIRD_PARTY_NOTICES.deps.md
 * Copyright lines are read from each package's LICENSE file when node_modules
 * is installed (run `npm ci` in the package first for the fullest output).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const LOCKS = ['package-lock.json', 'backend/package-lock.json', 'frontend/package-lock.json', 'mobile/package-lock.json',
  'backend/website-template/package-lock.json', 'deploy/cloudflare/package-lock.json', 'tools/game-library/package-lock.json'];

const PERMISSIVE = /^(MIT|MIT-0|ISC|BSD-2-Clause|BSD-3-Clause|0BSD|Apache-2\.0|Unlicense|CC0-1\.0|BlueOak-1\.0\.0|Python-2\.0|Zlib|WTFPL|CC-BY-3\.0|CC-BY-4\.0|BSD|Artistic-2\.0|PSF-2\.0|OFL-1\.1|X11|ODC-By-1\.0)$/i;

const norm = (l) => {
  if (!l) return 'UNKNOWN';
  if (typeof l === 'object') return l.type || 'UNKNOWN';
  return String(l).trim();
};

/** An SPDX expression is permissive if an OR offers a permissive branch, or every AND part is permissive. */
export const isPermissive = (expr) => {
  const e = expr.replace(/[()]/g, '').trim();
  if (/ OR /i.test(e)) return e.split(/ OR /i).some((p) => isPermissive(p));
  if (/ AND /i.test(e)) return e.split(/ AND /i).every((p) => isPermissive(p));
  return PERMISSIVE.test(e.replace(/\*$/, ''));
};

const rows = [];
for (const lock of LOCKS) {
  const file = path.join(ROOT, lock);
  if (!fs.existsSync(file)) continue;
  const dir = path.dirname(file);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [key, meta] of Object.entries(data.packages || {})) {
    if (!key || meta.dev || meta.link) continue;
    const name = meta.name || key.split('node_modules/').pop();
    let license = norm(meta.license);
    const pkgDir = path.join(dir, key);
    const pj = path.join(pkgDir, 'package.json');
    const p = fs.existsSync(pj) ? JSON.parse(fs.readFileSync(pj, 'utf8')) : {};
    if (license === 'UNKNOWN') license = norm(p.license || (Array.isArray(p.licenses) ? p.licenses.map(norm).join(' OR ') : p.licenses));
    const licFile = fs.existsSync(pkgDir) ? fs.readdirSync(pkgDir).find((n) => /^(licen[cs]e|copying)(\.|$)/i.test(n)) : undefined;
    const licText = licFile ? fs.readFileSync(path.join(pkgDir, licFile), 'utf8') : '';
    if (license === 'UNKNOWN' && /^\s*(the )?mit license/i.test(licText)) license = 'MIT';
    const copyright = (licText.match(/^\s*((?:[Cc]opyright|COPYRIGHT)\s*(\(c\)|©)?|\(c\)|©)\s*(\d{4}|by\b|the\b|[A-Z]).{0,150}$/m) || [''])[0].trim();
    const author = typeof p.author === 'string' ? p.author : p.author?.name || '';
    const repo = typeof p.repository === 'string' ? p.repository : p.repository?.url || meta.resolved || '';
    rows.push({ project: path.dirname(lock), name, version: meta.version, license, optional: !!(meta.optional || meta.devOptional), permissive: isPermissive(license), copyright: copyright || (author ? `Author: ${author}` : ''), repo });
  }
}

const out = process.argv.indexOf('--json');
if (out > -1) fs.writeFileSync(process.argv[out + 1], JSON.stringify(rows, null, 2));
const notices = process.argv.indexOf('--notices');
if (notices > -1) {
  const esc = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
  const seen = new Map();
  for (const r of rows) {
    const k = `${r.name}@${r.version}`;
    if (!seen.has(k)) seen.set(k, { ...r, projects: new Set() });
    seen.get(k).projects.add(r.project);
  }
  const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  const lines = ['| Package | Version | License | Used in | Copyright / author |', '|---|---|---|---|---|'];
  for (const r of list) lines.push(`| ${esc(r.name)} | ${esc(r.version)} | ${esc(r.license)} | ${[...r.projects].join(', ')} | ${esc(r.copyright) || 'see the package LICENSE file'} |`);
  fs.writeFileSync(process.argv[notices + 1], lines.join('\n') + '\n');
}
const byLicense = {};
for (const r of rows) byLicense[r.license] = (byLicense[r.license] || 0) + 1;
console.log(`production packages: ${rows.length}`);
console.log(Object.entries(byLicense).sort((a, b) => b[1] - a[1]).map(([l, n]) => `  ${l}: ${n}`).join('\n'));
const flagged = rows.filter((r) => !r.permissive);
console.log(`\nneeds review (${flagged.length}):`);
for (const r of flagged) console.log(`  [${r.project}] ${r.name}@${r.version} — ${r.license}${r.optional ? ' (optional)' : ''}`);
