import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOOT_POSTER_ID, NARROW_QUERY, POSTERS, posterFor } from './poster';

describe('hero poster', () => {
  it('picks the portrait poster on narrow screens in both languages', () => {
    expect(posterFor(true, false)).toBe(POSTERS.mobile);
    expect(posterFor(true, true)).toBe(POSTERS.mobile);
  });

  it('picks the poster framed for the reading direction on wide screens', () => {
    expect(posterFor(false, false)).toBe(POSTERS.en);
    expect(posterFor(false, true)).toBe(POSTERS.fa);
  });

  it('ships every poster file', () => {
    for (const src of Object.values(POSTERS)) {
      const file = resolve(__dirname, '../../../public', src.replace(/^\//, ''));
      expect(readFileSync(file).byteLength).toBeGreaterThan(10_000);
    }
  });

  it('keeps the boot poster (index.html + public/boot-poster.js) in sync with the React poster', () => {
    const html = readFileSync(resolve(__dirname, '../../../index.html'), 'utf8');
    const boot = readFileSync(resolve(__dirname, '../../../public/boot-poster.js'), 'utf8');
    // Outside #root, so React never replaces it; the script runs right after it.
    expect(html.indexOf(`id="${BOOT_POSTER_ID}"`)).toBeGreaterThan(-1);
    expect(html.indexOf(`id="${BOOT_POSTER_ID}"`)).toBeLessThan(html.indexOf('src="/boot-poster.js"'));
    expect(html.indexOf('src="/boot-poster.js"')).toBeLessThan(html.indexOf('id="root"'));
    expect(html).toContain(`href="${POSTERS.mobile}"`);
    expect(boot).toContain(`getElementById('${BOOT_POSTER_ID}')`);
    expect(boot).toContain(NARROW_QUERY);
    for (const src of Object.values(POSTERS)) expect(boot).toContain(src);
  });
});
