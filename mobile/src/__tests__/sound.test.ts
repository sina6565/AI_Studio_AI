import { AMBIENCE_FILES, ORBIT_GAP_MS, SOUND_FILES, SOUND_GAIN, resolveSoundPref, soundGap } from '../sound/sounds';

describe('SINA mobile sound system', () => {
  it('ships a soft Home score and a distinct score for every world', () => {
    expect(Object.keys(AMBIENCE_FILES).sort()).toEqual(['audio', 'character', 'game', 'home', 'studio', 'threeD', 'video', 'web', 'workspace']);
    for (const v of Object.values(AMBIENCE_FILES)) expect(v).toBeDefined();
  });

  it('bundles the interaction cues plus the soft v2 motion kit (swoosh, orbit, settle)', () => {
    expect(Object.keys(SOUND_FILES).sort()).toEqual([
      'chart', 'click', 'orbit', 'servo', 'settle', 'success', 'swoosh', 'transition', 'whoosh', 'zoom',
    ]);
  });

  it('keeps every cue subtle and the orbit pass rare', () => {
    for (const g of Object.values(SOUND_GAIN)) expect(g).toBeLessThanOrEqual(0.35);
    expect(SOUND_GAIN.orbit).toBeLessThan(SOUND_GAIN.swoosh);
    expect(soundGap('orbit')).toBe(ORBIT_GAP_MS);
    expect(ORBIT_GAP_MS).toBeGreaterThanOrEqual(10000);
  });

  it('stays muted until the user taps sound on (then remembers it)', () => {
    expect(resolveSoundPref('on', true)).toBe(true);
    expect(resolveSoundPref('on', false)).toBe(true);
    expect(resolveSoundPref('off', false)).toBe(false);
    expect(resolveSoundPref(null, true)).toBe(false);
    expect(resolveSoundPref(null, false)).toBe(false);
  });

  it('throttles rapid repeat taps without muting other sound types', () => {
    expect(soundGap('click')).toBeLessThan(soundGap('transition'));
    expect(soundGap('click')).toBe(60);
    expect(soundGap('chart')).toBe(400);
  });
});

describe('section music crossfade', () => {
  it('crossfades from Home into a world and never plays while muted', async () => {
    jest.useFakeTimers();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const audio = require('expo-audio') as { createAudioPlayer: jest.Mock };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { sound, MUSIC_VOLUME, CROSSFADE_MS } = require('../sound/sounds') as typeof import('../sound/sounds');
    audio.createAudioPlayer.mockClear();
    await sound.setEnabled(false);
    sound.setAmbience('home');
    expect(audio.createAudioPlayer).not.toHaveBeenCalled();
    await sound.setEnabled(true);
    expect(audio.createAudioPlayer).toHaveBeenCalledTimes(1);
    const home = audio.createAudioPlayer.mock.results[0].value;
    expect(home.volume).toBeCloseTo(MUSIC_VOLUME);
    sound.setReduceMotion(false);
    sound.setAmbience('game');
    const game = audio.createAudioPlayer.mock.results[1].value;
    expect(game.volume).toBe(0);
    jest.advanceTimersByTime(CROSSFADE_MS + 200);
    expect(game.volume).toBeCloseTo(MUSIC_VOLUME);
    expect(home.volume).toBe(0);
    expect(home.remove).toHaveBeenCalled();
    await sound.setEnabled(false);
    jest.useRealTimers();
  });
});
