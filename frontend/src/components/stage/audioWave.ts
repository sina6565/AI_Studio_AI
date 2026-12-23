/**
 * Deterministic, made-up stem envelopes for the AUDIO world's silent timeline
 * (original SINA code; no audio is analysed or played).
 * `u` is the position along the loop, 0..1; levels are 0..1.
 */
export const LANES = ['drums', 'bass', 'synth', 'vocals'] as const;
export type LaneKey = (typeof LANES)[number];
export const LOOP_SECONDS = 16;

const BEATS = 64; // 16 bars of 4/4

const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Song shape: intro, build, drop, breakdown, drop. */
export function section(u: number): number {
  if (u < 0.125) return 0.35;
  if (u < 0.25) return 0.35 + (u - 0.125) * 4.4;
  if (u < 0.5) return 1;
  if (u < 0.625) return 0.45;
  return 1;
}

export function laneLevel(lane: LaneKey, u: number): number {
  const x = Math.max(0, Math.min(0.9999, u));
  const beat = x * BEATS;
  const inBeat = beat % 1;
  const s = section(x);
  const grain = noise(Math.floor(x * 900) + lane.length * 17);
  let v = 0;
  switch (lane) {
    case 'drums': {
      if (x < 0.125 || (x >= 0.5 && x < 0.625)) { v = inBeat < 0.08 ? 0.35 : 0.04; break; }
      const kick = Math.pow(1 - inBeat, 6);
      const hat = (beat * 2) % 1 < 0.1 ? 0.35 : 0;
      v = Math.max(kick, hat) * s;
      break;
    }
    case 'bass':
      v = x < 0.125 ? 0 : (0.55 + 0.25 * Math.sin(beat * Math.PI)) * s * (0.85 + 0.15 * grain);
      break;
    case 'synth':
      v = (0.4 + 0.35 * Math.sin(x * Math.PI * 6) ** 2) * Math.max(0.5, s) * (0.8 + 0.2 * grain);
      break;
    case 'vocals': {
      const phrase = Math.floor(beat / 8);
      const on = (beat % 8) < 6 && phrase % 2 === 1 && x >= 0.125;
      v = on ? (0.35 + 0.55 * Math.abs(Math.sin(beat * 2.3)) * (0.7 + 0.3 * grain)) : 0;
      break;
    }
    default:
      v = 0;
  }
  return Math.max(0, Math.min(1, v));
}
