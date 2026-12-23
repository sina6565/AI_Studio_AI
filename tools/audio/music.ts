/**
 * SINA AI STUDIO section music (owner feedback 2026-12-19: "the music is
 * awful" → very soft ambient melodies; a distinct style per world).
 *
 * Original, procedurally composed and synthesised here (SINA-authored code,
 * no samples, no third-party audio) → the project's own work, CC0-style
 * ownership like the rest of the kit (docs/SOUND_DESIGN.md).
 *
 * Every track is a seamless 20 s loop (5 chords × 4 s), rendered with a long
 * tail and crossfaded into its start, then softly mastered (gentle peak,
 * no hard transients). Mono, encoded small (64 kb/s) by build.mjs.
 */
import { createRng, type Rng } from '../../backend/src/game/media/rng';

export const MUSIC_SR = 44100;
const SR = MUSIC_SR;
export const LOOP_SECONDS = 20;
const TAIL = 3;
/** Pre-roll: pads swell in before the loop's first beat; folded onto the loop's end. */
const PRE = 1;

type Timbre = 'pad' | 'bell' | 'pluck' | 'glass' | 'string' | 'horn' | 'harp' | 'musicbox' | 'sub' | 'warm';

/** Note name → Hz (A4 = 440). Accepts e.g. 'C4', 'F#3', 'Bb2'. */
export function hz(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  const base: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const semi = base[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12;
  return 440 * 2 ** (semi / 12);
}

/** Harmonic recipe and envelope per timbre. All soft: no sharp attacks. */
const TIMBRES: Record<Timbre, { partials: [number, number][]; attack: number; decay: number; sustain: number; release: number }> = {
  pad: { partials: [[1, 1], [2, 0.22], [3, 0.08], [1.003, 0.6]], attack: 1.4, decay: 2, sustain: 0.85, release: 1.8 },
  warm: { partials: [[1, 1], [2, 0.45], [3, 0.25], [4, 0.12], [5, 0.06], [0.997, 0.7]], attack: 1.1, decay: 2, sustain: 0.8, release: 1.6 },
  string: { partials: [[1, 1], [2, 0.5], [3, 0.33], [4, 0.2], [5, 0.12], [6, 0.07], [1.004, 0.7]], attack: 1.6, decay: 2, sustain: 0.9, release: 2 },
  bell: { partials: [[1, 1], [2.01, 0.28], [3.98, 0.1], [5.4, 0.04]], attack: 0.02, decay: 1.6, sustain: 0, release: 1.2 },
  pluck: { partials: [[1, 1], [2, 0.35], [3, 0.12]], attack: 0.012, decay: 0.55, sustain: 0, release: 0.5 },
  glass: { partials: [[1, 1], [3, 0.12], [4.2, 0.05]], attack: 0.03, decay: 0.9, sustain: 0, release: 0.8 },
  horn: { partials: [[1, 1], [2, 0.55], [3, 0.3], [4, 0.14]], attack: 0.45, decay: 1.2, sustain: 0.7, release: 1 },
  harp: { partials: [[1, 1], [2, 0.3], [3, 0.1], [4, 0.05]], attack: 0.01, decay: 1.1, sustain: 0, release: 0.9 },
  musicbox: { partials: [[1, 1], [4, 0.18], [6.3, 0.06]], attack: 0.006, decay: 0.8, sustain: 0, release: 0.7 },
  sub: { partials: [[1, 1], [2, 0.1]], attack: 0.03, decay: 0.5, sustain: 0, release: 0.4 },
};

function envelope(t: number, dur: number, a: number, d: number, s: number, r: number): number {
  if (t < 0) return 0;
  let v: number;
  if (t < a) v = 0.5 - 0.5 * Math.cos((Math.PI * t) / a); // smooth rise
  else if (s > 0) v = s + (1 - s) * Math.exp(-(t - a) / d);
  else v = Math.exp(-(t - a) / d);
  if (t > dur) v *= Math.exp(-(t - dur) / (r / 3));
  return v;
}

/** Add one note. `dur` is how long it is held (pads); percussive timbres ring out on their own. */
function note(out: Float32Array, f: number, at: number, dur: number, gain: number, timbre: Timbre, vibrato = 0): void {
  const T = TIMBRES[timbre];
  const start = Math.round((at + PRE) * SR);
  const len = Math.round((dur + T.release * 2.5) * SR);
  const phases = T.partials.map(() => 0);
  for (let i = 0; i < len && start + i < out.length; i += 1) {
    const t = i / SR;
    const e = envelope(t, dur, T.attack, T.decay, T.sustain, T.release);
    if (e < 1e-4 && t > T.attack) break;
    const vib = vibrato ? 1 + vibrato * Math.sin(2 * Math.PI * 4.8 * t) * Math.min(1, t / 0.6) : 1;
    let s = 0;
    for (let k = 0; k < T.partials.length; k += 1) {
      const [mult, amp] = T.partials[k];
      // higher partials die faster (natural brightness decay)
      const damp = timbre === 'pad' || timbre === 'string' || timbre === 'warm' ? 1 : Math.exp(-t * (mult - 1) * 1.4);
      phases[k] += (f * mult * vib) / SR;
      s += Math.sin(2 * Math.PI * phases[k]) * amp * damp;
    }
    out[start + i] += s * e * gain;
  }
}

/** Soft "air": low-passed noise, very quiet. */
function air(out: Float32Array, rng: Rng, cutoff: number, gain: number): void {
  let low = 0;
  let band = 0;
  const f = Math.min(0.99, 2 * Math.sin((Math.PI * cutoff) / SR));
  for (let i = 0; i < out.length; i += 1) {
    const input = rng.range(-1, 1);
    low += f * band;
    const high = input - low - 0.7 * band;
    band += f * high;
    const t = i / SR;
    out[i] += band * gain * 0.35 * (0.7 + 0.3 * Math.sin(2 * Math.PI * t / 10));
  }
}

/** Gentle soft-noise tick (hi-hat-like, filtered, quiet). */
function tick(out: Float32Array, rng: Rng, at: number, gain: number): void {
  const start = Math.round((at + PRE) * SR);
  let low = 0;
  let band = 0;
  const f = Math.min(0.99, 2 * Math.sin((Math.PI * 7000) / SR));
  for (let i = 0; i < 0.12 * SR && start + i < out.length; i += 1) {
    const input = rng.range(-1, 1);
    low += f * band;
    const high = input - low - 0.5 * band;
    band += f * high;
    out[start + i] += high * gain * Math.exp(-i / SR / 0.025);
  }
}

/** One-pole low-pass to round off any brightness. */
function lowpass(out: Float32Array, cutoff: number): void {
  const a = Math.exp((-2 * Math.PI * cutoff) / SR);
  let y = 0;
  for (let i = 0; i < out.length; i += 1) {
    y = (1 - a) * out[i] + a * y;
    out[i] = y;
  }
}

/** Small Schroeder reverb (4 combs + 2 all-pass), wet mix in place. */
function reverb(out: Float32Array, wet: number, size = 1): void {
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => ({ buf: new Float32Array(Math.round(s * size * SR * 1.6)), i: 0, fb: 0.84, lp: 0 }));
  const aps = [0.005, 0.0017].map((s) => ({ buf: new Float32Array(Math.round(s * SR)), i: 0 }));
  for (let n = 0; n < out.length; n += 1) {
    const x = out[n];
    let acc = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      c.lp = y * 0.7 + c.lp * 0.3; // damping
      c.buf[c.i] = x + c.lp * c.fb;
      c.i = (c.i + 1) % c.buf.length;
      acc += y;
    }
    let y = acc / combs.length;
    for (const a of aps) {
      const b = a.buf[a.i];
      const v = y + b * 0.5;
      a.buf[a.i] = v;
      a.i = (a.i + 1) % a.buf.length;
      y = b - v * 0.5;
    }
    out[n] = x * (1 - wet * 0.5) + y * wet;
  }
}

/** Loop: the pre-roll folds onto the loop's end and the tail onto its start, so it wraps seamlessly. */
function fold(out: Float32Array): Float32Array {
  const pre = Math.round(PRE * SR);
  const n = Math.round(LOOP_SECONDS * SR);
  const body = out.slice(pre, pre + n);
  for (let i = 0; i < pre; i += 1) body[n - pre + i] += out[i];
  for (let i = pre + n; i < out.length; i += 1) body[(i - pre - n) % n] += out[i];
  return body;
}

/** Soft master: gentle peak target, smooth saturation, no clipping. */
function master(out: Float32Array, peak: number): Float32Array {
  let m = 0;
  for (const v of out) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 1;
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i] * g * 1.1) / Math.tanh(1.1);
  return out;
}

const buffer = () => new Float32Array(Math.round((PRE + LOOP_SECONDS + TAIL) * SR));
const CH = 4; // seconds per chord

interface Style {
  chords: string[][];
  pad: Timbre;
  padGain: number;
  bass?: Timbre;
  /** melody notes: [beat (in 8ths over the 20 s loop), note, length in 8ths] */
  melody?: { timbre: Timbre; gain: number; notes: [number, string, number][]; vibrato?: number };
  /** arpeggio over each chord: pattern of chord indices, step (s), timbre */
  arp?: { timbre: Timbre; gain: number; step: number; pattern: number[]; octave: number };
  ticks?: { every: number; gain: number };
  pulse?: { every: number; gain: number; note: string };
  airCutoff: number;
  airGain: number;
  reverb: number;
  lowpass: number;
  peak: number;
}

/** 8th-note grid: 20 s = 5 bars at 60 bpm (4 s per bar) → one 8th = 0.5 s. */
const E = 0.5;

const STYLES: Record<string, Style> = {
  /** Home: very soft, warm deep-space pad with a slow, sparse bell melody (F lydian colour). */
  'music-home': {
    chords: [['F3', 'A3', 'C4', 'E4', 'G4'], ['D3', 'F3', 'A3', 'C4', 'E4'], ['Bb2', 'D3', 'F3', 'A3', 'C4'], ['C3', 'E3', 'G3', 'B3', 'D4'], ['A2', 'C3', 'E3', 'G3', 'B3']],
    pad: 'pad', padGain: 0.07, bass: 'pad',
    melody: { timbre: 'bell', gain: 0.075, notes: [[1, 'C5', 3], [5, 'E5', 2], [9, 'A4', 4], [14, 'G4', 2], [17, 'F4', 3], [21, 'A4', 2], [25, 'C5', 4], [31, 'B4', 2], [34, 'G4', 4]] },
    airCutoff: 900, airGain: 0.012, reverb: 0.55, lowpass: 3200, peak: 0.3,
  },
  /** GAME: hopeful adventure — D dorian kalimba arpeggio over a pad, soft low pulse. */
  'music-game': {
    chords: [['D3', 'A3', 'C4', 'F4'], ['C3', 'G3', 'Bb3', 'E4'], ['Bb2', 'F3', 'A3', 'D4'], ['F3', 'A3', 'C4', 'E4'], ['G2', 'D3', 'F3', 'B3']],
    pad: 'warm', padGain: 0.045, bass: 'pad',
    arp: { timbre: 'pluck', gain: 0.06, step: 0.25, pattern: [0, 1, 2, 3, 2, 1, 3, 2], octave: 2 },
    pulse: { every: 1, gain: 0.05, note: 'D2' },
    airCutoff: 1200, airGain: 0.008, reverb: 0.4, lowpass: 4200, peak: 0.3,
  },
  /** WEB: airy glass — E major/lydian shimmering 16ths, very quiet, high pad. */
  'music-web': {
    chords: [['E3', 'B3', 'D#4', 'G#4'], ['A3', 'C#4', 'E4', 'G#4'], ['C#3', 'G#3', 'B3', 'E4'], ['B2', 'F#3', 'A#3', 'D#4'], ['A2', 'E3', 'G#3', 'C#4']],
    pad: 'pad', padGain: 0.05,
    arp: { timbre: 'glass', gain: 0.045, step: 0.125, pattern: [0, 2, 1, 3, 2, 0, 3, 1], octave: 2 },
    airCutoff: 2400, airGain: 0.006, reverb: 0.5, lowpass: 5200, peak: 0.28,
  },
  /** VIDEO: cinematic — A minor swelling strings, a slow horn line, soft distant booms. */
  'music-video': {
    chords: [['A2', 'E3', 'A3', 'C4'], ['F2', 'C3', 'F3', 'A3'], ['C3', 'G3', 'C4', 'E4'], ['G2', 'D3', 'G3', 'B3'], ['E2', 'B2', 'E3', 'G#3']],
    pad: 'string', padGain: 0.05, bass: 'string',
    melody: { timbre: 'horn', gain: 0.05, vibrato: 0.004, notes: [[0, 'E4', 6], [8, 'F4', 4], [12, 'E4', 4], [16, 'G4', 7], [24, 'D4', 4], [28, 'B3', 4], [32, 'E4', 6]] },
    pulse: { every: 4, gain: 0.07, note: 'A1' },
    airCutoff: 600, airGain: 0.01, reverb: 0.6, lowpass: 3000, peak: 0.3,
  },
  /** AUDIO: soft synthwave — C minor warm pad, gentle pulse and feathered ticks. */
  'music-audio': {
    chords: [['C3', 'G3', 'Bb3', 'Eb4'], ['Ab2', 'Eb3', 'G3', 'C4'], ['Eb3', 'Bb3', 'D4', 'G4'], ['Bb2', 'F3', 'Ab3', 'D4'], ['F2', 'C3', 'Eb3', 'Ab3']],
    pad: 'warm', padGain: 0.05, bass: 'warm',
    arp: { timbre: 'pluck', gain: 0.04, step: 0.25, pattern: [0, 2, 3, 2], octave: 1 },
    ticks: { every: 0.5, gain: 0.012 },
    pulse: { every: 1, gain: 0.045, note: 'C2' },
    airCutoff: 1500, airGain: 0.006, reverb: 0.42, lowpass: 3800, peak: 0.3,
  },
  /** CHARACTER: dreamy — G major harp rolls and a music-box tune. */
  'music-character': {
    chords: [['G2', 'D3', 'B3', 'F#4'], ['E3', 'B3', 'D4', 'G4'], ['C3', 'G3', 'B3', 'E4'], ['D3', 'A3', 'C4', 'F#4'], ['C3', 'E3', 'G3', 'D4']],
    pad: 'pad', padGain: 0.045,
    arp: { timbre: 'harp', gain: 0.05, step: 0.166, pattern: [0, 1, 2, 3, 2, 1], octave: 1 },
    melody: { timbre: 'musicbox', gain: 0.05, notes: [[0, 'B5', 2], [2, 'D6', 2], [4, 'G5', 4], [8, 'E6', 2], [10, 'D6', 2], [12, 'B5', 4], [16, 'C6', 2], [18, 'E6', 2], [20, 'G5', 4], [24, 'A5', 2], [26, 'F#5', 2], [28, 'D5', 4], [32, 'G5', 6]] },
    airCutoff: 1800, airGain: 0.005, reverb: 0.55, lowpass: 5200, peak: 0.28,
  },
  /** 3D: deep electronic ambient — B minor drone, slow sub pulse, shimmering glass partials. */
  'music-threeD': {
    chords: [['B1', 'F#2', 'B2', 'D3', 'F#3'], ['G1', 'D2', 'G2', 'B2', 'D3'], ['D2', 'A2', 'D3', 'F#3', 'A3'], ['A1', 'E2', 'A2', 'C#3', 'E3'], ['E2', 'B2', 'E3', 'G3', 'B3']],
    pad: 'warm', padGain: 0.045, bass: 'pad',
    arp: { timbre: 'glass', gain: 0.03, step: 0.5, pattern: [4, 2, 3, 1], octave: 2 },
    pulse: { every: 2, gain: 0.06, note: 'B1' },
    airCutoff: 700, airGain: 0.012, reverb: 0.6, lowpass: 3400, peak: 0.3,
  },
  /** Studio sections: calm creative focus — soft Dmaj9 rotation with a gentle bell answer. */
  'music-studio': {
    chords: [['D3', 'A3', 'C#4', 'E4'], ['B2', 'F#3', 'A3', 'D4'], ['G2', 'D3', 'F#3', 'B3'], ['A2', 'E3', 'G3', 'C#4'], ['G2', 'B2', 'D3', 'F#3']],
    pad: 'pad', padGain: 0.055,
    melody: { timbre: 'bell', gain: 0.055, notes: [[2, 'F#5', 3], [10, 'E5', 3], [18, 'D5', 3], [26, 'C#5', 3], [34, 'A4', 4]] },
    airCutoff: 1100, airGain: 0.008, reverb: 0.5, lowpass: 3400, peak: 0.28,
  },
  /** Workspace sections: quiet glass tones over a low bed. */
  'music-workspace': {
    chords: [['E2', 'B2', 'E3', 'G#3'], ['C#3', 'G#3', 'B3', 'E4'], ['A2', 'E3', 'G#3', 'C#4'], ['B2', 'F#3', 'A3', 'D#4'], ['A2', 'C#3', 'E3', 'B3']],
    pad: 'pad', padGain: 0.05,
    arp: { timbre: 'glass', gain: 0.03, step: 1, pattern: [3, 2], octave: 1 },
    airCutoff: 900, airGain: 0.006, reverb: 0.5, lowpass: 3200, peak: 0.26,
  },
};

export const MUSIC_TRACKS = Object.keys(STYLES);

export function renderMusic(name: string, seed: string): Float32Array {
  const st = STYLES[name];
  if (!st) throw new Error(`no music style ${name}`);
  const rng = createRng(`${seed}:${name}`);
  const out = buffer();
  st.chords.forEach((chord, ci) => {
    const at = ci * CH;
    chord.forEach((n, k) => note(out, hz(n), at - 0.3, CH + 0.2, st.padGain / (1 + k * 0.25), st.pad));
    if (st.bass) note(out, hz(chord[0]) / 2, at - 0.3, CH + 0.2, st.padGain * 0.9, st.bass);
    if (st.arp) {
      const steps = Math.round(CH / st.arp.step);
      for (let s = 0; s < steps; s += 1) {
        const idx = st.arp.pattern[s % st.arp.pattern.length] % chord.length;
        const f = hz(chord[idx]) * 2 ** (st.arp.octave - 1);
        const accent = s % st.arp.pattern.length === 0 ? 1 : 0.7 + rng.range(0, 0.2);
        note(out, f, at + s * st.arp.step, st.arp.step, st.arp.gain * accent, st.arp.timbre);
      }
    }
    if (st.pulse) {
      for (let b = 0; b < CH; b += st.pulse.every) note(out, hz(st.pulse.note), at + b, 0.2, st.pulse.gain, 'sub');
    }
    if (st.ticks) {
      for (let b = st.ticks.every; b < CH; b += st.ticks.every * 2) tick(out, rng.fork(`t${ci}${b}`), at + b, st.ticks.gain);
    }
  });
  if (st.melody) {
    for (const [beat, n, len] of st.melody.notes) note(out, hz(n), beat * E, len * E, st.melody.gain, st.melody.timbre, st.melody.vibrato ?? 0);
  }
  air(out, rng.fork('air'), st.airCutoff, st.airGain);
  lowpass(out, st.lowpass);
  reverb(out, st.reverb);
  return master(fold(out), st.peak);
}
