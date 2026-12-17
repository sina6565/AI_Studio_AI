import { describe, expect, it, vi } from 'vitest';
import { TONES, sfx } from './sfx';
import { WORLD_FX } from './worldFx';

describe('sound hooks', () => {
  it('broadcasts cues to listeners while sound stays off (nothing autoplays)', () => {
    const fn = vi.fn();
    const off = sfx.on(fn);
    expect(sfx.isEnabled()).toBe(false);
    sfx.cue('warp');
    sfx.cue('warp'); // throttled
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('warp', undefined);
    off();
    sfx.cue('enter-forge');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('has a synth recipe for every world entry cue', () => {
    for (const fx of Object.values(WORLD_FX)) expect(TONES[fx.cue]).toBeTruthy();
  });

  it('never lets a failing listener break the page', () => {
    const off = sfx.on(() => { throw new Error('boom'); });
    expect(() => sfx.cue('ui-select')).not.toThrow();
    off();
  });
});
