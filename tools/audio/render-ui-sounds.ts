/**
 * Renders the SINA AI STUDIO interface sound kit (web + mobile) from code.
 *
 * Every sound is synthesised here or by the backend's own procedural sound
 * generator (backend/src/game/media/sfx.ts — original SINA code): no samples,
 * no recordings, no third-party audio. The output is therefore original work
 * of the project (see docs/SOUND_DESIGN.md for the licence note).
 *
 * Usage (from the repo root):
 *   node tools/audio/build.mjs            # bundles this file with esbuild, runs it, encodes MP3 with ffmpeg
 *
 * Output: frontend/public/sfx/<name>.mp3 and mobile/assets/sfx/<name>.mp3
 * plus tools/audio/manifest.json (name, seconds, seed, generator).
 */
import fs from 'fs';
import path from 'path';
import { renderVoices, sfxVoices, type Voice } from '../../backend/src/game/media/sfx';
import { createRng, type Rng } from '../../backend/src/game/media/rng';
import { encodeWav } from '../../backend/src/game/media/encoders';

const SR = 44100;
const SEED = 'sina-ui-kit-v3';

const voice = (v: Partial<Voice> & Pick<Voice, 'wave' | 'freq'>): Voice => ({
  freqEnd: v.freq, duty: 0.5, attack: 0.004, hold: 0.05, release: 0.12, volume: 0.6, vibratoHz: 0, vibratoDepth: 0,
  arpAt: 1, arpMult: 1, toneStart: 1, toneEnd: 1, delay: 0, ...v,
});

/* ------------------------------------------------------------------ */
/* Small DSP helpers (SINA-authored)                                   */
/* ------------------------------------------------------------------ */
function buffer(seconds: number): Float32Array {
  return new Float32Array(Math.round(seconds * SR));
}

/** State-variable low-pass over white noise with a time-varying cutoff (Hz). */
function filteredNoise(out: Float32Array, rng: Rng, cutoff: (t: number) => number, gain: (t: number) => number, start = 0, bandpass = false): void {
  let low = 0;
  let band = 0;
  for (let i = start; i < out.length; i += 1) {
    const t = (i - start) / SR;
    const f = Math.min(0.99, 2 * Math.sin((Math.PI * Math.min(cutoff(t), SR / 3)) / SR));
    const input = rng.range(-1, 1);
    low += f * band;
    const high = input - low - 0.6 * band;
    band += f * high;
    out[i] += (bandpass ? band : low) * gain(t);
  }
}

function sine(out: Float32Array, freq: (t: number) => number, gain: (t: number) => number, start = 0, length = out.length - start): void {
  let ph = 0;
  for (let i = 0; i < length && start + i < out.length; i += 1) {
    const t = i / SR;
    ph += freq(t) / SR;
    out[start + i] += Math.sin(2 * Math.PI * ph) * gain(t);
  }
}

function mix(out: Float32Array, src: Float32Array, at = 0, gain = 1): void {
  const s = Math.round(at * SR);
  for (let i = 0; i < src.length && s + i < out.length; i += 1) out[s + i] += src[i] * gain;
}

function normalise(out: Float32Array, peak = 0.8): Float32Array {
  let m = 0;
  for (const v of out) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 1;
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i] * g * 1.05);
  return out;
}

function fadeEdges(out: Float32Array, inS = 0.004, outS = 0.02): Float32Array {
  const a = Math.round(inS * SR);
  const b = Math.round(outS * SR);
  for (let i = 0; i < a && i < out.length; i += 1) out[i] *= i / a;
  for (let i = 0; i < b && i < out.length; i += 1) out[out.length - 1 - i] *= i / b;
  return out;
}

/** Make a loop seamless: crossfade the last `xf` seconds into the start. */
function seamless(out: Float32Array, xf = 0.5): Float32Array {
  const n = Math.round(xf * SR);
  const body = out.slice(0, out.length - n);
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    body[i] = body[i] * k + out[out.length - n + i] * (1 - k);
  }
  return body;
}

const env = (a: number, d: number) => (t: number) => (t < a ? t / a : Math.exp(-(t - a) / d));

/* ------------------------------------------------------------------ */
/* The kit                                                             */
/* ------------------------------------------------------------------ */
type Recipe = () => Float32Array;

const RECIPES: Record<string, Recipe> = {
  /** Cinematic intro whoosh: noise swells and opens, a low sweep underneath. */
  whoosh: () => {
    const rng = createRng(`${SEED}:whoosh`);
    const out = buffer(1.6);
    filteredNoise(out, rng, (t) => 250 + 5200 * Math.sin(Math.min(1, t / 1.5) * Math.PI) ** 2, (t) => 0.5 * Math.sin(Math.min(1, t / 1.55) * Math.PI) ** 1.5, 0, true);
    sine(out, (t) => 70 + 50 * t, (t) => 0.25 * Math.sin(Math.min(1, t / 1.55) * Math.PI));
    return fadeEdges(normalise(out, 0.7));
  },
  /** Hover: a very short glassy tick. */
  hover: () => {
    const out = buffer(0.07);
    sine(out, () => 2350, env(0.002, 0.012));
    sine(out, () => 3520, (t) => 0.4 * env(0.001, 0.008)(t));
    return fadeEdges(normalise(out, 0.35), 0.001, 0.01);
  },
  /** Click: the backend's click preset with a soft body. */
  click: () => {
    const rng = createRng(`${SEED}:click`);
    const v = sfxVoices('click', rng.fork('v'));
    const body = renderVoices(v, rng.fork('r'), SR);
    const out = buffer(0.12);
    mix(out, body, 0, 0.7);
    sine(out, (t) => 520 - 900 * t, env(0.001, 0.03), 0);
    return fadeEdges(normalise(out, 0.55), 0.001, 0.02);
  },
  /** Zoom into a planet: rising air, a pitch climb, then a sub "arrival" thump. */
  zoom: () => {
    const rng = createRng(`${SEED}:zoom`);
    const out = buffer(2.2);
    filteredNoise(out, rng, (t) => 300 + 2600 * Math.min(1, t / 1.7) ** 2, (t) => 0.42 * Math.min(1, t / 1.2) * (t < 1.8 ? 1 : Math.exp(-(t - 1.8) * 9)), 0, true);
    sine(out, (t) => 110 * Math.pow(4, Math.min(1, t / 1.75)), (t) => 0.12 * Math.min(1, t / 1.4) * (t < 1.75 ? 1 : Math.exp(-(t - 1.75) * 14)));
    sine(out, (t) => 58 * Math.exp(-t * 2), env(0.004, 0.32), Math.round(1.72 * SR));
    return fadeEdges(normalise(out, 0.78));
  },
  /** Section transition: short airy swish. */
  transition: () => {
    const rng = createRng(`${SEED}:transition`);
    const out = buffer(0.7);
    filteredNoise(out, rng, (t) => 900 + 4200 * Math.sin((t / 0.7) * Math.PI), (t) => 0.5 * Math.sin((t / 0.7) * Math.PI) ** 2, 0, true);
    sine(out, (t) => 180 + 140 * t, (t) => 0.1 * Math.sin((t / 0.7) * Math.PI));
    return fadeEdges(normalise(out, 0.5));
  },
  /** Chart / shape animating in: a quick rising data arpeggio. */
  chart: () => {
    const out = buffer(0.62);
    [0, 4, 7, 12, 16].forEach((semi, i) => {
      const f = 660 * Math.pow(2, semi / 12);
      sine(out, () => f, env(0.003, 0.05), Math.round(i * 0.075 * SR), Math.round(0.2 * SR));
    });
    return fadeEdges(normalise(out, 0.38));
  },
  /** Game reel hit (fighting genre): the backend's hit preset, heavier. */
  hit: () => {
    const rng = createRng(`${SEED}:hit`);
    const body = renderVoices(sfxVoices('hit', rng.fork('v')), rng.fork('r'), SR);
    const out = buffer(0.3);
    mix(out, body, 0, 0.9);
    sine(out, (t) => 90 * Math.exp(-t * 6), env(0.002, 0.08));
    return fadeEdges(normalise(out, 0.6));
  },
  /** Rally engine rev (loopable 2 s): saw-ish harmonics with throttle wobble. */
  engine: () => {
    const rng = createRng(`${SEED}:engine`);
    const out = buffer(2.5);
    const rpm = (t: number) => 62 + 26 * Math.sin(t * Math.PI * 0.8) ** 2;
    for (let h = 1; h <= 6; h += 1) sine(out, (t) => rpm(t) * h, () => 0.22 / h);
    filteredNoise(out, rng, () => 900, () => 0.12);
    return seamless(normalise(out, 0.45), 0.5);
  },
  /** Robot servo: whirr with vibrato and two answering bleeps. */
  servo: () => {
    const rng = createRng(`${SEED}:servo`);
    const out = buffer(0.9);
    mix(out, renderVoices([
      voice({ wave: 'saw', freq: 220, freqEnd: 420, hold: 0.28, release: 0.12, volume: 0.25, vibratoHz: 28, vibratoDepth: 0.04, toneStart: 0.35, toneEnd: 0.45 }),
      voice({ wave: 'sine', freq: 1320, hold: 0.05, release: 0.06, volume: 0.25, delay: 0.46 }),
      voice({ wave: 'sine', freq: 1760, hold: 0.06, release: 0.08, volume: 0.22, delay: 0.6 }),
    ], rng, SR));
    return fadeEdges(normalise(out, 0.45));
  },
  /** City ambience loop (12 s): traffic wash, a low hum, distant tram chimes. */
  'ambience-city': () => {
    const rng = createRng(`${SEED}:city`);
    const out = buffer(12.5);
    filteredNoise(out, rng.fork('wash'), (t) => 420 + 160 * Math.sin(t * 0.9), (t) => 0.32 + 0.08 * Math.sin(t * 0.37));
    sine(out, () => 55, () => 0.08);
    sine(out, () => 110.4, () => 0.035);
    [1.8, 6.2, 10.1].forEach((at, k) => {
      const f = [659.3, 784, 587.3][k];
      sine(out, () => f, env(0.01, 0.6), Math.round(at * SR), Math.round(2 * SR));
      sine(out, () => f * 1.5, (t) => 0.4 * env(0.01, 0.5)(t), Math.round((at + 0.22) * SR), Math.round(2 * SR));
    });
    // passing car swells
    [3.4, 8.3].forEach((at) => filteredNoise(out, rng.fork(`car${at}`), (t) => 600 + 900 * Math.sin(Math.min(1, t / 2) * Math.PI), (t) => (t < 2 ? 0.28 * Math.sin((t / 2) * Math.PI) : 0), Math.round(at * SR), true));
    return seamless(normalise(out, 0.4), 0.5);
  },
  /** Robot bay ambience loop (10 s): warm drone, soft data chirps. */
  'ambience-robot': () => {
    const rng = createRng(`${SEED}:robot-amb`);
    const out = buffer(10.5);
    sine(out, (t) => 73.4 + 0.6 * Math.sin(t * 0.5), () => 0.12);
    sine(out, () => 110, (t) => 0.05 + 0.03 * Math.sin(t * 0.8));
    filteredNoise(out, rng.fork('air'), () => 300, () => 0.08);
    for (let k = 0; k < 9; k += 1) {
      const at = 0.6 + k * 1.05 + rng.range(0, 0.3);
      const f = rng.pick([1046.5, 1174.7, 1318.5, 1568]);
      sine(out, () => f, env(0.003, 0.06), Math.round(at * SR), Math.round(0.25 * SR));
    }
    return seamless(normalise(out, 0.35), 0.5);
  },
  /** Deep-space pad loop (16 s): slow detuned chord swells with stellar air. */
  'ambience-space': () => {
    const rng = createRng(`${SEED}:space`);
    const out = buffer(16.5);
    const chord = [73.42, 110, 146.83, 174.61, 220, 261.63]; // D2 A2 D3 F3 A3 C4
    chord.forEach((f, k) => {
      const rate = 0.11 + k * 0.023;
      const phase = rng.range(0, Math.PI * 2);
      const amp = 0.16 / (1 + k * 0.35);
      sine(out, (t) => f * (1 + 0.0025 * Math.sin(t * 0.7 + k)), (t) => amp * (0.55 + 0.45 * Math.sin(t * rate * Math.PI * 2 + phase)));
      sine(out, (t) => f * 1.003, (t) => amp * 0.5 * (0.55 + 0.45 * Math.sin(t * rate * Math.PI * 2 + phase + 1)));
    });
    filteredNoise(out, rng.fork('air'), (t) => 1400 + 700 * Math.sin(t * 0.4), () => 0.05, 0, true);
    return seamless(normalise(out, 0.38), 0.5);
  },
  /** SINA Home: a warm, slow-moving deep-space score with a gold-toned D-minor pad. */
  'music-home': () => {
    const rng = createRng(`${SEED}:music-home`);
    const out = buffer(17.25);
    const chord = [73.42, 110, 146.83, 174.61, 220, 261.63];
    chord.forEach((f, k) => {
      const rate = 0.09 + k * 0.017;
      const phase = rng.range(0, Math.PI * 2);
      const amp = 0.12 / (1 + k * 0.38);
      sine(out, (t) => f * (1 + 0.0018 * Math.sin(t * 0.55 + k)), (t) => amp * (0.58 + 0.42 * Math.sin(t * rate * Math.PI * 2 + phase)));
      sine(out, (t) => f * 1.003, (t) => amp * 0.42 * (0.58 + 0.42 * Math.sin(t * rate * Math.PI * 2 + phase + 1)));
    });
    filteredNoise(out, rng.fork('air'), (t) => 1250 + 520 * Math.sin(t * 0.31), () => 0.025, 0, true);
    return seamless(normalise(out, 0.34), 0.75);
  },
  /** SINA Studio: restrained electronic pulse and a glassy, evolving arpeggio. */
  'music-studio': () => {
    const out = buffer(17.25);
    const beat = 60 / 96;
    const scale = [293.66, 349.23, 440, 523.25, 659.25, 523.25, 440, 349.23];
    for (let i = 0; i < 32; i += 1) {
      const at = i * beat / 2;
      const f = scale[i % scale.length];
      sine(out, () => f, (t) => 0.045 * env(0.004, 0.16)(t), Math.round(at * SR), Math.round(0.42 * SR));
      sine(out, () => f * 2.003, (t) => 0.014 * env(0.003, 0.11)(t), Math.round(at * SR), Math.round(0.3 * SR));
    }
    [55, 73.42, 110].forEach((f, k) => sine(out, (t) => f * (1 + 0.001 * Math.sin(t * 0.6 + k)), (t) => 0.055 / (k + 1) * (0.65 + 0.35 * Math.sin(t * 0.5 + k))));
    return seamless(normalise(out, 0.32), 0.75);
  },
  /** SINA Workspace: calm glass tones over a soft low-frequency bed. */
  'music-workspace': () => {
    const out = buffer(17.25);
    [55, 82.41, 110, 164.81, 220, 329.63].forEach((f, k) => {
      const amp = 0.07 / (1 + k * 0.45);
      sine(out, (t) => f * (1 + 0.0015 * Math.sin(t * 0.4 + k)), (t) => amp * (0.68 + 0.32 * Math.sin(t * (0.12 + k * 0.018) + k)));
    });
    [1.2, 5.2, 9.1, 13.1].forEach((at, k) => {
      const f = [659.25, 783.99, 587.33, 880][k];
      sine(out, () => f, (t) => 0.035 * env(0.01, 0.72)(t), Math.round(at * SR), Math.round(1.7 * SR));
      sine(out, () => f * 1.5, (t) => 0.012 * env(0.01, 0.55)(t), Math.round((at + 0.12) * SR), Math.round(1.5 * SR));
    });
    return seamless(normalise(out, 0.3), 0.75);
  },
  /** OTP / success chime for sign-in. */
  success: () => {
    const rng = createRng(`${SEED}:win`);
    const out = buffer(0.9);
    mix(out, renderVoices(sfxVoices('win', rng.fork('v')).map((v) => ({ ...v, wave: 'triangle' as const })), rng.fork('r'), SR), 0, 0.6);
    return fadeEdges(normalise(out, 0.4));
  },
};

/** Which sounds the phone app ships (no hover on touch screens). */
export const MOBILE_SET = ['whoosh', 'click', 'zoom', 'transition', 'chart', 'servo', 'success', 'music-home', 'music-studio', 'music-workspace'];

function main(): void {
  const outDir = process.argv[2] || path.resolve('tools/audio/.wav');
  fs.mkdirSync(outDir, { recursive: true });
  const manifest: Record<string, { seconds: number }> = {};
  for (const [name, recipe] of Object.entries(RECIPES)) {
    const samples = recipe();
    fs.writeFileSync(path.join(outDir, `${name}.wav`), encodeWav(samples, 16, SR));
    manifest[name] = { seconds: Math.round((samples.length / SR) * 100) / 100 };
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ generator: 'tools/audio/render-ui-sounds.ts', seed: SEED, sampleRate: SR, mobile: MOBILE_SET, sounds: manifest }, null, 2));
  process.stdout.write(`rendered ${Object.keys(manifest).length} sounds into ${outDir}\n`);
}

main();
