import { AMBIENCE_FILES, SOUND_FILES, resolveSoundPref, soundGap } from '../sound/sounds';

describe('SINA mobile sound system', () => {
  it('ships distinct original music beds for the main app environments', () => {
    expect(Object.keys(AMBIENCE_FILES).sort()).toEqual(['home', 'studio', 'workspace']);
    expect(AMBIENCE_FILES.home).toBeDefined();
    expect(AMBIENCE_FILES.studio).toBeDefined();
    expect(AMBIENCE_FILES.workspace).toBeDefined();
  });

  it('keeps all seven interaction cues bundled for mobile', () => {
    expect(Object.keys(SOUND_FILES).sort()).toEqual([
      'chart', 'click', 'servo', 'success', 'transition', 'whoosh', 'zoom',
    ]);
  });

  it('respects the saved sound preference before reduced-motion defaults', () => {
    expect(resolveSoundPref('on', true)).toBe(true);
    expect(resolveSoundPref('off', false)).toBe(false);
    expect(resolveSoundPref(null, true)).toBe(false);
    expect(resolveSoundPref(null, false)).toBe(true);
  });

  it('throttles rapid repeat taps without muting other sound types', () => {
    expect(soundGap('click')).toBeLessThan(soundGap('transition'));
    expect(soundGap('click')).toBe(60);
    expect(soundGap('chart')).toBe(400);
  });
});
