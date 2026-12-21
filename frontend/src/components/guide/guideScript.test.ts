import { describe, expect, it } from 'vitest';
import { guideLine, guideScript } from './guideScript';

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
});
