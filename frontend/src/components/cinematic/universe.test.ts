import { describe, expect, it } from 'vitest';
import { WORLDS } from './worlds';
import { CORE_CAM, DIVE_ZOOM, HERO_CAM, PHASE, SPOTS, cameraAt, closeCam, portalRadius, project, stepsLit } from './universe';
import { DIVE_END, JOURNEY_TOTAL, WORLD_LEN, worldFocusU, worldStart } from './journey';

const keys = WORLDS.map((w) => w.key);
const view = { R: 140, vh: 900, rtl: false };

describe('universe camera', () => {
  it('starts on the hero framing and reaches the energy core before the first world', () => {
    expect(cameraAt(0, keys, view)).toMatchObject({ ...HERO_CAM, world: -1 });
    const c = cameraAt(DIVE_END - 0.05, keys, view);
    expect(c.k).toBeCloseTo(CORE_CAM.k, 5);
    expect(c.world).toBe(-1);
  });

  it('flies into every planet in order, centring it and opening its world', () => {
    keys.forEach((k, i) => {
      const atClose = cameraAt(worldStart(i) + WORLD_LEN * PHASE.approach - 1e-6, keys, view);
      const close = closeCam(k, view);
      expect(atClose.fx).toBeCloseTo(close.fx, 3);
      expect(atClose.fy).toBeCloseTo(close.fy, 3);
      // the planet fills ~70% of the viewport height
      expect(SPOTS[k].d * view.R * atClose.k).toBeCloseTo(0.7 * view.vh, 0);
      const inside = cameraAt(worldFocusU(i), keys, view);
      expect(inside.world).toBe(i);
      expect(inside.reveal).toBe(1);
      const p = project(inside, SPOTS[k].x, SPOTS[k].y, { x: 600, y: 360 }, { w: 1440, h: 900 }, view.R);
      expect(p.x).toBeCloseTo(720, 3);
      expect(p.y).toBeCloseTo(450, 3);
    });
  });

  it('is continuous: no jumps along the whole journey', () => {
    let prev = cameraAt(0, keys, view);
    for (let u = 0.01; u <= JOURNEY_TOTAL; u += 0.01) {
      const c = cameraAt(u, keys, view);
      // v3 dives 16× into each planet, so a 1%-of-a-viewport scroll step may move the zoom a bit more.
      expect(Math.abs(Math.log(c.k / prev.k))).toBeLessThan(0.36);
      expect(Math.abs(c.fx - prev.fx)).toBeLessThan(0.3);
      expect(Math.abs(c.center - prev.center)).toBeLessThan(0.1);
      prev = c;
    }
  });

  it('mirrors the composition for Persian (RTL)', () => {
    const c = closeCam('game', { ...view, rtl: true });
    expect(c.fx).toBeCloseTo(-SPOTS.game.x, 6);
  });

  it('lights the six steps one by one while inside a world', () => {
    expect(stepsLit(worldStart(0) + 0.1, 0)).toBe(0);
    expect(stepsLit(worldFocusU(0) + 0.2, 0)).toBe(6);
    let prev = 0;
    for (let u = worldStart(2); u < worldStart(3); u += 0.02) {
      const n = stepsLit(u, 2);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });

  it('dives all the way into the planet (v3: slower, deeper zoom)', () => {
    expect(WORLD_LEN).toBeGreaterThanOrEqual(2.4);
    keys.forEach((k, i) => {
      const close = closeCam(k, view);
      const inside = cameraAt(worldFocusU(i), keys, view);
      expect(inside.k).toBeCloseTo(close.k * DIVE_ZOOM, 3);
      // the planet is far wider than the screen: the camera is inside it
      expect(SPOTS[k].d * view.R * inside.k).toBeGreaterThan(view.vh * 8);
    });
  });

  it('opens the world first through the planet disk, then full screen', () => {
    expect(portalRadius(0, 200, 900)).toBe(0);
    expect(portalRadius(0.1, 200, 900)).toBeCloseTo(194, 5);
    expect(portalRadius(1, 200, 900)).toBe(900);
    let prev = 0;
    for (let o = 0.05; o <= 1; o += 0.05) {
      const r = portalRadius(o, 200, 900);
      expect(r).toBeGreaterThanOrEqual(prev);
      expect(r).toBeLessThanOrEqual(900);
      prev = r;
    }
  });
});
