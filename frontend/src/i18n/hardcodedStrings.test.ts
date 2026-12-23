import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard: visible UI text on the web app must come from the i18n dictionaries.
 * Flags Latin-script JSX text and Latin string literals in user-facing props.
 * Brand names and platform names are allowed.
 */
const ROOT = join(__dirname, '..');
const DIRS = ['pages', 'components', 'explore', 'launch', 'showcase', 'cosmos'];
const ALLOWED = [
  /^SINA( AI)?( STUDIO)?$/, /^AI( STUDIO| UNIVERSE)?$/, /^SINA (AI )?STUDIO( AI)?$/, /^SINA AI STUDIO( — Safarpour)?$/,
  /^(Windows|Linux|macOS|Android|iOS)$/, /^SINA STUDIO$/,
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [p] : [];
  });
}

const isCode = (s: string) => /[=&|(){};?:`]|=>/.test(s) || /^(Promise|Pick|Record|Array|Partial|Omit|Set|Map)$/.test(s.trim());
const allowed = (s: string) => ALLOWED.some((r) => r.test(s.trim()));

function offenders(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  const out: string[] = [];
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('import ')) return;
    for (const m of line.matchAll(/>([^<>{}]*[A-Za-z]{2,}[^<>{}]*)</g)) {
      const text = m[1].trim();
      if (text && !isCode(text) && !allowed(text)) out.push(`${i + 1}: ${text}`);
    }
    for (const m of line.matchAll(/\b(?:aria-label|placeholder|title|alt|label|helperText)="([^"]*[A-Za-z]{2,}[^"]*)"/g)) {
      if (!allowed(m[1])) out.push(`${i + 1}: ${m[0]}`);
    }
    // JSX text on its own line, between a tag that just opened and the next.
    const prev = lines.slice(0, i).reverse().find((l) => l.trim() !== '')?.trim() ?? '';
    if (/^[A-Z][A-Za-z ,.'!-]*[a-z][A-Za-z ,.'!-]*$/.test(trimmed) && /^<[A-Za-z][^>]*>$|^<[A-Za-z][\s\S]*[^=]>$/.test(prev) && !allowed(trimmed)) {
      out.push(`${i + 1}: ${trimmed}`);
    }
    for (const m of line.matchAll(/\b(?:setError|setSuccess|setMessage|setNotice)\(\s*'([^']*[A-Za-z]{3,}[^']*)'/g)) out.push(`${i + 1}: ${m[0]}`);
    for (const m of line.matchAll(/new Error\(\s*'([^']*[A-Za-z]{3,} [^']*)'/g)) out.push(`${i + 1}: ${m[0]}`);
  });
  return out.map((o) => `${relative(ROOT, file)}:${o}`);
}

describe('no hard-coded UI strings', () => {
  it('pages and components take their visible copy from the dictionaries', () => {
    const all = DIRS.flatMap((d) => files(join(ROOT, d))).flatMap(offenders);
    expect(all).toEqual([]);
  });
});
