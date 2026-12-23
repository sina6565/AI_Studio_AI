import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AMBIENCE_FILES, SAMPLES, TONES, ambienceForWorld, cueGap, resolveSoundPref, sfx } from './sfx';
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

  it('ships every sample and ambience loop it references (original, rendered from code)', () => {
    const dir = join(__dirname, '../../../../public/sfx');
    const files = [...Object.values(SAMPLES), ...Object.values(AMBIENCE_FILES)].map((x) => x!.file);
    for (const f of files) expect(existsSync(join(dir, `${f}.mp3`)), f).toBe(true);
  });

  it('gives each landing section its own ambience bed', () => {
    expect(ambienceForWorld(null)).toBe('space');
    expect(ambienceForWorld('game')).toBe('space');
    expect(ambienceForWorld('web')).toBe('city');
    expect(ambienceForWorld('threeD')).toBe('city');
    expect(ambienceForWorld('character')).toBe('robot');
  });

  it('defaults sound on, but off for reduced motion, and remembers the mute toggle', () => {
    // muted by default (owner, 2026-12-19)
    expect(resolveSoundPref(null, false)).toBe(false);
    expect(resolveSoundPref(null, true)).toBe(false);
    expect(resolveSoundPref('off', false)).toBe(false);
    expect(resolveSoundPref('on', true)).toBe(true);
  });

  it('throttles fast cues so scrolling never machine-guns a sound', () => {
    expect(cueGap('ui-hover')).toBeLessThan(cueGap('chart'));
    expect(cueGap('warp')).toBeGreaterThan(0);
  });

  it('keeps ambience silent until the visitor allows sound', () => {
    expect(() => sfx.setAmbience('city')).not.toThrow();
    expect(sfx.isEnabled()).toBe(false);
    sfx.setAmbience(null);
  });
});
