/**
 * SINA procedural background music (original SINA code).
 *
 * A seeded 8-bar chiptune / ambient loop per mood:
 *   mood     → scale, tempo range, chord progressions, instrument colours, drum feel
 *   seed     → key, tempo, progression, bass pattern, a 2-bar lead motif and its
 *              variations (A A' B A form), arpeggio and drum fills
 * Voices: pulse lead, triangle bass, quiet pulse arpeggio or sine pad, and noise
 * / sine drums. The loop is seamless: note tails that run past the last bar are
 * wrapped onto the start, so Godot can loop the whole file sample-exact.
 *
 * Output: 8-bit mono WAV at 22.05 kHz (about 13–23 s, 300–500 KB) — small enough
 * to ship inside every web game. Rendering takes well under a second on a CPU.
 */
import { createRng } from './rng';
import { SAMPLE_RATE, encodeWav } from './encoders';

export const MUSIC_MOODS = ['happy', 'calm', 'tense', 'epic', 'spooky'] as const;
export type MusicMood = (typeof MUSIC_MOODS)[number];

interface MoodStyle {
  scale: number[];
  bpm: [number, number];
  /** Chord roots as scale degrees (0-based), one per bar, 4 bars (played twice with variation). */
  progressions: number[][];
  lead: 'square' | 'triangle' | 'sine';
  leadDuty: number;
  bed: 'arp' | 'pad';
  drums: 'drive' | 'pop' | 'soft' | 'march' | 'none';
  /** Base MIDI note range for the key (bass octave). */
  key: [number, number];
  swingNotes: number[];
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];

export const MOOD_STYLES: Record<MusicMood, MoodStyle> = {
  happy: { scale: MAJOR, bpm: [126, 146], progressions: [[0, 4, 5, 3], [0, 3, 4, 3], [5, 3, 0, 4], [0, 5, 3, 4]], lead: 'square', leadDuty: 0.25, bed: 'arp', drums: 'pop', key: [43, 50], swingNotes: [1, 2, 2, 4] },
  calm: { scale: LYDIAN, bpm: [80, 96], progressions: [[0, 2, 3, 0], [0, 3, 5, 4], [3, 0, 4, 5]], lead: 'triangle', leadDuty: 0.5, bed: 'pad', drums: 'soft', key: [41, 48], swingNotes: [2, 4, 4, 8] },
  tense: { scale: MINOR, bpm: [136, 158], progressions: [[0, 5, 2, 6], [0, 3, 4, 0], [0, 6, 5, 6]], lead: 'square', leadDuty: 0.125, bed: 'arp', drums: 'drive', key: [40, 46], swingNotes: [1, 1, 2, 2] },
  epic: { scale: DORIAN, bpm: [108, 124], progressions: [[0, 6, 5, 6], [0, 3, 6, 4], [0, 5, 6, 0]], lead: 'square', leadDuty: 0.5, bed: 'arp', drums: 'march', key: [38, 45], swingNotes: [2, 2, 4, 6] },
  spooky: { scale: PHRYGIAN, bpm: [76, 92], progressions: [[0, 1, 0, 6], [0, 5, 1, 0], [0, 3, 1, 6]], lead: 'sine', leadDuty: 0.5, bed: 'pad', drums: 'none', key: [38, 44], swingNotes: [2, 4, 6, 8] },
};

const STEPS_PER_BAR = 16;
const BARS = 8;

const midiHz = (note: number): number => 440 * Math.pow(2, (note - 69) / 12);

/** MIDI note of a scale degree (degrees past the scale wrap into higher octaves). */
function degreeNote(root: number, scale: number[], degree: number): number {
  const octave = Math.floor(degree / scale.length);
  const index = ((degree % scale.length) + scale.length) % scale.length;
  return root + 12 * octave + scale[index];
}

interface Note { start: number; length: number; midi: number; wave: 'square' | 'triangle' | 'sine' | 'kick' | 'snare' | 'hat'; volume: number; duty?: number; release?: number }

export interface MusicLoopInfo { mood: MusicMood; bpm: number; bars: number; keyMidi: number; progression: number[]; samples: number; seconds: number }

/** Compose the note list of one loop (pure, seeded). */
export function composeLoop(mood: MusicMood, seed: string): { notes: Note[]; info: Omit<MusicLoopInfo, 'samples' | 'seconds'>; stepSeconds: number } {
  const style = MOOD_STYLES[mood];
  const rng = createRng(`music:${mood}:${seed}`);
  const bpm = Math.round(rng.range(style.bpm[0], style.bpm[1]));
  const keyMidi = rng.int(style.key[0], style.key[1]);
  const progression = rng.pick(style.progressions);
  const stepSeconds = 60 / bpm / 4;
  const notes: Note[] = [];
  const chordAt = (bar: number): number => {
    const second = bar >= 4;
    const degree = progression[bar % 4];
    // Second half: swap the 3rd chord for a neighbour now and then (keeps the loop from feeling static).
    return second && bar % 4 === 2 && rng.chance(0.5) ? degree + rng.pick([1, -1, 2]) : degree;
  };
  const chords = Array.from({ length: BARS }, (_, bar) => chordAt(bar));

  // Bass: root on the beat, octave / fifth hops from a seeded 16-step pattern.
  const bassPattern = Array.from({ length: STEPS_PER_BAR }, (_, s) => (s % 4 === 0 ? 1 : rng.chance(mood === 'tense' ? 0.55 : mood === 'calm' || mood === 'spooky' ? 0.05 : 0.25) ? 2 : 0));
  for (let bar = 0; bar < BARS; bar += 1) {
    for (let s = 0; s < STEPS_PER_BAR; s += 1) {
      if (!bassPattern[s]) continue;
      const hop = bassPattern[s] === 2 ? rng.pick([0, 7, 12]) : 0;
      const note = degreeNote(keyMidi, style.scale, chords[bar]) + hop;
      const length = mood === 'calm' || mood === 'spooky' ? (s % 8 === 0 ? 8 : 4) : 2;
      if ((mood === 'calm' || mood === 'spooky') && s % 8 !== 0) continue;
      notes.push({ start: bar * STEPS_PER_BAR + s, length, midi: note, wave: 'triangle', volume: 0.55 });
    }
  }

  // Lead: a 2-bar motif from a scale random walk biased to chord tones; form A A' B A.
  const motif = (variation: number): Array<{ step: number; length: number; degree: number }> => {
    const r = rng.fork(`motif${variation}`);
    const out: Array<{ step: number; length: number; degree: number }> = [];
    let step = 0;
    let degree = r.pick([2, 4, 7]);
    while (step < STEPS_PER_BAR * 2) {
      const length = r.pick(style.swingNotes);
      if (r.chance(mood === 'calm' || mood === 'spooky' ? 0.3 : 0.15)) { step += length; continue; }
      degree += r.pick([-2, -1, -1, 0, 1, 1, 2, 3]);
      degree = Math.max(0, Math.min(11, degree));
      out.push({ step, length: Math.min(length, STEPS_PER_BAR * 2 - step), degree });
      step += length;
    }
    return out;
  };
  const a = motif(0);
  const b = motif(1);
  const aVar = a.map((n, i) => (i === a.length - 1 ? { ...n, degree: Math.max(0, n.degree - 2) } : n));
  const form = [a, aVar, b, a];
  for (let part = 0; part < 4; part += 1) {
    for (const n of form[part]) {
      const bar = part * 2 + Math.floor(n.step / STEPS_PER_BAR);
      // Notes on a beat snap to the nearest tone of the bar's chord, so the walk stays consonant.
      let degree = n.degree;
      if (n.step % 4 === 0) {
        const tones = [0, 2, 4, 7, 9, 11].map((d) => chords[bar] + d);
        degree = tones.reduce((best, d) => (Math.abs(d - degree) < Math.abs(best - degree) ? d : best), tones[0]);
      }
      notes.push({
        start: part * STEPS_PER_BAR * 2 + n.step, length: n.length, midi: degreeNote(keyMidi + 24, style.scale, degree),
        wave: style.lead, volume: style.lead === 'square' ? 0.3 : 0.42, duty: style.leadDuty, release: mood === 'spooky' ? 0.5 : 0.12,
      });
    }
  }

  // Bed: arpeggio of the chord (16ths) or a sustained sine pad.
  for (let bar = 0; bar < BARS; bar += 1) {
    const tones = [0, 2, 4].map((d) => degreeNote(keyMidi + 12, style.scale, chords[bar] + d));
    if (style.bed === 'arp') {
      const order = rng.pick([[0, 1, 2, 1], [0, 1, 2, 3], [2, 1, 0, 1]]);
      for (let s = 0; s < STEPS_PER_BAR; s += mood === 'epic' ? 2 : 1) {
        const k = order[(s / (mood === 'epic' ? 2 : 1)) % order.length];
        notes.push({ start: bar * STEPS_PER_BAR + s, length: 1, midi: k === 3 ? tones[0] + 12 : tones[k], wave: 'square', volume: 0.1, duty: 0.5, release: 0.04 });
      }
    } else {
      for (const tone of tones) notes.push({ start: bar * STEPS_PER_BAR, length: STEPS_PER_BAR, midi: tone, wave: 'sine', volume: 0.12, release: 0.6 });
    }
  }

  // Drums.
  const fillBar = rng.pick([3, 7]);
  for (let bar = 0; bar < BARS; bar += 1) {
    for (let s = 0; s < STEPS_PER_BAR; s += 1) {
      const add = (wave: Note['wave'], volume: number): void => { notes.push({ start: bar * STEPS_PER_BAR + s, length: 1, midi: 0, wave, volume }); };
      switch (style.drums) {
        case 'pop':
          if (s % 8 === 0) add('kick', 0.7);
          if (s % 8 === 4) add('snare', 0.45);
          if (s % 2 === 0) add('hat', 0.12);
          break;
        case 'drive':
          if (s % 4 === 0) add('kick', 0.7);
          if (s % 8 === 4) add('snare', 0.45);
          add('hat', s % 2 === 0 ? 0.14 : 0.07);
          break;
        case 'march':
          if (s === 0 || s === 10) add('kick', 0.75);
          if (s % 8 === 4 || (bar === fillBar && s >= 12)) add('snare', 0.4);
          if (s % 4 === 2) add('hat', 0.1);
          break;
        case 'soft':
          if (s === 0) add('kick', 0.4);
          if (s % 4 === 2) add('hat', 0.06);
          break;
        default:
          break;
      }
    }
  }
  return { notes, info: { mood, bpm, bars: BARS, keyMidi, progression: chords }, stepSeconds };
}

/** Render the loop to float samples; tails past the end wrap to the start (seamless loop). */
export function renderLoop(notes: Note[], stepSeconds: number, seed: string, sampleRate = SAMPLE_RATE): Float32Array {
  const total = Math.round(BARS * STEPS_PER_BAR * stepSeconds * sampleRate);
  const out = new Float32Array(total);
  const rng = createRng(`music-noise:${seed}`);
  // Plain loops per voice type (no per-sample closures), with Math functions held locally: global
  // lookups are slow inside sandboxes such as Jest's vm context.
  const { sin, exp, PI } = Math;
  const noise = new Float32Array(4096);
  for (let i = 0; i < noise.length; i += 1) noise[i] = rng.range(-1, 1);
  let noiseAt = 0;
  for (const note of notes) {
    const start = Math.round(note.start * stepSeconds * sampleRate);
    const vol = note.volume;
    if (note.wave === 'kick') {
      const n = Math.round(0.22 * sampleRate);
      let ph = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sampleRate;
        ph += (50 + 110 * exp(-t * 30)) / sampleRate;
        out[(start + i) % total] += sin(2 * PI * ph) * exp(-t * 14) * vol;
      }
      continue;
    }
    if (note.wave === 'snare' || note.wave === 'hat') {
      const hat = note.wave === 'hat';
      const n = Math.round((hat ? 0.05 : 0.16) * sampleRate);
      const decay = hat ? 70 : 22;
      let prev = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sampleRate;
        const white = noise[noiseAt];
        noiseAt = (noiseAt + 7) % noise.length;
        const v = hat ? white - prev : white * 0.8 + sin(2 * PI * 190 * t) * 0.3;
        prev = white;
        out[(start + i) % total] += v * exp(-t * decay) * vol;
      }
      continue;
    }
    const hz = midiHz(note.midi);
    const duty = note.duty ?? 0.5;
    const holdSeconds = note.length * stepSeconds;
    const release = note.release ?? 0.08;
    const n = Math.round((holdSeconds + release) * sampleRate);
    const holdSamples = holdSeconds * sampleRate;
    const releaseRate = exp(-(5 / release) / sampleRate);
    const step = hz / sampleRate;
    let p = 0;
    let tail = 0.75;
    for (let i = 0; i < n; i += 1) {
      let raw: number;
      if (note.wave === 'square') raw = p < duty ? 0.7 : -0.7;
      else if (note.wave === 'triangle') raw = p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
      else raw = sin(2 * PI * p);
      const attack = i < 132 ? i / 132 : 1;
      let env: number;
      if (i < holdSamples) env = 1 - 0.25 * (i / Math.max(holdSamples, 1));
      else { env = tail; tail *= releaseRate; }
      out[(start + i) % total] += raw * attack * env * vol;
      p += step;
      if (p >= 1) p -= 1;
    }
  }
  // Normalise to a calm peak and soft-clip.
  let peak = 0;
  for (let i = 0; i < total; i += 1) { const a = out[i] < 0 ? -out[i] : out[i]; if (a > peak) peak = a; }
  const gain = peak > 0 ? 0.85 / peak : 1;
  const { tanh } = Math;
  for (let i = 0; i < total; i += 1) out[i] = tanh(out[i] * gain * 1.1) * 0.92;
  return out;
}

/** A seamless looping background track for a mood (8-bit WAV + facts about it). */
export function generateMusicLoop(mood: MusicMood, seed: string): { wav: Buffer; info: MusicLoopInfo } {
  const { notes, info, stepSeconds } = composeLoop(mood, seed);
  const samples = renderLoop(notes, stepSeconds, seed);
  const even = samples.length % 2 === 0 ? samples : samples.subarray(0, samples.length - 1);
  return { wav: encodeWav(even, 8), info: { ...info, samples: even.length, seconds: Math.round((even.length / SAMPLE_RATE) * 100) / 100 } };
}

export function isMusicMood(value: unknown): value is MusicMood {
  return typeof value === 'string' && (MUSIC_MOODS as readonly string[]).includes(value);
}
