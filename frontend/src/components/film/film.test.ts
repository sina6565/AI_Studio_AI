import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { filmFor } from './film';

const pub = path.resolve(__dirname, '../../../public');

describe('demo film', () => {
  it('plays the official v2 promo: Persian vertical in Persian, English 16:9 otherwise', () => {
    expect(filmFor('fa').mp4).toMatch(/sina-promo-v2-fa-vertical\.mp4$/);
    expect(filmFor('fa').wide).toBe(false);
    expect(filmFor('en').mp4).toMatch(/sina-promo-v2-en\.mp4$/);
    expect(filmFor('en').wide).toBe(true);
    expect(filmFor(undefined).lang).toBe('en');
  });

  it('ships web-sized files (well under 15 MB each: H.264 + WebM) with a poster frame', () => {
    for (const lang of ['en', 'fa']) {
      const f = filmFor(lang);
      for (const file of [f.mp4, f.webm]) expect(fs.statSync(path.join(pub, file)).size).toBeLessThanOrEqual(12 * 1024 * 1024);
      expect(fs.existsSync(path.join(pub, f.poster))).toBe(true);
    }
  });
});
