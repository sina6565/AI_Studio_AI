import { describe, expect, it } from 'vitest';
import { anyOnScreen, guideLine, guideScript } from './guideScript';

describe('SINA guide script', () => {
  it('never opens by itself (docked, collapsed by default)', () => {
    for (const p of ['/', '/dashboard', '/showcase', '/studio/audio', '/about']) expect(guideScript(p).autoOpen).toBe(false);
  });
  it('never shows an empty line', () => {
    const tr = (k: string) => ({ greet: 'Hi', blank: '  ' } as Record<string, string>)[k] ?? k;
    expect(guideLine('greet', tr, 'F')).toBe('Hi');
    expect(guideLine('blank', tr, 'F')).toBe('F');
    expect(guideLine('missing', tr, 'F')).toBe('F');
    expect(guideLine(undefined, tr, 'F')).toBe('F');
  });
  it('tucks away while an early-access form is on screen', () => {
    const box = (top: number, h = 200) => ({ top, bottom: top + h, width: 300, height: h });
    expect(anyOnScreen([box(500)], 800)).toBe(true);
    expect(anyOnScreen([box(900)], 800)).toBe(false);
    expect(anyOnScreen([box(-400)], 800)).toBe(false);
    expect(anyOnScreen([{ top: 10, bottom: 10, width: 0, height: 0 }], 800)).toBe(false);
    expect(anyOnScreen([], 800)).toBe(false);
  });
});
