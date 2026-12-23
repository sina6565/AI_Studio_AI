import { describe, expect, it } from 'vitest';
import { focusDuration, focusTarget, isOrbitEnterState, ORBIT_FOCUS_MS } from './orbitFocus';

describe('home orbit fly-in (matches the mobile Home)', () => {
  it('takes the same slow 1.6 s push as the app, and none with reduced motion', () => {
    expect(ORBIT_FOCUS_MS).toBe(1600);
    expect(focusDuration(false)).toBeGreaterThan(ORBIT_FOCUS_MS);
    expect(focusDuration(true)).toBe(0);
  });

  it('moves the chosen planet to the middle of the screen and grows it', () => {
    const from = { left: 100, top: 300, width: 80, height: 80 };
    const t = focusTarget(from, 1440, 900);
    expect(140 + t.dx).toBeCloseTo(720);
    expect(340 + t.dy).toBeCloseTo(900 * 0.44);
    expect(t.end).toBe(450);
    expect(t.scale).toBeCloseTo(450 / 80);
  });

  it('keeps the planet inside a phone screen', () => {
    const t = focusTarget({ left: 10, top: 200, width: 60, height: 60 }, 390, 844);
    expect(t.end).toBeLessThanOrEqual(390 * 0.62);
  });

  it('recognises the router state the home hands to a world', () => {
    expect(isOrbitEnterState({ orbitEnter: 'game' })).toBe(true);
    expect(isOrbitEnterState(null)).toBe(false);
    expect(isOrbitEnterState({ other: 1 })).toBe(false);
  });
});
