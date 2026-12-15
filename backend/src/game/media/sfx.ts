/**
 * SINA procedural sound effects (original SINA code).
 *
 * Inspired only by the general idea behind classic "sfxr"-style generators
 * (a few oscillator voices with a pitch glide and an envelope, randomised
 * around a per-sound preset); no code, preset table or parameter layout was
 * copied. Every sound is a small list of voices rendered at 22.05 kHz:
 *
 *   wave      square (with duty), saw, triangle, sine or noise
 *   pitch     exponential glide from `freq` to `freqEnd`, optional vibrato and
 *             one arpeggio step (pitch × `arpMult` after `arpAt` of the sound)
 *   envelope  linear attack, hold, then exponential release
 *   tone      one-pole low-pass whose cutoff can sweep
 *
 * The preset of each sound is fixed (jump rises, shoot falls, explosion is
 * filtered noise …); the seed only moves the numbers inside musical ranges, so
 * every game sounds a little different but a jump always sounds like a jump.
 */
import { Rng, createRng } from './rng';
import { SAMPLE_RATE, encodeWav } from './encoders';

export const SFX_KINDS = ['jump', 'hit', 'pickup', 'shoot', 'explosion', 'click', 'win', 'lose'] as const;
export type SfxKind = (typeof SFX_KINDS)[number];

export type Wave = 'square' | 'saw' | 'triangle' | 'sine' | 'noise';

export interface Voice {
  wave: Wave;
  freq: number;
  freqEnd: number;
  duty: number;
  attack: number;
  hold: number;
  release: number;
  volume: number;
  vibratoHz: number;
  vibratoDepth: number;
  arpAt: number;
  arpMult: number;
  /** Low-pass amount at the start and the end (0 = closed, 1 = open). */
  toneStart: number;
  toneEnd: number;
  /** Start offset in seconds (for sequenced notes such as the win jingle). */
  delay: number;
}

const voice = (v: Partial<Voice> & Pick<Voice, 'wave' | 'freq'>): Voice => ({
  freqEnd: v.freq, duty: 0.5, attack: 0.004, hold: 0.05, release: 0.12, volume: 0.6, vibratoHz: 0, vibratoDepth: 0,
  arpAt: 1, arpMult: 1, toneStart: 1, toneEnd: 1, delay: 0, ...v,
});

/** The voices of one sound effect, chosen from its preset and the seed. */
export function sfxVoices(kind: SfxKind, rng: Rng): Voice[] {
  switch (kind) {
    case 'jump': {
      const f = rng.range(260, 420);
      return [voice({ wave: rng.pick(['square', 'square', 'triangle'] as const), freq: f, freqEnd: f * rng.range(1.9, 2.7), duty: rng.range(0.22, 0.45), hold: rng.range(0.05, 0.09), release: rng.range(0.08, 0.14), volume: 0.5, toneEnd: 0.8 })];
    }
    case 'pickup': {
      const f = rng.range(780, 1100);
      return [voice({ wave: rng.pick(['square', 'triangle'] as const), freq: f, duty: 0.5, hold: rng.range(0.06, 0.1), release: rng.range(0.12, 0.2), arpAt: rng.range(0.25, 0.4), arpMult: rng.pick([4 / 3, 3 / 2, 2]), volume: 0.45 })];
    }
    case 'hit': {
      const f = rng.range(200, 300);
      return [
        voice({ wave: 'noise', freq: rng.range(1800, 3200), freqEnd: 400, hold: 0.02, release: rng.range(0.1, 0.16), volume: 0.55, toneStart: 0.9, toneEnd: 0.3 }),
        voice({ wave: 'square', freq: f, freqEnd: f * rng.range(0.3, 0.45), duty: 0.35, hold: 0.03, release: rng.range(0.1, 0.15), volume: 0.4 }),
      ];
    }
    case 'shoot': {
      const f = rng.range(880, 1350);
      return [voice({ wave: rng.pick(['saw', 'square'] as const), freq: f, freqEnd: f * rng.range(0.18, 0.3), duty: rng.range(0.15, 0.35), attack: 0.001, hold: 0.015, release: rng.range(0.07, 0.11), volume: 0.35, toneEnd: 0.5 })];
    }
    case 'explosion':
      return [
        voice({ wave: 'noise', freq: rng.range(900, 1500), freqEnd: rng.range(50, 90), attack: 0.002, hold: rng.range(0.04, 0.08), release: rng.range(0.4, 0.6), volume: 0.8, toneStart: 1, toneEnd: 0.08 }),
        voice({ wave: 'sine', freq: rng.range(90, 120), freqEnd: 38, attack: 0.002, hold: 0.05, release: 0.3, volume: 0.5 }),
      ];
    case 'click': {
      const f = rng.range(1300, 1800);
      return [voice({ wave: 'square', freq: f, freqEnd: f * 0.92, duty: 0.5, attack: 0.001, hold: 0.012, release: 0.025, volume: 0.3, toneStart: 0.7, toneEnd: 0.7 })];
    }
    case 'win': {
      const root = rng.range(440, 600);
      const steps = rng.pick([[1, 5 / 4, 3 / 2, 2], [1, 6 / 5, 3 / 2, 2], [1, 3 / 2, 5 / 4, 2]]);
      return steps.map((m, i) => voice({ wave: 'square', freq: root * m, duty: 0.35, hold: i === 3 ? 0.22 : 0.06, release: i === 3 ? 0.3 : 0.06, delay: i * 0.1, volume: 0.4, vibratoHz: i === 3 ? 6 : 0, vibratoDepth: i === 3 ? 0.01 : 0 }));
    }
    case 'lose': {
      const root = rng.range(330, 420);
      return [1, 0.89, 0.79, 0.67].map((m, i) => voice({ wave: 'triangle', freq: root * m, freqEnd: root * m * (i === 3 ? 0.7 : 1), hold: i === 3 ? 0.25 : 0.1, release: 0.18, delay: i * 0.16, volume: 0.5 }));
    }
    default:
      return [];
  }
}

function oscillator(wave: Wave, phase: number, duty: number, noise: number): number {
  const p = phase - Math.floor(phase);
  switch (wave) {
    case 'square': return p < duty ? 0.8 : -0.8;
    case 'saw': return 2 * p - 1;
    case 'triangle': return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
    case 'sine': return Math.sin(2 * Math.PI * p);
    default: return noise;
  }
}

/** Render voices into float samples (mixed, soft-clipped). */
export function renderVoices(voices: Voice[], rng: Rng, sampleRate = SAMPLE_RATE): Float32Array {
  const total = Math.max(...voices.map((v) => v.delay + v.attack + v.hold + v.release)) + 0.01;
  const out = new Float32Array(Math.ceil(total * sampleRate));
  for (const v of voices) {
    const len = v.attack + v.hold + v.release;
    const start = Math.round(v.delay * sampleRate);
    const n = Math.ceil(len * sampleRate);
    let phase = 0;
    let lastPhase = 0;
    let noise = rng.range(-1, 1);
    let lp = 0;
    for (let i = 0; i < n && start + i < out.length; i += 1) {
      const t = i / sampleRate;
      const k = t / len;
      let f = v.freq * Math.pow(v.freqEnd / v.freq, k);
      if (k >= v.arpAt) f *= v.arpMult;
      if (v.vibratoDepth > 0) f *= 1 + v.vibratoDepth * Math.sin(2 * Math.PI * v.vibratoHz * t);
      phase += f / sampleRate;
      if (Math.floor(phase) !== Math.floor(lastPhase) || (v.wave === 'noise' && (phase * 2) % 1 < (lastPhase * 2) % 1)) noise = rng.range(-1, 1);
      lastPhase = phase;
      const env = t < v.attack ? t / v.attack : t < v.attack + v.hold ? 1 : Math.exp(-5 * (t - v.attack - v.hold) / v.release);
      const tone = v.toneStart + (v.toneEnd - v.toneStart) * k;
      const alpha = Math.min(1, Math.max(0.01, tone * tone));
      lp += alpha * (oscillator(v.wave, phase, v.duty, noise) - lp);
      out[start + i] += lp * env * v.volume;
    }
  }
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i] * 1.2) * 0.9;
  // Short fade-out so the tail never clicks.
  const fade = Math.min(out.length, Math.round(0.006 * sampleRate));
  for (let i = 0; i < fade; i += 1) out[out.length - 1 - i] *= i / fade;
  return out;
}

/** One sound effect as a 16-bit WAV, deterministic for (seed, kind). */
export function generateSfx(kind: SfxKind, seed: string): Buffer {
  const rng = createRng(`sfx:${kind}:${seed}`);
  const voices = sfxVoices(kind, rng);
  return encodeWav(renderVoices(voices, rng.fork('render')), 16);
}
