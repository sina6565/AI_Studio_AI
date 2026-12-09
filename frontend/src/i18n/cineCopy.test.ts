import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fa from './locales/fa.json';

type Tree = string | Tree[] | { [k: string]: Tree };

function keys(o: Tree, pre = ''): string[] {
  if (typeof o === 'string') return [pre];
  if (Array.isArray(o)) return [`${pre}[${o.length}]`];
  return Object.entries(o).flatMap(([k, v]) => keys(v, `${pre}.${k}`));
}
function strings(o: Tree): string[] {
  if (typeof o === 'string') return [o];
  if (Array.isArray(o)) return o.flatMap(strings);
  return Object.values(o).flatMap(strings);
}

describe('cinematic landing copy (en/fa)', () => {
  const enCine = (en as unknown as { cine: Tree }).cine;
  const faCine = (fa as unknown as { cine: Tree }).cine;

  it('has the same keys and list lengths in both languages', () => {
    expect(keys(faCine).sort()).toEqual(keys(enCine).sort());
  });

  it('writes Persian with half-spaces and Persian digits, never ASCII digits', () => {
    const all = strings(faCine).filter((s) => !s.includes('sina.studio') && !s.includes('{{'));
    for (const s of all) expect(s, s).not.toMatch(/[0-9]/);
    // Compound words use ZWNJ (U+200C), not a plain space or joined letters.
    const joined = all.join(' ');
    for (const w of ['جهان‌ها', 'وب‌سایت', 'سه‌بعدی', 'می‌شود', 'به‌زودی']) expect(joined).toContain(w);
    expect(joined).not.toMatch(/جهان ها|وب سایت|سه بعدی|می شود/);
  });
});
