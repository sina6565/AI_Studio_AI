import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { filmFor } from './film';

const pub = path.resolve(__dirname, '../../../public');

describe('demo film', () => {
  it('plays the Persian v2 film in Persian and the English film otherwise', () => {
    expect(filmFor('fa').mp4).toMatch(/sina-film-fa-720\.mp4$/);
    expect(filmFor('en').mp4).toMatch(/sina-film-en-720\.mp4$/);
    expect(filmFor(undefined).lang).toBe('en');
  });

  it('ships web-sized files (≤ 6 MB each) with a poster frame', () => {
    for (const lang of ['en', 'fa']) {
      const f = filmFor(lang);
      const mp4 = path.join(pub, f.mp4);
      expect(fs.statSync(mp4).size).toBeLessThanOrEqual(6 * 1024 * 1024);
      expect(fs.existsSync(path.join(pub, f.poster))).toBe(true);
    }
  });
});
