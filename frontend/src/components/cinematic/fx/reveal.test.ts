// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installReveal, isChartLike } from './reveal';
import { sfx } from './sfx';
import { ORB_TRICKS, TRICK_EVERY_MS, TRICK_LENGTH_MS, trickAt } from '../../guide/SinaOrb';

type IOCb = (entries: { isIntersecting: boolean; target: Element }[]) => void;

describe('app-wide reveal', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('does nothing (everything stays visible) without IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    document.body.innerHTML = '<div class="gp">x</div>';
    const stop = installReveal();
    expect(document.querySelector('.rv-wait')).toBeNull();
    stop();
  });

  it('hides below-the-fold panels until they scroll in, then draws charts with the chart sound', () => {
    let cb: IOCb = () => undefined;
    const observed: Element[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(fn: IOCb) { cb = fn; }
      observe(el: Element) { observed.push(el); }
      unobserve() { /* noop */ }
      disconnect() { /* noop */ }
    });
    document.body.innerHTML = '<section class="gp" id="p"></section><div class="sx-progress" id="c"><i></i></div>';
    // jsdom lays nothing out: put both below the fold.
    for (const el of document.querySelectorAll('#p, #c')) {
      (el as HTMLElement).getBoundingClientRect = () => ({ top: 5000, bottom: 5100 } as DOMRect);
    }
    const cue = vi.fn();
    const off = sfx.on(cue);
    const stop = installReveal();
    expect(observed).toHaveLength(2);
    expect(document.getElementById('p')).toHaveProperty('className', 'gp rv-wait');
    cb([{ isIntersecting: true, target: document.getElementById('p')! }]);
    expect(document.getElementById('p')!.classList.contains('rv-in')).toBe(true);
    expect(cue).not.toHaveBeenCalledWith('chart', undefined);
    cb([{ isIntersecting: true, target: document.getElementById('c')! }]);
    expect(cue).toHaveBeenCalledWith('chart', undefined);
    off();
    stop();
  });

  it('knows which elements are charts', () => {
    const div = document.createElement('div');
    div.className = 'hud-gauge';
    expect(isChartLike(div)).toBe(true);
    div.className = 'gp';
    expect(isChartLike(div)).toBe(false);
    div.setAttribute('data-reveal', 'chart');
    expect(isChartLike(div)).toBe(true);
  });
});

describe('SINA guide robot tricks (web)', () => {
  it('cycles spin → orbit → flip, shorter than the gap between tricks', () => {
    expect(ORB_TRICKS).toEqual(['spin', 'orbit', 'flip']);
    expect([0, 1, 2, 3, -1].map(trickAt)).toEqual(['spin', 'orbit', 'flip', 'spin', 'flip']);
    expect(TRICK_LENGTH_MS).toBeLessThan(TRICK_EVERY_MS);
  });
});
