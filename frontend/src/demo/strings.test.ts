import { describe, expect, it } from 'vitest';
import { DEMO_STRINGS } from './strings';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`])).sort();
}

describe('demo strings', () => {
  it('has the same keys in English and Persian', () => {
    expect(keys(DEMO_STRINGS.fa)).toEqual(keys(DEMO_STRINGS.en));
  });

  it('labels the page as a preview, never as release-ready', () => {
    expect(DEMO_STRINGS.en.ribbon).toMatch(/preview/i);
    expect(DEMO_STRINGS.en.footer2).toMatch(/not release-ready/i);
    expect(DEMO_STRINGS.fa.ribbon).toContain('پیش‌نمایش');
  });
});
