import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fa from './locales/fa.json';

type Tree = string | Tree[] | { [k: string]: Tree };

/** Every leaf path, with arrays flattened by index so list lengths must match too. */
function leaves(o: Tree, pre = ''): [string, string][] {
  if (typeof o === 'string') return [[pre, o]];
  if (Array.isArray(o)) return o.flatMap((v, i) => leaves(v, `${pre}[${i}]`));
  return Object.entries(o).flatMap(([k, v]) => leaves(v, pre ? `${pre}.${k}` : k));
}
const placeholders = (s: string) => (s.match(/{{\s*\w+\s*}}/g) || []).map((p) => p.replace(/\s/g, '')).sort();

describe('i18n dictionaries (en / fa)', () => {
  const enLeaves = new Map(leaves(en as Tree));
  const faLeaves = new Map(leaves(fa as Tree));

  it('have exactly the same keys and list lengths', () => {
    const missingInFa = [...enLeaves.keys()].filter((k) => !faLeaves.has(k));
    const missingInEn = [...faLeaves.keys()].filter((k) => !enLeaves.has(k));
    expect(missingInFa, 'keys missing in fa.json').toEqual([]);
    expect(missingInEn, 'keys missing in en.json').toEqual([]);
  });

  it('have no empty strings', () => {
    for (const [k, v] of [...enLeaves, ...faLeaves]) expect(v.trim(), k).not.toBe('');
  });

  it('use the same interpolation placeholders in both languages', () => {
    for (const [k, v] of enLeaves) expect(placeholders(faLeaves.get(k) || ''), k).toEqual(placeholders(v));
  });

  it('actually translate: most Persian strings contain Persian script', () => {
    const persian = /[\u0600-\u06FF]/;
    const fa = [...faLeaves.values()];
    const translated = fa.filter((v) => persian.test(v)).length;
    expect(translated / fa.length).toBeGreaterThan(0.9);
  });

  it('keep English free of Persian script (except the language name)', () => {
    const persian = /[\u0600-\u06FF]/;
    const leaks = [...enLeaves].filter(([k, v]) => persian.test(v) && !/(^|\.)persian$/.test(k));
    expect(leaks).toEqual([]);
  });
});
