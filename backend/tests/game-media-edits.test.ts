import { DEFAULT_MEDIA_SPEC, gameMediaSpecSchema } from '../src/game/media';
import { applyMediaEdits, parseMediaEdits, MediaEditOp } from '../src/game/media/mediaEdits';
import { parseEditPrompt } from '../src/game/godot/editPlan';

const kinds = (p: string): string[] => parseMediaEdits(p).map((o) => o.kind + ('mood' in o ? `:${o.mood}` : '') + ('on' in o ? `:${o.on}` : '') + ('delta' in o ? `:${o.delta}` : ''));
const opts = { baseSeed: 'abc123', version: 2 };

describe('parseMediaEdits', () => {
  it.each<[string, string[]]>([
    ['no music', ['music:false']],
    ['without music please', ['music:false']],
    ['بدون موسیقی', ['music:false']],
    ['موسیقی را خاموش کن', ['music:false']],
    ['mute the sound effects', ['sfx:false']],
    ['بدون افکت صوتی', ['sfx:false']],
    ['make the game silent', ['silence']],
    ['بی‌صدا', ['silence']],
    ['spookier music', ['mood:spooky']],
    ['موسیقی ترسناک', ['mood:spooky']],
    ['epic music', ['mood:epic']],
    ['موسیقی حماسی', ['mood:epic']],
    ['calm background music', ['mood:calm']],
    ['louder music', ['music_volume:1']],
    ['quieter sound effects', ['sfx_volume:-1']],
    ['موسیقی را کمتر کن', ['music_volume:-1']],
    ['no pixel art', ['sprites:false']],
    ['a different music', ['new_seed']],
    ['موسیقی جدید', ['new_seed']],
  ])('%s → %j', (prompt, expected) => {
    expect(kinds(prompt)).toEqual(expected);
  });

  it('reads the mood only from the music clause', () => {
    expect(kinds('faster, with epic music')).toContain('mood:epic');
    expect(kinds('make it spooky and faster')).toEqual([]);
    expect(kinds('night')).toEqual([]);
  });

  it('does not set a mood when music is being removed', () => {
    expect(kinds('no epic music')).toEqual(['music:false']);
  });

  it('never fires on pure gameplay edits', () => {
    for (const p of ['faster', 'more enemies', 'سریع‌تر', 'رنگ آبی', '20 stars', 'make it harder']) expect(parseMediaEdits(p)).toEqual([]);
  });

  it('does not disturb the gameplay parser', () => {
    expect(parseEditPrompt('spookier music').map((o) => o.kind)).toEqual([]);
  });
});

describe('applyMediaEdits', () => {
  it('turns music and sfx off and on within the schema', () => {
    const off = applyMediaEdits(DEFAULT_MEDIA_SPEC, parseMediaEdits('no music and no sound effects'), opts);
    expect(off.spec.music).toBe(false);
    expect(off.spec.sfx).toBe(false);
    expect(off.applied).toEqual(['no music', 'no sound effects']);
    const on = applyMediaEdits(off.spec, parseMediaEdits('add music'), opts);
    expect(on.spec.music).toBe(true);
  });

  it('silence mutes both and reports an already-silent game', () => {
    const silent = applyMediaEdits(DEFAULT_MEDIA_SPEC, [{ kind: 'silence' }], opts);
    expect(silent.spec).toMatchObject({ music: false, sfx: false });
    expect(applyMediaEdits(silent.spec, [{ kind: 'silence' }], opts).ignored[0].reason).toMatch(/already silent/);
  });

  it('changes the mood only while music is on', () => {
    expect(applyMediaEdits(DEFAULT_MEDIA_SPEC, [{ kind: 'mood', mood: 'spooky' }], opts).spec.mood).toBe('spooky');
    const noMusic = { ...DEFAULT_MEDIA_SPEC, music: false };
    const r = applyMediaEdits(noMusic, [{ kind: 'mood', mood: 'epic' }], opts);
    expect(r.applied).toEqual([]);
    expect(r.ignored[0].reason).toMatch(/music is off/);
  });

  it('keeps volumes within 0..1', () => {
    let spec = DEFAULT_MEDIA_SPEC;
    for (let i = 0; i < 10; i += 1) spec = applyMediaEdits(spec, [{ kind: 'music_volume', delta: 1 }], opts).spec;
    expect(spec.musicVolume).toBe(1);
    expect(applyMediaEdits(spec, [{ kind: 'music_volume', delta: 1 }], opts).ignored[0].reason).toMatch(/limit/);
    for (let i = 0; i < 10; i += 1) spec = applyMediaEdits(spec, [{ kind: 'sfx_volume', delta: -1 }], opts).spec;
    expect(spec.sfxVolume).toBe(0);
  });

  it('derives a reproducible valid seed for "different music"', () => {
    const a = applyMediaEdits(DEFAULT_MEDIA_SPEC, [{ kind: 'new_seed' }], opts);
    const b = applyMediaEdits(DEFAULT_MEDIA_SPEC, [{ kind: 'new_seed' }], opts);
    expect(a.spec.seed).toBe('abc123:v2');
    expect(a.spec.seed).toBe(b.spec.seed);
    expect(gameMediaSpecSchema.safeParse(a.spec).success).toBe(true);
    // A second remix replaces the version suffix instead of growing the seed.
    expect(applyMediaEdits(a.spec, [{ kind: 'new_seed' }], { baseSeed: a.spec.seed!, version: 3 }).spec.seed).toBe('abc123:v3');
  });

  it('refuses edits on a game built without media', () => {
    const r = applyMediaEdits({ ...DEFAULT_MEDIA_SPEC, enabled: false }, [{ kind: 'music', on: true } as MediaEditOp], opts);
    expect(r.applied).toEqual([]);
    expect(r.ignored[0].reason).toMatch(/without the media layer/);
  });
});
