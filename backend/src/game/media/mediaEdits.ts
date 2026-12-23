/**
 * Media edits for game_edit jobs — original SINA code.
 *
 * "no music", "بدون صدا", "spookier music", "موسیقی حماسی", "louder sound
 * effects", "pixel art off" … are parsed (deterministically, English + Persian)
 * into typed media operations and applied to the game's stored media spec.
 * Only the spec changes; the media files are regenerated from it by the normal
 * build, so every edit stays inside the same zod bounds as a new game.
 * A media phrase always needs a media noun (music, sound, sfx, sprites…), so it
 * never collides with gameplay edits such as "faster" or "night".
 */
import { GameMediaSpec, gameMediaSpecSchema } from './index';
import { MusicMood } from './music';

export type MediaEditOp =
  | { kind: 'music'; on: boolean }
  | { kind: 'sfx'; on: boolean }
  | { kind: 'sprites'; on: boolean }
  | { kind: 'silence' }
  | { kind: 'mood'; mood: MusicMood }
  | { kind: 'music_volume'; delta: 1 | -1 }
  | { kind: 'sfx_volume'; delta: 1 | -1 }
  | { kind: 'new_seed' };

const AR = '\\u0621-\\u064A\\u0671-\\u06D3';
const fa = (word: string): string => `(?<![${AR}])${word}`;
const rx = (parts: string[]): RegExp => new RegExp(parts.join('|'), 'i');
const TAR = '(?:\\u200C|\\s)?تر';

const MUSIC = '(?:music|soundtrack|background (?:track|song)|song|tune|موسیقی|آهنگ|موزیک)';
const SFX = '(?:sound ?effects?|sfx|sounds?|صدا(?:ها|ی\\u200C?ها)?|افکت(?:\u200C?های)? ?صوتی)';
const SPRITES = '(?:pixel ?art|sprites?|pixel graphics|پیکسل(?:\u200C?آرت)?|اسپرایت)';
const OFF = '(?:no|without|remove|mute|disable|turn off|switch off|drop|بدون|حذف|خاموش|قطع)';

const P = {
  musicOff: rx([`\\b${OFF}\\s+(?:the\\s+)?(?:background\\s+)?(?:[a-z]+\\s+)?${MUSIC}`, `\\b${MUSIC}\\s+(?:off|removed)\\b`, fa(`${MUSIC}\\s*(?:را\\s*)?(?:حذف|خاموش|قطع)`), fa(`بدون\\s+${MUSIC}`)]),
  musicOn: rx([`\\b(?:add|with|enable|turn on|more)\\s+(?:some\\s+)?(?:background\\s+)?${MUSIC}`, fa(`${MUSIC}\\s*(?:را\\s*)?(?:اضافه|روشن|بگذار)`), fa(`با\\s+${MUSIC}`)]),
  sfxOff: rx([`\\b${OFF}\\s+(?:the\\s+)?${SFX}`, `\\b${SFX}\\s+(?:off|removed)\\b`, fa(`${SFX}\\s*(?:را\\s*)?(?:حذف|خاموش|قطع)`), fa(`بدون\\s+${SFX}`)]),
  sfxOn: rx([`\\b(?:add|with|enable|turn on)\\s+(?:some\\s+)?${SFX}`, fa(`${SFX}\\s*(?:را\\s*)?(?:اضافه|روشن)`)]),
  spritesOff: rx([`\\b${OFF}\\s+${SPRITES}`, `\\b${SPRITES}\\s+(?:off|removed)\\b`, fa(`بدون\\s+${SPRITES}`)]),
  spritesOn: rx([`\\b(?:add|with|enable|turn on)\\s+${SPRITES}`, fa(`${SPRITES}\\s*(?:را\\s*)?(?:اضافه|روشن)`)]),
  silence: rx(['\\b(?:silent|silence|mute (?:the )?(?:game|everything)|no audio|without (?:any )?(?:audio|sound))\\b', fa('بی\\u200C?صدا'), fa('بدون (?:هیچ )?صدا(?! ?ی)'), fa('کاملا ساکت')]),
  musicLouder: rx([`\\b(?:louder|more|higher)\\s+${MUSIC}`, `\\b${MUSIC}\\s+(?:louder|up)\\b`, fa(`${MUSIC}\\s*(?:را\\s*)?(?:بلند${TAR}|بیشتر)`), fa(`صدای\\s+${MUSIC}\\s+(?:بیشتر|بلند${TAR})`)]),
  musicQuieter: rx([`\\b(?:quieter|softer|lower|less)\\s+${MUSIC}`, `\\b${MUSIC}\\s+(?:quieter|softer|down)\\b`, fa(`${MUSIC}\\s*(?:را\\s*)?(?:آرام${TAR}|کمتر|کم)`), fa(`صدای\\s+${MUSIC}\\s+(?:کمتر|کم|آرام${TAR})`)]),
  sfxLouder: rx([`\\b(?:louder|more|higher)\\s+${SFX}`, `\\b${SFX}\\s+(?:louder|up)\\b`, fa(`${SFX}\\s*(?:را\\s*)?(?:بلند${TAR}|بیشتر)`)]),
  sfxQuieter: rx([`\\b(?:quieter|softer|lower|less)\\s+${SFX}`, `\\b${SFX}\\s+(?:quieter|softer|down)\\b`, fa(`${SFX}\\s*(?:را\\s*)?(?:آرام${TAR}|کمتر|کم)`)]),
  newSeed: rx([`\\b(?:different|new|another|fresh)\\s+(?:${MUSIC}|${SFX}|sounds?|${SPRITES})`, `\\b(?:change|regenerate|remix)\\s+(?:the\\s+)?(?:${MUSIC}|${SFX}|${SPRITES})`, fa(`${MUSIC}\\s*(?:ی\\s*)?(?:دیگر|جدید|متفاوت)`), fa(`${MUSIC}\\s*(?:را\\s*)?عوض`)]),
};

const MOODS: Array<{ mood: MusicMood; re: RegExp }> = [
  { mood: 'spooky', re: rx(['\\b(?:spooky|spookier|scary|scarier|creepy|haunted|horror|eerie)\\b', fa('ترسناک'), fa('وحشت'), fa('مخوف')]) },
  { mood: 'epic', re: rx(['\\b(?:epic|heroic|battle|grand|cinematic)\\b', fa('حماسی'), fa('نبرد')]) },
  { mood: 'tense', re: rx(['\\b(?:tense|intense|urgent|suspense(?:ful)?|thrilling)\\b', fa('پرتنش'), fa('پر\\s?تنش'), fa('هیجان\\u200C?انگیز')]) },
  { mood: 'calm', re: rx(['\\b(?:calm|calmer|relaxing|relaxed|soothing|peaceful|chill)\\b', fa('آرامش\\u200C?بخش'), fa('آرام(?:\\s|$)')]) },
  { mood: 'happy', re: rx(['\\b(?:happy|happier|cheerful|upbeat|joyful|fun(?:ny)?|playful)\\b', fa('شاد'), fa('بانشاط'), fa('با نشاط')]) },
];

/** A mood word only counts together with a music noun in the same clause. */
const MUSIC_NOUN = rx([`\\b${MUSIC}`, fa(MUSIC)]);

/** Parse a game_edit prompt for media operations (empty when the prompt has none). */
export function parseMediaEdits(prompt: string): MediaEditOp[] {
  const text = prompt.normalize('NFC');
  const ops: MediaEditOp[] = [];
  const add = (op: MediaEditOp): void => { if (!ops.some((o) => JSON.stringify(o) === JSON.stringify(op))) ops.push(op); };

  if (P.silence.test(text)) add({ kind: 'silence' });
  if (P.musicOff.test(text)) add({ kind: 'music', on: false });
  else if (P.musicOn.test(text)) add({ kind: 'music', on: true });
  if (P.sfxOff.test(text)) add({ kind: 'sfx', on: false });
  else if (P.sfxOn.test(text)) add({ kind: 'sfx', on: true });
  if (P.spritesOff.test(text)) add({ kind: 'sprites', on: false });
  else if (P.spritesOn.test(text)) add({ kind: 'sprites', on: true });

  if (P.musicLouder.test(text)) add({ kind: 'music_volume', delta: 1 });
  else if (P.musicQuieter.test(text)) add({ kind: 'music_volume', delta: -1 });
  if (P.sfxLouder.test(text)) add({ kind: 'sfx_volume', delta: 1 });
  else if (P.sfxQuieter.test(text)) add({ kind: 'sfx_volume', delta: -1 });

  if (MUSIC_NOUN.test(text) && !ops.some((o) => o.kind === 'music' && !o.on) && !ops.some((o) => o.kind === 'silence')) {
    // Split into clauses so "faster, with epic music" reads the mood from the music clause only.
    for (const clause of text.split(/[,;.،؛\n]|\band\b|\bbut\b| و /i)) {
      if (!MUSIC_NOUN.test(clause)) continue;
      const hit = MOODS.find((m) => m.re.test(clause));
      if (hit) { add({ kind: 'mood', mood: hit.mood }); break; }
    }
  }
  if (P.newSeed.test(text)) add({ kind: 'new_seed' });
  return ops;
}

export interface MediaEditResult {
  spec: GameMediaSpec;
  applied: string[];
  ignored: Array<{ op: string; reason: string }>;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const round2 = (v: number): number => Math.round(v * 100) / 100;
const STEP = 0.2;

/**
 * Apply media operations to a media spec. `baseSeed` is the seed the parent
 * game's media used (the spec's own seed or the layout seed); a "different
 * music" edit derives a new one from it and the version number so the same
 * edit on the same parent is reproducible.
 */
export function applyMediaEdits(parent: GameMediaSpec, ops: MediaEditOp[], opts: { baseSeed: string; version: number }): MediaEditResult {
  const spec: GameMediaSpec = { ...parent };
  const applied: string[] = [];
  const ignored: Array<{ op: string; reason: string }> = [];
  const skip = (op: MediaEditOp, reason: string): void => { ignored.push({ op: op.kind, reason }); };
  const needsMedia = (op: MediaEditOp): boolean => {
    if (spec.enabled) return true;
    skip(op, 'the game was built without the media layer');
    return false;
  };
  for (const op of ops) {
    if (!needsMedia(op)) continue;
    switch (op.kind) {
      case 'silence':
        if (!spec.music && !spec.sfx) { skip(op, 'the game is already silent'); break; }
        spec.music = false;
        spec.sfx = false;
        applied.push('silent game');
        break;
      case 'music':
        if (spec.music === op.on) { skip(op, op.on ? 'the game already has music' : 'the game already has no music'); break; }
        spec.music = op.on;
        applied.push(op.on ? 'music on' : 'no music');
        break;
      case 'sfx':
        if (spec.sfx === op.on) { skip(op, op.on ? 'the game already has sound effects' : 'the game already has no sound effects'); break; }
        spec.sfx = op.on;
        applied.push(op.on ? 'sound effects on' : 'no sound effects');
        break;
      case 'sprites':
        if (spec.sprites === op.on) { skip(op, op.on ? 'sprites are already on' : 'sprites are already off'); break; }
        spec.sprites = op.on;
        applied.push(op.on ? 'pixel-art sprites on' : 'no sprites');
        break;
      case 'mood':
        if (!spec.music) { skip(op, 'music is off; turn it on first'); break; }
        if (spec.mood === op.mood) { skip(op, `the music already has the ${op.mood} mood`); break; }
        spec.mood = op.mood;
        applied.push(`music mood → ${op.mood}`);
        break;
      case 'music_volume': {
        const next = round2(clamp(spec.musicVolume + op.delta * STEP, 0, 1));
        if (next === spec.musicVolume) { skip(op, 'music volume is already at its limit'); break; }
        spec.musicVolume = next;
        applied.push(op.delta > 0 ? 'louder music' : 'quieter music');
        break;
      }
      case 'sfx_volume': {
        const next = round2(clamp(spec.sfxVolume + op.delta * STEP, 0, 1));
        if (next === spec.sfxVolume) { skip(op, 'sound-effect volume is already at its limit'); break; }
        spec.sfxVolume = next;
        applied.push(op.delta > 0 ? 'louder sound effects' : 'quieter sound effects');
        break;
      }
      case 'new_seed':
        spec.seed = `${opts.baseSeed.replace(/:v\d+$/, '').replace(/[^A-Za-z0-9_:.\-]/g, '_').slice(0, 100)}:v${opts.version}`;
        applied.push('new sounds, music and art (new seed)');
        break;
      default:
        break;
    }
  }
  return { spec: gameMediaSpecSchema.parse(spec), applied, ignored };
}
