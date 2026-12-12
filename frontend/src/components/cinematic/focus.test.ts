import { afterEach, describe, expect, it, vi } from 'vitest';
import { dollyTarget, focusStore, planetFocusScale } from './focus';

afterEach(() => focusStore.reset());

describe('focusStore', () => {
  it('tracks hover and selection and notifies only on change', () => {
    const fn = vi.fn();
    const off = focusStore.subscribe(fn);
    focusStore.hover(2);
    focusStore.hover(2);
    expect(fn).toHaveBeenCalledTimes(1);
    focusStore.select(4);
    expect(focusStore.get()).toEqual({ hovered: 2, selected: 4 });
    focusStore.unhover(3); // not the hovered one: no change
    expect(focusStore.get().hovered).toBe(2);
    focusStore.unhover(2);
    focusStore.clear();
    expect(focusStore.get()).toEqual({ hovered: -1, selected: -1 });
    off();
    focusStore.select(1);
    expect(fn).toHaveBeenCalledTimes(4);
  });
});

describe('dollyTarget', () => {
  it('stops a fixed number of radii from the planet, towards the camera, looking at it', () => {
    const { pos, look } = dollyTarget([6, 0, 0], [0, 0, 20], 0.8, 5);
    const dist = Math.hypot(pos[0] - 6, pos[1] - 0.48, pos[2]);
    expect(dist).toBeCloseTo(4, 5);
    expect(pos[2]).toBeGreaterThan(0);
    expect(look[0]).toBe(6);
    expect(look[1]).toBeCloseTo(0.28, 5);
  });

  it('never returns NaN when the camera sits on the planet', () => {
    const { pos } = dollyTarget([1, 1, 1], [1, 1, 1], 1);
    expect(pos.every(Number.isFinite)).toBe(true);
  });
});

describe('planetFocusScale', () => {
  it('grows on hover and more when selected', () => {
    expect(planetFocusScale(false, false)).toBe(1);
    expect(planetFocusScale(true, false)).toBeGreaterThan(1);
    expect(planetFocusScale(true, true)).toBeGreaterThan(planetFocusScale(true, false));
  });
});
