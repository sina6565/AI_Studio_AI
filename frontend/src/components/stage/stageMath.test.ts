import { describe, expect, it } from 'vitest';
import { activePanel, assemblyPhase, chipPoint, panelProgress } from './stageMath';

describe('world stage maths', () => {
  it('spreads six chips evenly around the platform and mirrors for RTL', () => {
    const pts = Array.from({ length: 6 }, (_, i) => chipPoint(i, 6, 0, 200, 60));
    const front = pts.filter((p) => p.depth > 0).length;
    expect(front).toBeGreaterThanOrEqual(2);
    expect(pts[0].y).toBeCloseTo(60);
    expect(chipPoint(1, 6, 0, 200, 60, true).x).toBeCloseTo(-chipPoint(1, 6, 0, 200, 60, false).x);
    for (const p of pts) {
      expect(p.scale).toBeGreaterThanOrEqual(0.72);
      expect(p.opacity).toBeLessThanOrEqual(1);
    }
  });

  it('measures panel progress and picks the centred panel', () => {
    expect(panelProgress(0, 800, 800)).toBeCloseTo(0);
    expect(panelProgress(800, 800, 800)).toBeCloseTo(-1);
    expect(panelProgress(-5000, 800, 800)).toBe(1);
    expect(activePanel([-0.9, -0.1, 0.7])).toBe(1);
    expect(activePanel([-0.9, 0.8])).toBe(-1);
  });

  it('builds the character model wireframe → mesh → textured, then lifts it away', () => {
    expect(assemblyPhase(1).phase).toBe(0);
    expect(assemblyPhase(1).build).toBeLessThan(1);
    expect(assemblyPhase(4).build).toBe(1);
    expect(assemblyPhase(7).phase).toBe(1);
    expect(assemblyPhase(10).phase).toBe(2);
    expect(assemblyPhase(13.5).build).toBeCloseTo(0.5);
    expect(assemblyPhase(14 + 7).phase).toBe(1);
  });
});
