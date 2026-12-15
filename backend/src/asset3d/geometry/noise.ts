/**
 * SINA AI STUDIO - deterministic seeded randomness and value noise.
 * Original SINA code; no Math.random, so the same prompt always gives the same asset.
 */
import { Vec3 } from './mesh';

/** FNV-1a 32-bit hash of a UTF-8 string. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  const bytes = Buffer.from(text, 'utf8');
  for (const byte of bytes) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Small fast PRNG (mulberry32 style mixing) returning floats in [0, 1). */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lattice(seed: number, x: number, y: number, z: number): number {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Trilinear value noise in [-1, 1]. */
export function valueNoise(seed: number, p: Vec3): number {
  const xi = Math.floor(p[0]), yi = Math.floor(p[1]), zi = Math.floor(p[2]);
  const xf = smooth(p[0] - xi), yf = smooth(p[1] - yi), zf = smooth(p[2] - zi);
  let acc = 0;
  for (let dz = 0; dz <= 1; dz++) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const w = (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
        acc += w * lattice(seed, xi + dx, yi + dy, zi + dz);
      }
    }
  }
  return acc * 2 - 1;
}

/** Fractal sum of value noise, roughly in [-1, 1]. */
export function fbm(seed: number, p: Vec3, octaves = 3): number {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(seed + o * 1013, [p[0] * freq, p[1] * freq, p[2] * freq]);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
