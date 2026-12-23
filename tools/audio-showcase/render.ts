/**
 * Renders the AUDIO world showcase tracks with SINA's own procedural audio
 * engine (backend/src/game/media: original code, no models, no samples) — the
 * same engine behind the free `audio_generation` route — at 44.1 kHz float
 * (the game build ships an 8-bit 22 kHz copy). Writes 16-bit WAVs + waveform
 * peaks; tools/audio-showcase/build.sh encodes them for the web.
 *
 *   npx esbuild tools/audio-showcase/render.ts --bundle --platform=node --outfile=/tmp/render.cjs && node /tmp/render.cjs <outDir>
 */
import fs from 'fs';
import path from 'path';
import { composeLoop, renderLoop, type MusicMood } from '../../backend/src/game/media/music';
import { generateSfx, type SfxKind } from '../../backend/src/game/media/sfx';

const RATE = 44100;
/** Track list: id, mood, seed (deterministic), loops to tile. */
export const TRACKS: Array<{ id: string; mood: MusicMood; seed: string; loops: number }> = [
  { id: 'epic-dawn', mood: 'epic', seed: 'sina-showcase-epic-dawn', loops: 2 },
  { id: 'calm-orbit', mood: 'calm', seed: 'sina-showcase-calm-orbit', loops: 2 },
  { id: 'happy-arcade', mood: 'happy', seed: 'sina-showcase-happy-arcade', loops: 2 },
  { id: 'tense-chase', mood: 'tense', seed: 'sina-showcase-tense-chase', loops: 2 },
  { id: 'spooky-nebula', mood: 'spooky', seed: 'sina-showcase-spooky-nebula', loops: 2 },
];
export const SFX: SfxKind[] = ['explosion', 'shoot', 'pickup', 'win'];

function wav16(samples: Float32Array, rate: number): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i += 1) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

/** 72 normalised peak values (0…1) for the waveform drawing. */
function peaks(samples: Float32Array, n = 72): number[] {
  const out: number[] = [];
  const step = Math.floor(samples.length / n);
  let max = 0;
  for (let i = 0; i < n; i += 1) {
    let p = 0;
    for (let j = i * step; j < (i + 1) * step; j += 1) p = Math.max(p, Math.abs(samples[j]));
    out.push(p);
    max = Math.max(max, p);
  }
  return out.map((p) => Math.round((p / (max || 1)) * 100) / 100);
}

const outDir = process.argv[2] || 'out';
fs.mkdirSync(outDir, { recursive: true });
const meta: Record<string, unknown> = {};
for (const t of TRACKS) {
  const { notes, stepSeconds, info } = composeLoop(t.mood, t.seed);
  const loop = renderLoop(notes, stepSeconds, t.seed, RATE);
  const all = new Float32Array(loop.length * t.loops);
  for (let k = 0; k < t.loops; k += 1) all.set(loop, k * loop.length);
  // Gentle 1.5 s fade-out at the very end (the loop itself is seamless).
  const fade = Math.floor(RATE * 1.5);
  for (let i = 0; i < fade; i += 1) all[all.length - 1 - i] *= i / fade;
  fs.writeFileSync(path.join(outDir, `${t.id}.wav`), wav16(all, RATE));
  meta[t.id] = { mood: t.mood, bpm: info.bpm, seconds: Math.round((all.length / RATE) * 10) / 10, peaks: peaks(all) };
}
for (const k of SFX) {
  const wav = generateSfx(k, 'sina-showcase');
  fs.writeFileSync(path.join(outDir, `sfx-${k}.wav`), wav);
}
fs.writeFileSync(path.join(outDir, 'tracks.json'), JSON.stringify(meta));
console.log(JSON.stringify(Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, { ...(v as object), peaks: undefined }]))));
