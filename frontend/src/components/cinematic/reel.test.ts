import { describe, expect, it } from 'vitest';
import { REEL_PATH } from '../brand/SinaReelMark';
import { REEL_SEGMENTS, polylineLength, reelCurvePoints, reelPoint2D } from './reel';

describe('film-reel S geometry', () => {
  it('matches the vector mark path exactly', () => {
    const [first, ...rest] = REEL_SEGMENTS;
    const d = `M${first[0].join(' ')} ` + [first, ...rest].map((s) => `C${s.slice(1).map((p) => p.join(' ')).join(' ')}`).join(' ');
    expect(d).toBe(REEL_PATH);
  });

  it('starts and ends at the path endpoints', () => {
    expect(reelPoint2D(0)).toEqual([88, 25]);
    const end = reelPoint2D(1);
    expect(end[0]).toBeCloseTo(29, 3);
    expect(end[1]).toBeCloseTo(94, 3);
  });

  it('samples a continuous, centred 3D curve that bulges towards the camera', () => {
    const pts = reelCurvePoints(180, { scale: 1.6, depth: 2.2, bulge: 0.5 });
    expect(pts).toHaveLength(180);
    const len = polylineLength(pts);
    for (let i = 1; i < pts.length; i += 1) {
      const step = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      expect(step).toBeLessThan((len / 179) * 3);
    }
    for (const [x, y, z] of pts) {
      expect(Math.abs(x)).toBeLessThanOrEqual(1.6);
      expect(Math.abs(y)).toBeLessThanOrEqual(1.6);
      expect(z).toBeGreaterThanOrEqual(2.2 - 1e-9);
      expect(z).toBeLessThanOrEqual(2.7 + 1e-9);
    }
  });
});
