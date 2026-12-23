/**
 * AUDIO world showcase: tracks and sound effects rendered by SINA's own
 * procedural audio engine (backend/src/game/media — original code, no models,
 * no samples, no third-party audio) with tools/audio-showcase/render.ts at
 * 44.1 kHz, encoded to 80 kbps mono MP3. Peaks drive the waveform and cover art.
 */

export type ShowcaseMood = 'epic' | 'calm' | 'happy' | 'tense' | 'spooky';

export interface ShowcaseTrack { id: string; mood: ShowcaseMood; bpm: number; seconds: number; src: string; peaks: number[] }

export const SHOWCASE_TRACKS: ShowcaseTrack[] = [
  { id: 'epic-dawn', mood: 'epic', bpm: 117, seconds: 32.8, src: '/showcase/audio/epic-dawn.mp3', peaks: [0.89, 0.79, 0.8, 0.65, 0.95, 0.76, 0.75, 0.91, 0.68, 0.97, 0.74, 0.81, 0.65, 0.9, 0.83, 0.65, 0.89, 0.61, 0.88, 0.79, 0.85, 0.79, 0.87, 0.76, 0.79, 1, 0.7, 0.87, 0.86, 0.83, 0.67, 0.9, 0.81, 0.76, 0.88, 0.85, 0.89, 0.79, 0.8, 0.65, 0.95, 0.76, 0.75, 0.91, 0.68, 0.97, 0.74, 0.81, 0.65, 0.9, 0.83, 0.65, 0.89, 0.61, 0.88, 0.79, 0.85, 0.79, 0.87, 0.76, 0.79, 1, 0.7, 0.87, 0.86, 0.83, 0.67, 0.9, 0.81, 0.62, 0.44, 0.21] },
  { id: 'calm-orbit', mood: 'calm', bpm: 80, seconds: 48, src: '/showcase/audio/calm-orbit.mp3', peaks: [0.91, 0.71, 0.9, 0.8, 0.83, 0.74, 0.87, 0.7, 0.69, 0.88, 0.77, 0.8, 0.72, 0.93, 0.76, 0.74, 0.74, 0.82, 0.91, 0.72, 0.63, 0.74, 0.65, 0.79, 0.88, 0.71, 0.81, 0.84, 0.71, 0.91, 0.8, 1, 0.76, 0.74, 0.74, 0.82, 0.91, 0.71, 0.9, 0.8, 0.83, 0.74, 0.87, 0.7, 0.69, 0.88, 0.77, 0.8, 0.72, 0.93, 0.76, 0.74, 0.74, 0.82, 0.91, 0.72, 0.63, 0.74, 0.65, 0.79, 0.88, 0.71, 0.81, 0.84, 0.71, 0.91, 0.8, 1, 0.76, 0.71, 0.65, 0.29] },
  { id: 'happy-arcade', mood: 'happy', bpm: 133, seconds: 28.9, src: '/showcase/audio/happy-arcade.mp3', peaks: [0.8, 0.8, 0.72, 0.75, 0.98, 0.84, 0.84, 0.74, 0.65, 1, 0.8, 0.93, 0.74, 0.94, 0.57, 0.83, 0.74, 0.65, 0.79, 0.86, 0.7, 0.74, 0.93, 0.54, 0.84, 0.77, 0.61, 0.99, 0.85, 0.94, 0.83, 0.96, 0.83, 0.83, 0.69, 0.66, 0.8, 0.8, 0.72, 0.75, 0.98, 0.84, 0.84, 0.74, 0.65, 1, 0.8, 0.93, 0.74, 0.94, 0.57, 0.83, 0.74, 0.65, 0.79, 0.86, 0.7, 0.74, 0.93, 0.54, 0.84, 0.77, 0.61, 0.99, 0.85, 0.94, 0.83, 0.96, 0.74, 0.49, 0.31, 0.15] },
  { id: 'tense-chase', mood: 'tense', bpm: 157, seconds: 24.5, src: '/showcase/audio/tense-chase.mp3', peaks: [0.8, 0.79, 0.73, 0.71, 0.89, 0.89, 0.66, 0.82, 0.67, 0.87, 0.95, 0.88, 0.81, 0.76, 0.9, 0.73, 0.85, 0.64, 0.68, 0.76, 0.54, 0.74, 0.74, 1, 0.93, 0.85, 0.67, 0.87, 0.77, 0.88, 0.81, 0.92, 0.88, 0.79, 0.83, 0.65, 0.8, 0.79, 0.73, 0.71, 0.89, 0.89, 0.66, 0.82, 0.67, 0.87, 0.95, 0.88, 0.81, 0.76, 0.9, 0.73, 0.85, 0.64, 0.68, 0.76, 0.59, 0.74, 0.74, 1, 0.93, 0.85, 0.67, 0.87, 0.77, 0.88, 0.81, 0.92, 0.67, 0.4, 0.27, 0.14] },
  { id: 'spooky-nebula', mood: 'spooky', bpm: 91, seconds: 42.2, src: '/showcase/audio/spooky-nebula.mp3', peaks: [0.9, 0.91, 0.82, 0.79, 0.9, 0.79, 0.87, 0.74, 0.79, 0.99, 0.91, 0.82, 0.79, 0.89, 0.77, 0.85, 0.73, 0.82, 0.8, 0.89, 0.82, 0.81, 1, 0.79, 0.85, 0.72, 0.62, 0.84, 0.81, 0.77, 0.71, 0.84, 0.77, 0.85, 0.73, 0.84, 0.9, 0.91, 0.82, 0.79, 0.9, 0.79, 0.87, 0.74, 0.79, 0.99, 0.91, 0.82, 0.79, 0.89, 0.77, 0.85, 0.73, 0.82, 0.8, 0.89, 0.82, 0.81, 1, 0.79, 0.85, 0.72, 0.62, 0.84, 0.81, 0.77, 0.71, 0.84, 0.77, 0.75, 0.57, 0.26] },
];

export const SHOWCASE_SFX = ['explosion', 'shoot', 'pickup', 'win'] as const;
export type ShowcaseSfx = (typeof SHOWCASE_SFX)[number];
export const sfxSrc = (k: ShowcaseSfx) => `/showcase/audio/sfx-${k}.mp3`;

/** Cover palette per mood: [glow, accent, deep]. */
export const MOOD_PALETTE: Record<ShowcaseMood, [string, string, string]> = {
  epic: ['#ffb347', '#ffe2a3', '#2a1203'],
  calm: ['#38a8ff', '#a8f4ff', '#051a33'],
  happy: ['#ff5fc1', '#ffd36b', '#2a0822'],
  tense: ['#ff5a3c', '#b45cff', '#25060a'],
  spooky: ['#b45cff', '#7fd8ff', '#12062a'],
};

/** m:ss in Latin or Persian digits. */
export function formatTime(s: number, fa = false): string {
  const v = Math.max(0, Math.floor(s));
  const out = `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
  return fa ? out.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : out;
}
