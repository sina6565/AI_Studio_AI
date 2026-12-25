/**
 * SINA Studio Composer — original SINA code (no models, no samples, no network).
 *
 * Replaces the old 8-bit chiptune loop on the platform's keyless `audio_generation`
 * route (the game media layer keeps its own small loops; this file does not touch it).
 *
 * A prompt becomes an arranged, mixed song instead of one tiled 8-bar loop:
 *   genre    lofi | cinematic | ambient | synthwave | pop | tense | spooky | persian | piano,
 *            picked from the prompt (EN + FA keywords) or forced by the caller
 *   form     intro → verse → chorus → (verse → chorus) → bridge → final chorus → outro,
 *            fitted to the requested length, with per-section energy (layers come and go)
 *   voices   FM electric piano, additive piano, detuned-saw pads / strings, Karplus-Strong
 *            plucks and santur, FM bells, breathy ney / flute lead, saw brass swells,
 *            sub and synth bass, synthesized drums (kick, snare, clap, hats, toms,
 *            cinematic booms, tombak, daf)
 *   melody   2-bar motifs with variation (A A' A B), chord tones on strong beats,
 *            phrase endings resolve to the tonic
 *   mix      equal-power panning, kick side-chain ducking, Freeverb-style stereo reverb,
 *            bus compressor, soft limiter, fades; lofi adds tape low-pass and vinyl crackle
 *   persian  Homayun / Shur / Chahargah-like scales with real quarter tones (koron), drone
 *            instead of chords, 6/8 feel, santur + ney + tombak + daf
 *
 * Output: 16-bit PCM WAV, stereo 32 kHz up to 30 s, mono 32 kHz up to 75 s, mono 22.05 kHz
 * beyond (keeps base64 job documents small). Deterministic for the same prompt + seed.
 */
import { createRng, Rng } from '../../game/media/rng';

// Math functions held in module scope: global lookups are slow in sandboxes such as Jest's vm.
const { abs, max, min, pow, exp, round, sin, cos, tanh, floor, PI } = Math;
const TWO_PI = 2 * PI;

export const COMPOSER_GENRES = ['lofi', 'cinematic', 'ambient', 'synthwave', 'pop', 'tense', 'spooky', 'persian', 'piano'] as const;
export type ComposerGenre = (typeof COMPOSER_GENRES)[number];
export const COMPOSER_VERSION = 'sina-studio-composer/1';

type Inst = 'epiano' | 'piano' | 'pad' | 'strings' | 'pluck' | 'santur' | 'bell' | 'ney' | 'brass' | 'subbass' | 'synthbass' | 'arp';
type Drum = 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'tom' | 'boom' | 'crash' | 'shaker' | 'dum' | 'bak' | 'daf';
type DrumStyle = 'boombap' | 'fourfloor' | 'pop' | 'cinematic' | 'tense' | 'persian' | 'none';

interface GenreStyle {
  bpm: [number, number];
  /** Scale in semitones above the tonic (fractions = quarter tones). */
  scales: number[][];
  /** Chord roots (scale degrees), one per chord slot; `null` = drone (no chord changes). */
  progressions: number[][] | null;
  barsPerChord: number;
  sevenths: boolean;
  stepsPerBar: 16 | 12;
  swing: number;
  keys: Inst | null;
  pad: Inst | null;
  bass: Inst | null;
  bassPattern: 'lofi' | 'pop' | 'pulse8' | 'long' | 'ostinato' | 'drone';
  lead: Inst | null;
  leadDensity: number;
  arp: boolean;
  drums: DrumStyle;
  reverb: { size: number; damp: number; wet: number };
  sidechain: number;
  tape: boolean;
  keyRange: [number, number];
  humanize: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const HARM_MINOR = [0, 2, 3, 5, 7, 8, 11];
// Persian modes with koron (≈ quarter-flat) degrees, approximated in cents/100.
const HOMAYUN = [0, 1.5, 4, 5, 7, 8, 10];
const SHUR = [0, 1.5, 3, 5, 7, 8, 10];
const CHAHARGAH = [0, 1.5, 4, 5, 7, 8.5, 11];

export const GENRE_STYLES: Record<ComposerGenre, GenreStyle> = {
  lofi: { bpm: [72, 86], scales: [DORIAN, MINOR, MAJOR], progressions: [[1, 4, 0, 0], [0, 5, 3, 4], [3, 2, 1, 4], [5, 3, 0, 4]], barsPerChord: 1, sevenths: true, stepsPerBar: 16, swing: 0.16, keys: 'epiano', pad: 'pad', bass: 'subbass', bassPattern: 'lofi', lead: 'pluck', leadDensity: 0.45, arp: false, drums: 'boombap', reverb: { size: 0.72, damp: 0.5, wet: 0.22 }, sidechain: 0.18, tape: true, keyRange: [45, 52], humanize: 0.012 },
  cinematic: { bpm: [76, 96], scales: [MINOR, HARM_MINOR, DORIAN], progressions: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 5, 3, 4], [5, 3, 0, 4]], barsPerChord: 2, sevenths: false, stepsPerBar: 16, swing: 0, keys: 'piano', pad: 'strings', bass: 'subbass', bassPattern: 'long', lead: 'brass', leadDensity: 0.3, arp: true, drums: 'cinematic', reverb: { size: 0.9, damp: 0.35, wet: 0.34 }, sidechain: 0, tape: false, keyRange: [38, 45], humanize: 0.006 },
  ambient: { bpm: [62, 76], scales: [LYDIAN, MAJOR], progressions: [[0, 3, 5, 4], [0, 1, 3, 0], [3, 0, 4, 5]], barsPerChord: 2, sevenths: true, stepsPerBar: 16, swing: 0, keys: 'epiano', pad: 'pad', bass: 'subbass', bassPattern: 'long', lead: 'bell', leadDensity: 0.22, arp: false, drums: 'none', reverb: { size: 0.95, damp: 0.3, wet: 0.45 }, sidechain: 0, tape: false, keyRange: [41, 48], humanize: 0.01 },
  synthwave: { bpm: [100, 118], scales: [MINOR, DORIAN], progressions: [[0, 5, 2, 6], [0, 6, 5, 6], [5, 3, 0, 4], [0, 3, 6, 4]], barsPerChord: 1, sevenths: false, stepsPerBar: 16, swing: 0, keys: null, pad: 'pad', bass: 'synthbass', bassPattern: 'pulse8', lead: 'pluck', leadDensity: 0.55, arp: true, drums: 'fourfloor', reverb: { size: 0.82, damp: 0.4, wet: 0.26 }, sidechain: 0.55, tape: false, keyRange: [40, 47], humanize: 0 },
  pop: { bpm: [100, 120], scales: [MAJOR], progressions: [[0, 4, 5, 3], [5, 3, 0, 4], [0, 5, 3, 4], [3, 4, 0, 5]], barsPerChord: 1, sevenths: false, stepsPerBar: 16, swing: 0.04, keys: 'piano', pad: 'pad', bass: 'synthbass', bassPattern: 'pop', lead: 'pluck', leadDensity: 0.6, arp: false, drums: 'pop', reverb: { size: 0.7, damp: 0.45, wet: 0.2 }, sidechain: 0.25, tape: false, keyRange: [43, 50], humanize: 0.006 },
  tense: { bpm: [96, 116], scales: [MINOR, PHRYGIAN, HARM_MINOR], progressions: [[0, 0, 5, 6], [0, 1, 0, 6], [0, 5, 1, 0]], barsPerChord: 2, sevenths: false, stepsPerBar: 16, swing: 0, keys: null, pad: 'strings', bass: 'synthbass', bassPattern: 'ostinato', lead: 'bell', leadDensity: 0.2, arp: true, drums: 'tense', reverb: { size: 0.85, damp: 0.4, wet: 0.28 }, sidechain: 0.2, tape: false, keyRange: [38, 44], humanize: 0 },
  spooky: { bpm: [64, 80], scales: [PHRYGIAN, HARM_MINOR], progressions: [[0, 1, 0, 6], [0, 5, 1, 0], [0, 3, 1, 6]], barsPerChord: 2, sevenths: false, stepsPerBar: 16, swing: 0, keys: 'piano', pad: 'strings', bass: 'subbass', bassPattern: 'long', lead: 'bell', leadDensity: 0.2, arp: false, drums: 'none', reverb: { size: 0.95, damp: 0.25, wet: 0.48 }, sidechain: 0, tape: false, keyRange: [38, 44], humanize: 0.015 },
  persian: { bpm: [84, 104], scales: [HOMAYUN, SHUR, CHAHARGAH], progressions: null, barsPerChord: 1, sevenths: false, stepsPerBar: 12, swing: 0, keys: null, pad: 'strings', bass: 'subbass', bassPattern: 'drone', lead: 'ney', leadDensity: 0.55, arp: false, drums: 'persian', reverb: { size: 0.8, damp: 0.4, wet: 0.3 }, sidechain: 0, tape: false, keyRange: [45, 50], humanize: 0.01 },
  piano: { bpm: [66, 84], scales: [MAJOR, MINOR], progressions: [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 4, 4]], barsPerChord: 1, sevenths: false, stepsPerBar: 16, swing: 0, keys: 'piano', pad: null, bass: null, bassPattern: 'long', lead: 'piano', leadDensity: 0.5, arp: false, drums: 'none', reverb: { size: 0.82, damp: 0.4, wet: 0.3 }, sidechain: 0, tape: false, keyRange: [43, 50], humanize: 0.014 },
};

const GENRE_WORDS: Array<[ComposerGenre, RegExp]> = [
  ['persian', /persian|iranian|santur|santoor|setar|tar\b|ney\b|tombak|daf\b|dastgah|ایرانی|سنتی|سنتور|تار|سه‌تار|نی\b|تنبک|دف|دستگاه|اصیل/i],
  ['lofi', /lo-?fi|chill ?hop|study|coffee|jazzy|rainy|لوفای|لو-فای|چیل|مطالعه|قهوه/i],
  ['synthwave', /synth|retro|80s|neon|cyber|edm|electro|techno|house|dance|club|الکترونیک|سینت|رترو|نئون|رقص|کلاب/i],
  ['spooky', /spook|horror|creepy|ghost|haunt|halloween|ترسناک|وحشت|ارواح|شبح/i],
  ['tense', /tense|thriller|suspense|chase|action|danger|dark|heist|هیجان|تعقیب|اکشن|خطر|تاریک|دلهره/i],
  ['cinematic', /cinematic|epic|trailer|orchestral|hero|battle|film score|soundtrack|سینمایی|حماسی|تریلر|ارکستر|قهرمان|نبرد/i],
  ['piano', /\bpiano\b|ballad|sad|emotional|melanchol|romantic|پیانو|غمگین|احساسی|عاشقانه|دلتنگ/i],
  ['ambient', /ambient|calm|relax|meditat|sleep|peace|spa|zen|dream|آرام|آرامش|مدیتیشن|خواب|رویا/i],
  ['pop', /pop|happy|upbeat|corporate|bright|fun|joy|summer|commercial|advert|شاد|پاپ|انرژی|تبلیغ|شرکتی|تابستان/i],
];

/** Motion-graphics / game moods → composer genres. */
export const MOOD_GENRES: Record<string, ComposerGenre> = { happy: 'pop', calm: 'ambient', tense: 'tense', epic: 'cinematic', spooky: 'spooky' };

export function detectGenre(prompt: string): ComposerGenre {
  for (const [genre, rx] of GENRE_WORDS) if (rx.test(prompt)) return genre;
  return 'lofi';
}

export interface ComposeOptions {
  prompt: string;
  seconds: number;
  seed?: string;
  genre?: ComposerGenre;
}

export interface ComposedSong {
  wav: Buffer;
  seconds: number;
  sampleRate: number;
  channels: 1 | 2;
  info: { genre: ComposerGenre; bpm: number; key: number; bars: number; sections: string[]; stepsPerBar: number; version: string };
}

// ---------------------------------------------------------------------------
// Small DSP helpers
// ---------------------------------------------------------------------------

const PIANO_PARTIALS = 6;
const PIANO_RATIO = Array.from({ length: PIANO_PARTIALS }, (_, k) => (k + 1) * (1 + 0.00035 * (k + 1) * (k + 1)));

const midiHz = (m: number): number => 440 * pow(2, (m - 69) / 12);

class Bus {
  readonly l: Float32Array;
  readonly r: Float32Array;
  constructor(readonly n: number) { this.l = new Float32Array(n); this.r = new Float32Array(n); }
  /** Mix a mono signal in at `start` with equal-power pan (-1 … 1). */
  mix(sig: Float32Array, start: number, gain: number, pan: number): void {
    const a = (pan + 1) * PI / 4;
    const gl = cos(a) * gain;
    const gr = sin(a) * gain;
    const { l, r, n } = this;
    const len = sig.length;
    for (let i = 0; i < len; i += 1) {
      const j = start + i;
      if (j < 0) continue;
      if (j >= n) break;
      l[j] += sig[i] * gl;
      r[j] += sig[i] * gr;
    }
  }
}

function lowpassInPlace(x: Float32Array, cutoff: number, sr: number, poles = 1): void {
  const a = 1 - exp(-2 * PI * min(cutoff, sr * 0.45) / sr);
  for (let p = 0; p < poles; p += 1) {
    let y = 0;
    for (let i = 0; i < x.length; i += 1) { y += a * (x[i] - y); x[i] = y; }
  }
}

function highpassInPlace(x: Float32Array, cutoff: number, sr: number): void {
  const a = exp(-2 * PI * cutoff / sr);
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < x.length; i += 1) {
    const y = a * (prevY + x[i] - prevX);
    prevX = x[i];
    prevY = y;
    x[i] = y;
  }
}

/** Fill a noise table once per song (deterministic). */
function noiseTable(rng: Rng, size = 1 << 16): Float32Array {
  const t = new Float32Array(size);
  for (let i = 0; i < size; i += 1) t[i] = rng.next() * 2 - 1;
  return t;
}

// ---------------------------------------------------------------------------
// Instruments: each returns a mono buffer (note + release tail)
// ---------------------------------------------------------------------------

interface VoiceCtx { sr: number; noise: Float32Array; rng: Rng }

function voice(inst: Inst, hz: number, holdSec: number, vel: number, ctx: VoiceCtx): Float32Array {
  const { sr, noise } = ctx;
  
  const rel = inst === 'pad' || inst === 'strings' ? 1.4 : inst === 'bell' ? 2.2 : inst === 'piano' || inst === 'epiano' ? 0.45
    : inst === 'santur' || inst === 'pluck' ? 1.2 : inst === 'ney' ? 0.25 : inst === 'brass' ? 0.5 : 0.12;
  const n = max(8, round((holdSec + rel) * sr));
  const out = new Float32Array(n);
  const hold = holdSec * sr;
  const relRate = exp(-5 / (rel * sr));

  if (inst === 'pluck' || inst === 'santur' || inst === 'arp') {
    // Karplus-Strong string(s); santur = two slightly detuned courses + hammer click.
    const strings = inst === 'santur' ? [hz * 1.0017, hz * 0.9983] : [hz];
    const bright = inst === 'santur' ? 0.995 : inst === 'arp' ? 0.42 : 0.6;
    const decay = inst === 'santur' ? 0.9985 : inst === 'arp' ? 0.993 : 0.996;
    for (const f of strings) {
      const period = max(2, round(sr / f));
      const buf = new Float32Array(period);
      let ni = floor(ctx.rng.next() * noise.length);
      for (let i = 0; i < period; i += 1) { buf[i] = noise[ni]; ni = (ni + 1) % noise.length; }
      // Soften the excitation for non-santur plucks.
      if (inst !== 'santur') for (let i = 1; i < period; i += 1) buf[i] = 0.5 * (buf[i] + buf[i - 1]);
      let idx = 0;
      let prev = 0;
      for (let i = 0; i < n; i += 1) {
        const cur = buf[idx];
        const avg = bright * cur + (1 - bright) * prev;
        prev = cur;
        buf[idx] = avg * decay;
        idx += 1;
        if (idx >= period) idx = 0;
        const env = i < hold ? 1 : exp(-(i - hold) / (0.12 * sr));
        out[i] += cur * env * vel / strings.length;
      }
    }
    if (inst === 'santur') {
      const click = min(n, round(0.004 * sr));
      for (let i = 0; i < click; i += 1) out[i] += noise[i % noise.length] * (1 - i / click) * 0.25 * vel;
    }
    return out;
  }

  let phase = 0;
  let phase2 = 0;
  let tail = 1;
  const step = hz / sr;
  const attackSec = inst === 'pad' ? 0.9 : inst === 'strings' ? 0.6 : inst === 'ney' ? 0.09 : inst === 'brass' ? 0.25 : inst === 'subbass' || inst === 'synthbass' ? 0.006 : 0.003;
  const att = max(1, attackSec * sr);
  // Detuned saw stack for pads / strings / brass.
  const detunes = inst === 'pad' ? [-0.11, -0.05, 0, 0.05, 0.11] : inst === 'strings' ? [-0.07, -0.025, 0.025, 0.07] : inst === 'brass' ? [-0.04, 0, 0.04] : [];
  const phases = detunes.map(() => ctx.rng.next());
  const steps = detunes.map((c) => hz * pow(2, c / 12) / sr);
  let lp = 0;
  let lp2 = 0;
  const pianoAmp = inst === 'piano' ? PIANO_RATIO.map((_, k) => 1 / pow(k + 1, 1.25)) : [];
  const pianoDecay = inst === 'piano' ? PIANO_RATIO.map((_, k) => exp(-(0.7 + 0.55 * (k + 1)) / sr)) : [];
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const env = (i < att ? i / att : 1) * (i < hold ? 1 : (tail *= relRate));
    let s = 0;
    switch (inst) {
      case 'epiano': {
        const index = (1.6 * vel) * exp(-t * 3.2) + 0.15;
        const mod = sin(TWO_PI * phase) * index;
        s = sin(TWO_PI * phase + mod) * exp(-t * 1.1) + sin(TWO_PI * phase * 14.05) * exp(-t * 28) * 0.06;
        s *= 1 + 0.08 * sin(TWO_PI * 4.6 * t);
        break;
      }
      case 'piano': {
        for (let k = 0; k < PIANO_PARTIALS; k += 1) {
          s += sin(TWO_PI * phase * PIANO_RATIO[k]) * pianoAmp[k];
          pianoAmp[k] *= pianoDecay[k];
        }
        if (i < 0.006 * sr) s += noise[i % noise.length] * 0.15 * (1 - i / (0.006 * sr));
        s *= 0.75;
        break;
      }
      case 'pad':
      case 'strings':
      case 'brass': {
        for (let v = 0; v < phases.length; v += 1) {
          let p = phases[v] + steps[v] * (inst === 'strings' ? (1 + 0.0025 * sin(TWO_PI * 5.2 * t)) : 1);
          if (p >= 1) p -= 1;
          phases[v] = p;
          s += 2 * p - 1;
        }
        s /= phases.length;
        const cutoffHz = inst === 'brass' ? hz * (1.5 + 5 * (i < att ? i / att : 1)) : inst === 'strings' ? 2400 : 1500 + 600 * sin(TWO_PI * 0.15 * t);
        const a = 1 - exp(-TWO_PI * min(cutoffHz, sr * 0.45) / sr);
        lp += a * (s - lp);
        lp2 += a * (lp - lp2);
        s = lp2 * 1.4;
        break;
      }
      case 'bell': {
        const index = 2.4 * exp(-t * 1.8);
        s = sin(TWO_PI * phase + sin(TWO_PI * phase * 3.5) * index) * exp(-t * 0.9);
        break;
      }
      case 'ney': {
        const vib = 1 + 0.006 * sin(TWO_PI * 5.1 * t) * min(1, t * 2);
        phase2 += step * vib;
        if (phase2 >= 1) phase2 -= 1;
        const breath = noise[(i * 3) % noise.length];
        lp += 0.08 * (breath - lp);
        s = sin(TWO_PI * phase2) * 0.8 + sin(TWO_PI * phase2 * 2) * 0.14 + sin(TWO_PI * phase2 * 3) * 0.06 + lp * 0.9;
        break;
      }
      case 'subbass': {
        const x = sin(TWO_PI * phase) + 0.18 * sin(TWO_PI * phase * 2);
        s = tanh(x * 1.3) * 0.9;
        break;
      }
      case 'synthbass': {
        const saw = 2 * phase - 1;
        const cutoffHz = 180 + 1600 * exp(-t * 9);
        const a = 1 - exp(-TWO_PI * cutoffHz / sr);
        lp += a * (saw - lp);
        lp2 += a * (lp - lp2);
        s = lp2 * 1.3 + 0.5 * sin(TWO_PI * phase);
        break;
      }
      default:
        s = sin(TWO_PI * phase);
    }
    out[i] = s * env * vel;
    phase += step;
    if (phase >= 1) phase -= 1;
  }
  return out;
}

function drum(kind: Drum, vel: number, ctx: VoiceCtx, tune = 1): Float32Array {
  const { sr, noise } = ctx;
  const len = { kick: 0.42, snare: 0.28, clap: 0.3, hat: 0.06, openhat: 0.35, tom: 0.5, boom: 2.4, crash: 2.2, shaker: 0.09, dum: 0.5, bak: 0.16, daf: 0.6 }[kind];
  const n = round(len * sr);
  const out = new Float32Array(n);
  let ni = floor(ctx.rng.next() * noise.length);
  let ph = 0;
  let hp = 0;
  let prev = 0;
  let lp = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const w = noise[ni];
    ni = (ni + 1) % noise.length;
    let s = 0;
    switch (kind) {
      case 'kick':
        ph += (46 * tune + 120 * exp(-t * 34)) / sr;
        s = sin(2 * PI * ph) * exp(-t * 7.5) + (i < 0.003 * sr ? w * 0.3 : 0);
        s = tanh(s * 1.6);
        break;
      case 'snare':
        ph += 185 / sr;
        lp += 0.55 * (w - lp);
        s = (w - lp) * exp(-t * 17) * 0.85 + sin(2 * PI * ph) * exp(-t * 24) * 0.5;
        break;
      case 'clap': {
        const burst = t < 0.03 ? (floor(t / 0.01) % 2 === 0 ? 1 : 0.4) : 1;
        lp += 0.5 * (w - lp);
        s = (w - lp) * burst * exp(-max(0, t - 0.02) * 20);
        break;
      }
      case 'hat':
      case 'openhat':
      case 'shaker':
        hp = w - prev;
        prev = w;
        s = hp * exp(-t * (kind === 'hat' ? 85 : kind === 'shaker' ? 45 : 9)) * (kind === 'shaker' ? 0.5 : 0.7);
        break;
      case 'tom':
        ph += (95 * tune + 60 * exp(-t * 20)) / sr;
        s = sin(2 * PI * ph) * exp(-t * 7) + w * exp(-t * 40) * 0.1;
        break;
      case 'boom':
        ph += (38 + 40 * exp(-t * 6)) / sr;
        lp += 0.02 * (w - lp);
        s = sin(2 * PI * ph) * exp(-t * 1.6) * 0.9 + lp * exp(-t * 2.2) * 2.2;
        break;
      case 'crash':
        hp = w - prev;
        prev = w;
        s = hp * exp(-t * 1.6) * 0.45;
        break;
      case 'dum':
        ph += (88 * tune + 50 * exp(-t * 25)) / sr;
        s = sin(2 * PI * ph) * exp(-t * 6.5) + w * exp(-t * 60) * 0.12;
        break;
      case 'bak':
        ph += 420 / sr;
        s = sin(2 * PI * ph) * exp(-t * 38) * 0.6 + (w - prev) * exp(-t * 55) * 0.6;
        prev = w;
        break;
      case 'daf':
        ph += (70 + 30 * exp(-t * 18)) / sr;
        hp = w - prev;
        prev = w;
        s = sin(2 * PI * ph) * exp(-t * 5) * 0.8 + hp * exp(-t * 7) * 0.22;
        break;
      default:
        break;
    }
    out[i] = s * vel;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Reverb (Freeverb-style: 8 parallel combs + 4 series allpasses per channel)
// ---------------------------------------------------------------------------

function reverb(inL: Float32Array, inR: Float32Array, sr: number, size: number, damp: number): { l: Float32Array; r: Float32Array } {
  const scale = sr / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const allp = [556, 441, 341, 225];
  const feedback = 0.7 + 0.28 * size;
  const run = (input: Float32Array, spread: number): Float32Array => {
    const out = new Float32Array(input.length);
    const bufs = combs.map((c) => new Float32Array(round((c + spread) * scale)));
    const idx = combs.map(() => 0);
    const store = combs.map(() => 0);
    for (let i = 0; i < input.length; i += 1) {
      const x = input[i] * 0.015;
      let acc = 0;
      for (let c = 0; c < bufs.length; c += 1) {
        const b = bufs[c];
        const y = b[idx[c]];
        store[c] = y * (1 - damp) + store[c] * damp;
        b[idx[c]] = x + store[c] * feedback;
        idx[c] = idx[c] + 1 >= b.length ? 0 : idx[c] + 1;
        acc += y;
      }
      out[i] = acc;
    }
    for (const a of allp) {
      const b = new Float32Array(round((a + spread) * scale));
      let k = 0;
      for (let i = 0; i < out.length; i += 1) {
        const bo = b[k];
        const y = -out[i] + bo;
        b[k] = out[i] + bo * 0.5;
        k = k + 1 >= b.length ? 0 : k + 1;
        out[i] = y;
      }
    }
    return out;
  };
  return { l: run(inL, 0), r: run(inR, 23) };
}

// ---------------------------------------------------------------------------
// Arrangement
// ---------------------------------------------------------------------------

type SectionType = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro';
interface Section { type: SectionType; bars: number; energy: number }

export function arrange(totalBars: number): Section[] {
  const energy: Record<SectionType, number> = { intro: 0.35, verse: 0.6, chorus: 1, bridge: 0.45, outro: 0.3 };
  if (totalBars <= 6) return [{ type: 'intro', bars: 1, energy: 0.4 }, { type: 'chorus', bars: max(1, totalBars - 2), energy: 1 }, { type: 'outro', bars: 1, energy: 0.3 }];
  if (totalBars <= 12) {
    const intro = 2;
    const outro = 2;
    const mid = totalBars - intro - outro;
    const verse = floor(mid / 2);
    return [
      { type: 'intro', bars: intro, energy: energy.intro }, { type: 'verse', bars: verse, energy: energy.verse },
      { type: 'chorus', bars: mid - verse, energy: energy.chorus }, { type: 'outro', bars: outro, energy: energy.outro },
    ];
  }
  const template: Array<[SectionType, number]> = [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['bridge', 4], ['chorus', 8], ['chorus', 8], ['verse', 8], ['chorus', 8]];
  const outro = totalBars >= 24 ? 4 : 2;
  let left = totalBars - outro;
  const out: Section[] = [];
  for (const [type, bars] of template) {
    if (left <= 0) break;
    const take = min(bars, left);
    out.push({ type, bars: take, energy: energy[type] });
    left -= take;
  }
  if (left > 0) out.push({ type: 'chorus', bars: left, energy: 1 });
  // Never end on a lone verse fragment: the last body section becomes a chorus.
  const last = out[out.length - 1];
  if (last && last.type !== 'chorus' && last.type !== 'intro') { last.type = 'chorus'; last.energy = 1; }
  out.push({ type: 'outro', bars: outro, energy: energy.outro });
  return out;
}

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

function degreeToMidi(root: number, scale: number[], degree: number): number {
  const len = scale.length;
  const oct = floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return root + 12 * oct + scale[idx];
}

export function pickOutputFormat(seconds: number): { sampleRate: number; channels: 1 | 2 } {
  if (seconds <= 30) return { sampleRate: 32000, channels: 2 };
  if (seconds <= 75) return { sampleRate: 32000, channels: 1 };
  return { sampleRate: 22050, channels: 1 };
}

export function encodeWav16(l: Float32Array, r: Float32Array | null, sampleRate: number): Buffer {
  const channels = r ? 2 : 1;
  const frames = l.length;
  const dataBytes = frames * channels * 2;
  const out = Buffer.alloc(44 + dataBytes);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8, 'ascii');
  out.write('fmt ', 12, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(channels, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * channels * 2, 28);
  out.writeUInt16LE(channels * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(dataBytes, 40);
  let o = 44;
  for (let i = 0; i < frames; i += 1) {
    const a = max(-1, min(1, l[i]));
    out.writeInt16LE(round(a * 32767), o);
    o += 2;
    if (r) {
      const b = max(-1, min(1, r[i]));
      out.writeInt16LE(round(b * 32767), o);
      o += 2;
    }
  }
  return out;
}

export function composeSong(opts: ComposeOptions): ComposedSong {
  const prompt = String(opts.prompt || '').trim();
  const genre = opts.genre && (COMPOSER_GENRES as readonly string[]).includes(opts.genre) ? opts.genre : detectGenre(prompt);
  const style = GENRE_STYLES[genre];
  const seconds = max(4, min(180, Number(opts.seconds) || 30));
  const { sampleRate: sr, channels } = pickOutputFormat(seconds);
  const rng = createRng(`composer:${genre}:${opts.seed || ''}:${prompt.toLowerCase()}`);
  const ctx: VoiceCtx = { sr, noise: noiseTable(rng.fork('noise')), rng: rng.fork('voices') };

  const bpm = round(rng.range(style.bpm[0], style.bpm[1]));
  const spb = style.stepsPerBar;
  const beatsPerBar = spb === 12 ? 2 : 4; // 6/8 felt in two dotted-quarter beats
  const stepSec = spb === 12 ? (60 / bpm) / 6 : (60 / bpm) / 4;
  const barSec = stepSec * spb;
  const tailSec = min(2.5, seconds * 0.12);
  const totalBars = max(4, floor((seconds - tailSec) / barSec));
  const sections = arrange(totalBars);
  const scale = rng.pick(style.scales);
  const root = rng.int(style.keyRange[0], style.keyRange[1]);
  const progression = style.progressions ? rng.pick(style.progressions) : [0];
  const n = round(seconds * sr);

  const keys = new Bus(n);
  const pad = new Bus(n);
  const bass = new Bus(n);
  const lead = new Bus(n);
  const drums = new Bus(n);
  const kicks: number[] = [];

  const humanize = (): number => (style.humanize ? (rng.next() * 2 - 1) * style.humanize : 0);
  const stepTime = (bar: number, step: number): number => {
    const swing = step % 2 === 1 ? style.swing * stepSec : 0;
    return bar * barSec + step * stepSec + swing;
  };
  const at = (sec: number): number => round(sec * sr);
  const chordDegreeAt = (bar: number): number => progression[floor(bar / style.barsPerChord) % progression.length];

  // Melodic motif bank (2 bars): steps + degree offsets relative to chord root.
  const motifRng = rng.fork('motif');
  const makeMotif = (density: number): Array<{ step: number; len: number; deg: number }> => {
    const notes: Array<{ step: number; len: number; deg: number }> = [];
    const lens = spb === 12 ? [3, 3, 6, 2, 1] : density > 0.5 ? [2, 2, 4, 1, 3] : [4, 4, 8, 2, 6];
    let step = 0;
    let deg = motifRng.pick([0, 2, 4]);
    while (step < spb * 2) {
      const len = min(motifRng.pick(lens), spb * 2 - step);
      if (motifRng.chance(0.22 + (1 - density) * 0.3)) { step += len; continue; }
      deg += motifRng.pick([-2, -1, -1, 0, 1, 1, 2, -3, 3]);
      deg = max(-2, min(9, deg));
      notes.push({ step, len, deg });
      step += len;
    }
    return notes.length ? notes : [{ step: 0, len: spb, deg: 0 }];
  };
  const motifA = makeMotif(style.leadDensity);
  const motifB = makeMotif(style.leadDensity);

  let bar0 = 0;
  for (let si = 0; si < sections.length; si += 1) {
    const sec = sections[si];
    const e = sec.energy;
    const last = si === sections.length - 1;
    for (let b = 0; b < sec.bars; b += 1) {
      const bar = bar0 + b;
      const deg = chordDegreeAt(bar);
      const chordTones = style.progressions
        ? [0, 2, 4, ...(style.sevenths ? [6] : [])].map((d) => degreeToMidi(root + 12, scale, deg + d))
        : [root + 12, root + 19, root + 24];
      const barStart = stepTime(bar, 0);
      const chordHold = barSec * (b % style.barsPerChord === 0 ? style.barsPerChord : 0);

      // Pads / strings: on every chord change (always present except the very first intro bar in sparse genres).
      if (style.pad && chordHold > 0 && !(sec.type === 'intro' && b === 0 && e < 0.4 && genre === 'synthwave')) {
        const hold = min(chordHold, (sec.bars - b) * barSec) * 0.98;
        chordTones.forEach((m, k) => {
          pad.mix(voice(style.pad as Inst, midiHz(m), hold, 0.16 * (0.6 + 0.4 * e), ctx), at(barStart), 1, (k - 1.5) * 0.35);
        });
      }

      // Keys: chord comping (rhythm depends on genre and energy).
      if (style.keys && !(sec.type === 'bridge' && genre === 'pop')) {
        const hits = genre === 'lofi' ? [0, 6, 10] : genre === 'pop' ? (e > 0.8 ? [0, 4, 8, 12] : [0, 8]) : genre === 'piano' ? [0, 4, 8, 12] : [0];
        for (const h of hits) {
          if (genre === 'lofi' && h !== 0 && !rng.chance(0.75)) continue;
          const hold = genre === 'piano' ? stepSec * 3.6 : genre === 'lofi' ? stepSec * (h === 0 ? 5.5 : 3.5) : barSec * 0.95;
          if (genre === 'piano') {
            // Broken-chord arpeggio left hand.
            const tone = [chordTones[0] - 12, chordTones[2] - 12, chordTones[1], chordTones[2]][(h / 4) % 4];
            keys.mix(voice('piano', midiHz(tone), hold, 0.28 * (0.7 + 0.3 * e), ctx), at(barStart + h * stepSec + humanize()), 1, -0.15);
          } else {
            chordTones.forEach((m, k) => {
              keys.mix(voice(style.keys as Inst, midiHz(m), hold, (genre === 'cinematic' ? 0.12 : 0.17) * (0.7 + 0.3 * e), ctx), at(barStart + h * stepSec + humanize() + k * 0.004), 1, -0.25 + k * 0.17);
            });
          }
        }
      }

      // Arpeggio (synthwave / cinematic / tense) in energetic sections.
      if (style.arp && e >= 0.55) {
        const rate = genre === 'cinematic' ? 2 : 1;
        for (let s = 0; s < spb; s += rate) {
          const tone = chordTones[[0, 1, 2, 1, 0, 2, 1, 2][(s / rate) % 8] % chordTones.length] + (genre === 'tense' ? 0 : 12);
          lead.mix(voice(genre === 'cinematic' ? 'piano' : 'arp', midiHz(tone), stepSec * rate * 0.9, 0.11 * e, ctx), at(stepTime(bar, s)), 1, s % 2 ? 0.45 : -0.45);
        }
      }

      // Bass.
      if (style.bass && (e >= 0.5 || sec.type === 'outro' || genre === 'persian' || genre === 'ambient')) {
        const bassRoot = style.progressions ? degreeToMidi(root, scale, deg) : root;
        const bnote = (step: number, len: number, midi: number, v: number): void => {
          bass.mix(voice(style.bass as Inst, midiHz(midi), len * stepSec * 0.95, v, ctx), at(stepTime(bar, step)), 1, 0);
        };
        switch (style.bassPattern) {
          case 'lofi': bnote(0, 6, bassRoot, 0.55); bnote(10, 4, bassRoot + (rng.chance(0.3) ? 7 : 0), 0.45); break;
          case 'pop': for (let s = 0; s < spb; s += 2) bnote(s, 2, bassRoot + (s === 14 && rng.chance(0.4) ? 7 : 0), 0.42); break;
          case 'pulse8': for (let s = 0; s < spb; s += 2) bnote(s, 2, bassRoot + (s % 4 === 2 ? 12 : 0), 0.38); break;
          case 'ostinato': for (let s = 0; s < spb; s += 1) bnote(s, 1, bassRoot + (s % 4 === 3 ? 12 : 0), 0.3); break;
          case 'drone': if (b % 2 === 0) { bnote(0, spb * 2, root, 0.35); bnote(0, spb * 2, root + 7, 0.18); } break;
          default: if (chordHold > 0) bnote(0, spb * style.barsPerChord, bassRoot, 0.5); break;
        }
      }

      // Lead melody: verse and chorus (chorus an octave up / denser), bridge uses motif B softly.
      if (style.lead && (sec.type === 'verse' || sec.type === 'chorus' || sec.type === 'bridge' || (genre === 'persian' && sec.type !== 'outro'))) {
        const phraseBar = b % 8;
        const motif = sec.type === 'bridge' ? motifB : phraseBar >= 6 ? motifB : motifA;
        const half = (phraseBar % 2) * spb;
        for (const note of motif) {
          if (note.step < half || note.step >= half + spb) continue;
          let d = note.deg + (phraseBar === 2 || phraseBar === 3 ? (note === motif[motif.length - 1] ? -1 : 0) : 0);
          const strong = note.step % (spb / beatsPerBar) === 0;
          // Strong beats snap to the nearest chord tone (scale degrees relative to the chord root).
          if (strong && style.progressions) d = [0, 2, 4, 7, 9].reduce((best, x) => (abs(x - d) < abs(best - d) ? x : best), 0);
          // Phrase end (bar 8 of the phrase, last note) resolves to the tonic.
          const isEnd = phraseBar === 7 && note === motif[motif.length - 1];
          const octave = sec.type === 'chorus' ? 24 : 12;
          const midi = isEnd ? root + octave + 12 : degreeToMidi(root + octave, scale, (style.progressions ? deg : 0) + d);
          const v = (sec.type === 'chorus' ? 0.32 : 0.24) * (style.lead === 'bell' ? 0.8 : 1);
          lead.mix(voice(style.lead, midiHz(midi), note.len * stepSec * 0.92, v, ctx), at(stepTime(bar, note.step - half) + humanize()), 1, 0.12);
          if (genre === 'persian' && sec.type === 'chorus' && rng.chance(0.6)) {
            // Santur answers the ney (tremolo on long notes).
            const reps = note.len >= 3 ? 3 : 1;
            for (let r = 0; r < reps; r += 1) lead.mix(voice('santur', midiHz(midi - 12), stepSec, 0.22, ctx), at(stepTime(bar, note.step - half + r) + 0.01), 1, -0.35);
          }
        }
      }
      if (genre === 'persian' && (sec.type === 'intro' || sec.type === 'verse')) {
        // Santur ostinato on the drone.
        for (let s = 0; s < spb; s += 1) {
          if (s % 3 === 2 && !rng.chance(0.5)) continue;
          const tone = degreeToMidi(root + 12, scale, [0, 2, 4, 2, 1, 0][s % 6] + (s >= 6 ? 0 : 0));
          lead.mix(voice('santur', midiHz(tone), stepSec, 0.16 + (s % 3 === 0 ? 0.06 : 0), ctx), at(stepTime(bar, s) + humanize()), 1, -0.3);
        }
      }

      // Drums.
      if (style.drums !== 'none') {
        const lastBarOfSection = b === sec.bars - 1 && !last;
        const play = (kind: Drum, step: number, v: number, pan = 0, tune = 1): void => {
          const t = stepTime(bar, step) + (kind === 'hat' ? humanize() * 0.5 : 0);
          drums.mix(drum(kind, v, ctx, tune), at(t), 1, pan);
          if (kind === 'kick' || kind === 'boom') kicks.push(t);
        };
        const quiet = e < 0.5;
        switch (style.drums) {
          case 'boombap':
            if (sec.type === 'intro' && b < 2) break;
            play('kick', 0, 0.8); if (rng.chance(0.6)) play('kick', 7, 0.55); play('kick', 10, 0.7);
            play('snare', 4, 0.5); play('snare', 12, 0.5);
            for (let s = 0; s < spb; s += 2) play('hat', s, (s % 4 === 0 ? 0.22 : 0.14) * (quiet ? 0.7 : 1), 0.3);
            break;
          case 'fourfloor':
            if (quiet && sec.type !== 'outro') { for (let s = 0; s < spb; s += 4) play('kick', s, 0.5); break; }
            for (let s = 0; s < spb; s += 4) play('kick', s, 0.85);
            play('clap', 4, 0.45, -0.1); play('clap', 12, 0.45, 0.1);
            for (let s = 2; s < spb; s += 4) play('openhat', s, 0.16, 0.35);
            for (let s = 0; s < spb; s += 1) if (s % 4 !== 2) play('hat', s, 0.08, -0.3);
            break;
          case 'pop':
            if (sec.type === 'intro' && b < 1) break;
            play('kick', 0, 0.8); play('kick', 8, 0.75); if (e > 0.8) play('kick', 10, 0.5);
            play('snare', 4, 0.5); play('snare', 12, 0.5); if (e > 0.8) { play('clap', 4, 0.3); play('clap', 12, 0.3); }
            for (let s = 0; s < spb; s += 2) play('hat', s, 0.16, 0.3);
            if (e > 0.8) for (let s = 1; s < spb; s += 2) play('shaker', s, 0.12, -0.4);
            break;
          case 'cinematic':
            if (e >= 0.9) {
              if (b % 2 === 0) play('boom', 0, 0.9);
              play('tom', 8, 0.5, -0.3, 1); play('tom', 11, 0.4, 0.3, 0.8); play('tom', 14, 0.45, 0, 0.7);
              play('snare', 12, 0.25);
            } else if (e >= 0.55) {
              play('tom', 0, 0.45, 0, 0.7); play('tom', 10, 0.3, 0.3, 0.9);
            }
            break;
          case 'tense':
            for (let s = 0; s < spb; s += 2) play('hat', s, 0.1, 0.4);
            if (e >= 0.55) { play('kick', 0, 0.7); play('kick', 6, 0.5); play('kick', 10, 0.6); play('snare', 12, 0.35); }
            if (e >= 0.9 && b % 4 === 0) play('boom', 0, 0.7);
            break;
          case 'persian':
            // 6/8: dum on 1, bak on the off-beats, daf in the chorus.
            if (sec.type === 'intro' && b < 2) break;
            play('dum', 0, 0.75); play('bak', 3, 0.4, 0.2); play('bak', 5, 0.3, -0.2); play('dum', 6, 0.6); play('bak', 9, 0.45, 0.2); play('bak', 11, 0.3, -0.2);
            if (e >= 0.9) { play('daf', 0, 0.45, -0.2); play('daf', 6, 0.4, 0.2); }
            break;
          default:
            break;
        }
        // Fills into the next section and a crash on energetic downbeats.
        if (lastBarOfSection && e >= 0.5 && style.drums !== 'persian') {
          const fill = style.drums === 'cinematic' ? 'tom' : 'snare';
          for (let s = spb - 4; s < spb; s += 1) play(fill, s, 0.25 + (s - (spb - 4)) * 0.08, (s % 2 ? 0.2 : -0.2), 1.1 - (s - (spb - 4)) * 0.08);
        }
        if (b === 0 && e >= 0.9 && style.drums !== 'persian' && style.drums !== 'boombap') play('crash', 0, 0.35, 0.25);
      }
    }
    bar0 += sec.bars;
  }

  // Side-chain ducking from the kicks (pads + bass breathe with the groove).
  if (style.sidechain > 0 && kicks.length) {
    const duck = new Float32Array(n).fill(1);
    const rel = 0.16 * sr;
    for (const k of kicks) {
      const s0 = at(k);
      for (let i = 0; i < rel * 2 && s0 + i < n; i += 1) {
        const g = 1 - style.sidechain * exp(-i / rel);
        if (s0 + i >= 0 && g < duck[s0 + i]) duck[s0 + i] = g;
      }
    }
    for (const bus of [pad, bass]) for (let i = 0; i < n; i += 1) { bus.l[i] *= duck[i]; bus.r[i] *= duck[i]; }
  }

  // Mix buses → master, with reverb sends.
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const sendL = new Float32Array(n);
  const sendR = new Float32Array(n);
  const buses: Array<[Bus, number, number]> = [
    [keys, 0.9, 0.35], [pad, 0.85, 0.6], [bass, 0.95, 0.02], [lead, 0.8, 0.45], [drums, 0.85, genre === 'cinematic' ? 0.3 : 0.12],
  ];
  highpassInPlace(pad.l, 120, sr); highpassInPlace(pad.r, 120, sr);
  for (const [bus, gain, send] of buses) {
    for (let i = 0; i < n; i += 1) {
      const l = bus.l[i] * gain;
      const r = bus.r[i] * gain;
      L[i] += l; R[i] += r;
      sendL[i] += l * send; sendR[i] += r * send;
    }
  }
  const verb = reverb(sendL, sendR, sr, style.reverb.size, style.reverb.damp);
  const wet = style.reverb.wet;
  for (let i = 0; i < n; i += 1) { L[i] += verb.l[i] * wet; R[i] += verb.r[i] * wet; }

  if (style.tape) {
    // Vinyl crackle + faint hiss, then the tape low-pass softens everything (incl. the noise).
    const crackle = ctx.noise;
    for (let i = 0; i < n; i += 1) {
      const c = crackle[(i * 7) % crackle.length];
      const pop = c > 0.9988 ? (c - 0.9988) * 90 : 0;
      const hiss = crackle[(i * 13 + 5) % crackle.length] * 0.0012;
      L[i] += hiss + pop * 0.1; R[i] += hiss * 0.9 + pop * 0.08;
    }
    lowpassInPlace(L, 6800, sr, 2); lowpassInPlace(R, 6800, sr, 2);
  }

  // Bus compressor (RMS-ish follower) + soft limiter + fades.
  let env = 0;
  const atk = exp(-1 / (0.005 * sr));
  const relC = exp(-1 / (0.15 * sr));
  let peakIn = 1e-9;
  for (let i = 0; i < n; i += 1) { const a = max(abs(L[i]), abs(R[i])); if (a > peakIn) peakIn = a; }
  const pre = 0.9 / peakIn;
  const thr = 0.45;
  for (let i = 0; i < n; i += 1) {
    const l = L[i] * pre;
    const r = R[i] * pre;
    const lvl = max(abs(l), abs(r));
    env = lvl > env ? atk * env + (1 - atk) * lvl : relC * env + (1 - relC) * lvl;
    const gain = env > thr ? pow(env / thr, 1 / 3 - 1) : 1;
    L[i] = l * gain;
    R[i] = r * gain;
  }
  let peak = 1e-9;
  for (let i = 0; i < n; i += 1) { const a = max(abs(L[i]), abs(R[i])); if (a > peak) peak = a; }
  const makeup = 0.95 / peak;
  const fadeIn = round(0.02 * sr);
  const fadeOut = round(min(3, max(1, seconds * 0.08)) * sr);
  const drive = 1.3;
  const norm = 0.93 / tanh(drive);
  for (let i = 0; i < n; i += 1) {
    let g = makeup;
    if (i < fadeIn) g *= i / fadeIn;
    if (i > n - fadeOut) g *= max(0, (n - i) / fadeOut);
    L[i] = tanh(L[i] * g * drive) * norm;
    R[i] = tanh(R[i] * g * drive) * norm;
  }

  let wav: Buffer;
  if (channels === 2) wav = encodeWav16(L, R, sr);
  else {
    const M = new Float32Array(n);
    for (let i = 0; i < n; i += 1) M[i] = (L[i] + R[i]) * 0.5;
    wav = encodeWav16(M, null, sr);
  }
  return {
    wav,
    seconds: round((n / sr) * 100) / 100,
    sampleRate: sr,
    channels,
    info: { genre, bpm, key: root, bars: totalBars, sections: sections.map((s) => `${s.type}:${s.bars}`), stepsPerBar: spb, version: COMPOSER_VERSION },
  };
}
