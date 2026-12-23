/**
 * SINA procedural game media (no Godot needed): sound effects, the music loop,
 * pixel-art sprites, the `media` request section, the engine tool schema and
 * how the templates are wired. Real-Godot checks live in
 * game-media-godot.integration.test.ts.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {
  DEFAULT_MEDIA_SPEC, GENRE_MOODS, GENRE_SPRITES, MEDIA_MANIFEST_RES, MUSIC_MOODS, MediaParams, SFX_KINDS, SPRITE_KINDS,
  generateGameMedia, mediaHasOutput, resolveMood,
} from '../src/game/media';
import { SAMPLE_RATE, encodePng, encodeWav, pngSize, wavSampleCount } from '../src/game/media/encoders';
import { MOOD_STYLES, composeLoop, generateMusicLoop } from '../src/game/media/music';
import { generateSfx } from '../src/game/media/sfx';
import { generateSpriteBitmap } from '../src/game/media/sprites';
import { createRng } from '../src/game/media/rng';
import { gamePromptInputSchema } from '../src/game/godot/gamePlan';
import { GAME_GENRES, GENRE_REGISTRY } from '../src/game/godot/genres/registry';
import { parentMediaSpec } from '../src/game/godot/runner';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import { toolSchemas, VETTED_SCRIPT_IDS } from '../src/engine/types';

const RUNNER = path.resolve(__dirname, '../../tools/godot-engine-runner');
const palette = { player: '#ff8a3d', item: '#ffd23f', obstacle: '#c0392b', floor: '#5a8f3a', wall: '#6b4f3a', sky: '#87ceeb', light: '#fff4d6' };
const params = (over: Partial<MediaParams> = {}): MediaParams => ({
  seed: 'test-seed', genre: 'platformer2d', mood: 'happy', sfx: true, music: true, sprites: true, musicVolume: 0.5, sfxVolume: 0.8, palette, itemShape: 'prism', ...over,
});

function readWav(buf: Buffer): { bits: number; rate: number; channels: number; samples: number[] } {
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
  expect(buf.readUInt16LE(20)).toBe(1); // PCM
  const bits = buf.readUInt16LE(34);
  const dataBytes = buf.readUInt32LE(40);
  expect(buf.length).toBe(44 + dataBytes);
  expect(dataBytes % 2).toBe(0); // RIFF word alignment (Godot's parser needs it)
  const samples: number[] = [];
  for (let i = 0; i < dataBytes / (bits / 8); i += 1) samples.push(bits === 16 ? buf.readInt16LE(44 + i * 2) / 32768 : (buf.readUInt8(44 + i) - 128) / 128);
  return { bits, rate: buf.readUInt32LE(24), channels: buf.readUInt16LE(22), samples };
}

function decodePng(buf: Buffer): { width: number; height: number; rgba: Buffer } {
  expect(buf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const { width, height } = pngSize(buf);
  let off = 8;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) raw.copy(rgba, y * width * 4, y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1));
  return { width, height, rgba };
}

describe('seeded random', () => {
  it('is deterministic per seed and differs between seeds', () => {
    const a = createRng('x');
    const b = createRng('x');
    const c = createRng('y');
    const sa = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(sa);
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true);
    const r = createRng('ints');
    for (let i = 0; i < 200; i += 1) { const v = r.int(3, 7); expect(v >= 3 && v <= 7 && Number.isInteger(v)).toBe(true); }
  });
});

describe('sound effects', () => {
  const LIMITS: Record<string, [number, number]> = {
    jump: [0.1, 0.35], hit: [0.08, 0.3], pickup: [0.12, 0.4], shoot: [0.06, 0.2], explosion: [0.35, 0.9], click: [0.02, 0.1], win: [0.5, 1.2], lose: [0.6, 1.3],
  };
  it.each(SFX_KINDS.map((k) => [k]))('%s is a valid 16-bit mono 22.05 kHz WAV of the right length, loud enough and never clipping', (kind) => {
    const wav = readWav(generateSfx(kind, 'seed-1'));
    expect([wav.bits, wav.rate, wav.channels]).toEqual([16, SAMPLE_RATE, 1]);
    const seconds = wav.samples.length / SAMPLE_RATE;
    expect(seconds).toBeGreaterThanOrEqual(LIMITS[kind][0]);
    expect(seconds).toBeLessThanOrEqual(LIMITS[kind][1]);
    const peak = Math.max(...wav.samples.map(Math.abs));
    expect(peak).toBeGreaterThan(0.15);
    expect(peak).toBeLessThan(1);
    expect(wav.samples.every(Number.isFinite)).toBe(true);
    expect(Math.abs(wav.samples[wav.samples.length - 1])).toBeLessThan(0.02); // fades out, no click
  });

  it('is byte-identical for the same seed and different for another seed', () => {
    for (const kind of SFX_KINDS) {
      expect(generateSfx(kind, 'same')).toEqual(generateSfx(kind, 'same'));
      expect(generateSfx(kind, 'same').equals(generateSfx(kind, 'other'))).toBe(false);
    }
  });

  it('keeps the character of each sound: jump rises, shoot falls (zero-crossing rate)', () => {
    const crossings = (s: number[]): number => s.slice(1).filter((v, i) => Math.sign(v) !== Math.sign(s[i])).length;
    for (const seed of ['a', 'b', 'c']) {
      const jump = readWav(generateSfx('jump', seed)).samples;
      const third = Math.floor(jump.length / 3);
      expect(crossings(jump.slice(2 * third))).toBeGreaterThan(crossings(jump.slice(0, third)));
      const shoot = readWav(generateSfx('shoot', seed)).samples;
      const q = Math.floor(shoot.length / 4);
      expect(crossings(shoot.slice(0, q))).toBeGreaterThan(crossings(shoot.slice(2 * q, 3 * q)));
    }
  });

  it('pads odd sample counts so the data chunk stays even', () => {
    const odd = encodeWav(new Float32Array(1001), 8);
    expect(odd.readUInt32LE(40) % 2).toBe(0);
    expect(wavSampleCount(odd)).toBe(1002);
  });
});

describe('music loop', () => {
  it.each(MUSIC_MOODS.map((m) => [m]))('%s: 8 bars, tempo in the mood range, 8-bit loop of 10-25 s with a sample-exact loop length', (mood) => {
    const { wav, info } = generateMusicLoop(mood, 'loop-seed');
    const decoded = readWav(wav);
    expect(decoded.bits).toBe(8);
    expect(info.bars).toBe(8);
    expect(info.bpm).toBeGreaterThanOrEqual(MOOD_STYLES[mood].bpm[0]);
    expect(info.bpm).toBeLessThanOrEqual(MOOD_STYLES[mood].bpm[1]);
    expect(info.samples).toBe(decoded.samples.length);
    expect(info.samples % 2).toBe(0);
    expect(info.seconds).toBeGreaterThan(10);
    expect(info.seconds).toBeLessThan(25);
    expect(wav.length).toBeLessThan(600 * 1024);
    const rms = Math.sqrt(decoded.samples.reduce((s, v) => s + v * v, 0) / decoded.samples.length);
    expect(rms).toBeGreaterThan(0.05);
    // Seamless: the end of the loop and its start are not wildly different (tails wrap onto the start).
    expect(Math.abs(decoded.samples[decoded.samples.length - 1] - decoded.samples[0])).toBeLessThan(0.6);
  });

  it('is deterministic, and the seed changes key/tempo/notes', () => {
    expect(generateMusicLoop('happy', 's1').wav).toEqual(generateMusicLoop('happy', 's1').wav);
    const seeds = ['s1', 's2', 's3', 's4', 's5'].map((s) => composeLoop('happy', s).info);
    expect(new Set(seeds.map((i) => `${i.bpm}:${i.keyMidi}:${i.progression.join(',')}`)).size).toBeGreaterThan(1);
  });

  it('moods sound different: calm/spooky are slower than tense', () => {
    const bpm = (m: (typeof MUSIC_MOODS)[number]): number => composeLoop(m, 'x').info.bpm;
    expect(bpm('calm')).toBeLessThan(bpm('tense'));
    expect(bpm('spooky')).toBeLessThan(bpm('happy'));
  });
});

describe('sprites', () => {
  it.each(SPRITE_KINDS.map((k) => [k]))('%s is a valid RGBA PNG with real pixels', (kind) => {
    const png = decodePng(encodeAndGet(kind));
    expect(png.width).toBeGreaterThanOrEqual(16);
    expect(png.height).toBeGreaterThanOrEqual(16);
    let opaque = 0;
    for (let i = 3; i < png.rgba.length; i += 4) if (png.rgba[i] === 255) opaque += 1;
    expect(opaque).toBeGreaterThan(png.width * png.height * 0.15);
    if (['player', 'player_top', 'enemy', 'pickup'].includes(kind)) {
      expect(png.rgba[3]).toBe(0); // transparent corner: a character, not a box
      expect(opaque).toBeLessThan(png.width * png.height * 0.9);
    } else if (kind !== 'spikes') {
      expect(opaque).toBe(png.width * png.height); // tiles are solid
    }
  });

  function encodeAndGet(kind: (typeof SPRITE_KINDS)[number]): Buffer {
    const { files } = generateGameMedia(params({ genre: kind === 'player_top' || kind === 'enemy' || kind === 'wall' ? 'topdown_shooter2d' : 'platformer2d', sfx: false, music: false }));
    const file = files.find((f) => f.name === kind);
    if (file) return file.data;
    // Kinds a genre does not use are still generated correctly.
    return encodePng(generateSpriteBitmap(kind, palette, 'sphere', 'x'));
  }

  it('characters are mirror-symmetric and use the theme colour', () => {
    const bmp = generateSpriteBitmap('enemy', palette, 'sphere', 'sym');
    for (let y = 0; y < bmp.height; y += 1) {
      for (let x = 0; x < bmp.width / 2; x += 1) {
        const a = (y * bmp.width + x) * 4 + 3;
        const b = (y * bmp.width + (bmp.width - 1 - x)) * 4 + 3;
        expect(bmp.rgba[a] > 0).toBe(bmp.rgba[b] > 0);
      }
    }
    const player = generateSpriteBitmap('player', { ...palette, player: '#2060ff' }, 'sphere', 'blue');
    let blue = 0;
    for (let i = 0; i < player.rgba.length; i += 4) if (player.rgba[i + 3] && player.rgba[i + 2] > player.rgba[i] + 60) blue += 1;
    expect(blue).toBeGreaterThan(20);
  });

  it('pickup shape follows the plan (ring has a hole, coin does not)', () => {
    const centre = (shape: 'torus' | 'sphere'): number => { const b = generateSpriteBitmap('pickup', palette, shape, 'p'); return b.rgba[(8 * b.width + 8) * 4 + 3]; };
    expect(centre('torus')).toBe(0);
    expect(centre('sphere')).toBe(255);
  });
});

describe('generateGameMedia + manifest', () => {
  it('writes 8 sfx, one music loop and the genre sprites under res://media/, with hashes in the manifest', () => {
    const { files, manifest } = generateGameMedia(params());
    expect(files.filter((f) => f.kind === 'sfx').map((f) => f.name).sort()).toEqual([...SFX_KINDS].sort());
    expect(files.filter((f) => f.kind === 'music')).toHaveLength(1);
    expect(files.filter((f) => f.kind === 'sprite').map((f) => f.name).sort()).toEqual([...GENRE_SPRITES.platformer2d].sort());
    for (const f of files) {
      expect(f.res.startsWith('res://media/')).toBe(true);
      expect(manifest.files[f.res].sha256).toBe(f.sha256);
    }
    expect(manifest.music?.loopSamples).toBe(wavSampleCount(files.find((f) => f.kind === 'music')!.data));
    expect(manifest.license).toMatch(/Original SINA/);
    expect(manifest.params.seed).toBe('test-seed');
    expect(Object.keys(manifest.sfx).sort()).toEqual([...SFX_KINDS].sort());
    expect(MEDIA_MANIFEST_RES).toBe('res://media/sina_media.json');
  });

  it('is fully deterministic (restore regenerates identical bytes)', () => {
    const a = generateGameMedia(params());
    const b = generateGameMedia(params());
    expect(a.manifest).toEqual(b.manifest);
    expect(generateGameMedia(params({ seed: 'other' })).manifest.files['res://media/sfx/jump.wav'].sha256).not.toBe(a.manifest.files['res://media/sfx/jump.wav'].sha256);
  });

  it('respects the enable flags; 3D genres get sound but no sprites', () => {
    expect(generateGameMedia(params({ music: false })).files.some((f) => f.kind === 'music')).toBe(false);
    expect(generateGameMedia(params({ sfx: false })).files.some((f) => f.kind === 'sfx')).toBe(false);
    expect(generateGameMedia(params({ sprites: false })).files.some((f) => f.kind === 'sprite')).toBe(false);
    const arena = generateGameMedia(params({ genre: 'arena3d' }));
    expect(arena.files.some((f) => f.kind === 'sprite')).toBe(false);
    expect(arena.files.filter((f) => f.kind === 'sfx')).toHaveLength(SFX_KINDS.length);
    expect(mediaHasOutput({ genre: 'arena3d', sfx: false, music: false, sprites: true })).toBe(false);
    expect(mediaHasOutput({ genre: 'platformer2d', sfx: false, music: false, sprites: true })).toBe(true);
  });

  it('stays small enough for a web game (< 700 KB per game) and fast (< 10 s for all ten genres, even inside Jest)', () => {
    const t = Date.now();
    for (const genre of GAME_GENRES) {
      const { files } = generateGameMedia(params({ genre, mood: GENRE_MOODS[genre] }));
      expect(files.reduce((s, f) => s + f.data.length, 0)).toBeLessThan(700 * 1024);
    }
    expect(Date.now() - t).toBeLessThan(10000);
  });
});

describe('media spec (API) and mood', () => {
  it('defaults to everything on with an automatic mood', () => {
    expect(DEFAULT_MEDIA_SPEC).toEqual({ enabled: true, mood: 'auto', sfx: true, music: true, sprites: true, musicVolume: 0.55, sfxVolume: 0.8 });
  });

  it('game_build input accepts a media section and validates it strictly', () => {
    const ok = gamePromptInputSchema.safeParse({ prompt: 'a platformer', media: { seed: 'my-seed_1', mood: 'spooky', music: false, musicVolume: 0.3 } });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.media).toMatchObject({ enabled: true, seed: 'my-seed_1', mood: 'spooky', music: false, sfx: true, musicVolume: 0.3 });
    expect(gamePromptInputSchema.safeParse({ prompt: 'a platformer' }).success).toBe(true);
    for (const media of [{ mood: 'jazz' }, { musicVolume: 2 }, { seed: '../x' }, { seed: 'a b' }, { bytes: 'AAAA' }, { sfxVolume: -1 }]) {
      expect(gamePromptInputSchema.safeParse({ prompt: 'a platformer', media }).success).toBe(false);
    }
  });

  it('auto mood reads English and Persian words, then falls back to the genre', () => {
    expect(resolveMood('auto', 'platformer2d', 'a haunted ghost castle')).toBe('spooky');
    expect(resolveMood('auto', 'platformer2d', 'یک بازی ترسناک در جنگل')).toBe('spooky');
    expect(resolveMood('auto', 'quiz', 'یک بازی حماسی با اژدها')).toBe('epic');
    expect(resolveMood('auto', 'match3', 'یک بازی آرام در باغ')).toBe('calm');
    expect(resolveMood('auto', 'topdown_shooter2d', 'shoot the robots')).toBe('tense');
    expect(resolveMood('auto', 'tower_defense2d', 'build towers')).toBe('epic');
    expect(resolveMood('calm', 'topdown_shooter2d', 'a horror shooter')).toBe('calm'); // explicit wins
    for (const genre of GAME_GENRES) expect(MUSIC_MOODS).toContain(GENRE_MOODS[genre]);
  });

  it('edits keep the parent game\'s media spec (older games get the defaults)', () => {
    expect(parentMediaSpec({ media: { spec: { ...DEFAULT_MEDIA_SPEC, mood: 'calm', music: false } } })).toMatchObject({ mood: 'calm', music: false });
    expect(parentMediaSpec({})).toEqual(DEFAULT_MEDIA_SPEC);
    expect(parentMediaSpec({ media: { spec: { mood: 'nope' } } })).toEqual(DEFAULT_MEDIA_SPEC);
  });
});

describe('engine.media_generate schema', () => {
  const input = { projectId: 'p1', seed: 'abc123', genre: 'platformer2d', mood: 'happy', sfx: true, music: true, sprites: true, musicVolume: 0.5, sfxVolume: 0.8, palette, itemShape: 'box' };
  it('accepts parameters only — never bytes, paths or unknown keys', () => {
    expect(toolSchemas['engine.media_generate'].safeParse(input).success).toBe(true);
    for (const bad of [{ ...input, data: 'AAAA' }, { ...input, path: 'res://x.wav' }, { ...input, seed: '../../etc' }, { ...input, genre: 'Arena 3D' },
      { ...input, mood: 'auto' }, { ...input, palette: { ...palette, sky: 'blue' } }, { ...input, musicVolume: 3 }]) {
      expect(toolSchemas['engine.media_generate'].safeParse(bad).success).toBe(false);
    }
  });
});

describe('template wiring', () => {
  const vetted = (name: string): string => fs.readFileSync(path.join(RUNNER, 'vetted', `${name}.gd`), 'utf8');

  it('every genre copies sina_media, which is vetted and passes the script policy lint', () => {
    expect(VETTED_SCRIPT_IDS).toContain('sina_media');
    for (const g of GENRE_REGISTRY) expect(g.templates).toContain('sina_media');
    expect(lintGdScript(vetted('sina_media'))).toEqual([]);
  });

  it('sina_media.gd knows every generated file by a literal path', () => {
    const src = vetted('sina_media');
    for (const k of SFX_KINDS) expect(src).toContain(`"res://media/sfx/${k}.wav"`);
    for (const k of SPRITE_KINDS) expect(src).toContain(`"res://media/sprites/${k}.png"`);
    expect(src).toContain('"res://media/music/loop.wav"');
    expect(src).toContain('"res://media/sina_media.json"');
    expect(src).toContain('LOOP_FORWARD');
  });

  it.each([
    ['player_side_2d', ['jump']], ['pickup_2d', ['pickup']], ['side_game_2d', ['hit', 'win', 'lose']],
    ['shooter_game_2d', ['shoot', 'hit', 'explosion', 'win', 'lose']], ['game_manager', ['win', 'lose']], ['player_3d', ['jump']],
    ['collectible_3d', ['pickup']], ['runner_player_3d', ['jump']], ['runner_pickup', ['pickup']], ['runner_manager', ['hit', 'win', 'lose']],
    ['flyer_game', ['jump', 'pickup', 'hit', 'win', 'lose']], ['quiz_game', ['pickup', 'hit', 'win', 'lose']], ['match3_game', ['pickup', 'explosion', 'win', 'lose']],
    ['slide_game', ['click', 'win', 'lose']], ['maze_game', ['click', 'pickup', 'win', 'lose']], ['racing_game', ['pickup', 'win']], ['td_game', ['click', 'shoot', 'hit', 'explosion', 'win']],
  ] as Array<[string, string[]]>)('%s plays %j through the sina_media group', (name, sounds) => {
    const src = vetted(name);
    for (const s of sounds) expect(src).toMatch(new RegExp(`call_group\\("sina_media", "play", [^\\n]*"${s}"`));
    expect(lintGdScript(src)).toEqual([]);
  });

  it.each([['player_side_2d', 'player'], ['pickup_2d', 'pickup'], ['block_2d', 'tile_top'], ['block_2d', 'crate'], ['hazard_2d', 'spikes'], ['player_top_2d', 'player_top'], ['shooter_game_2d', 'enemy']])(
    '%s draws the %s sprite and keeps its drawn shape as the fallback', (name, sprite) => {
      const src = vetted(name);
      expect(src).toContain(`_media_texture("${sprite}")`);
      expect(src).toContain('TEXTURE_FILTER_NEAREST');
      expect(src).toMatch(/draw_(rect|circle|colored_polygon)\(/);
    });

  it('every changed template keeps its previous version in vetted-legacy (older games still restore)', () => {
    const legacy = fs.readdirSync(path.join(RUNNER, 'vetted-legacy')).filter((f) => f.endsWith('.phase2.gd'));
    for (const name of ['player_side_2d', 'pickup_2d', 'block_2d', 'hazard_2d', 'player_top_2d', 'side_game_2d', 'shooter_game_2d', 'game_manager', 'flyer_game', 'td_game']) {
      expect(legacy).toContain(`${name}.phase2.gd`);
      expect(fs.readFileSync(path.join(RUNNER, 'vetted-legacy', `${name}.phase2.gd`), 'utf8')).not.toContain('sina_media');
    }
  });
});
