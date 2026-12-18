import { describe, expect, it } from 'vitest';
import { ORBIT_LAP_SECONDS, ORBIT_TILT, orbitPoint, tiltFor } from './orbit';

describe('hero orbit maths', () => {
  it('spreads six worlds around the ring', () => {
    const pts = Array.from({ length: 6 }, (_, i) => orbitPoint(i, 6, 0, 500));
    const xs = pts.map((p) => Math.round(p.x));
    expect(new Set(xs).size).toBe(6);
    for (const p of pts) expect(Math.hypot(p.x / 500, p.y / (500 * ORBIT_TILT))).toBeCloseTo(1, 5);
  });

  it('makes the far side smaller, dimmer and blurred and stacks it behind the emblem', () => {
    const pts = Array.from({ length: 36 }, (_, i) => orbitPoint(i, 36, 0, 500));
    const far = pts.reduce((a, b) => (b.depth < a.depth ? b : a));
    const near = pts.reduce((a, b) => (b.depth > a.depth ? b : a));
    expect(far.scale).toBeLessThan(near.scale);
    expect(far.light).toBeLessThan(near.light);
    expect(far.blur).toBeGreaterThan(0);
    expect(near.blur).toBe(0);
    expect(far.z).toBeLessThan(near.z);
  });

  it('completes one lap per ORBIT_LAP_SECONDS and mirrors for RTL', () => {
    const a = orbitPoint(0, 6, 0, 400);
    const b = orbitPoint(0, 6, ORBIT_LAP_SECONDS, 400);
    expect(b.x).toBeCloseTo(a.x, 5);
    expect(orbitPoint(2, 6, 0, 400, true).x).toBeCloseTo(-orbitPoint(2, 6, 0, 400).x, 5);
  });

  it('caps card tilt', () => {
    expect(tiltFor(3, -3, 8)).toEqual({ rx: 8, ry: 8 });
    expect(tiltFor(0, 0).rx).toBeCloseTo(0);
  });
});
