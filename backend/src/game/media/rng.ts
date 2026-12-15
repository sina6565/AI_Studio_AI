/**
 * Seeded random numbers for SINA procedural media.
 *
 * The seed string is hashed with SHA-256 and the first 128 bits start a small
 * 32-bit counter-based generator (SINA's own; the mixing constants are the
 * usual odd multipliers for integer hashing). Same seed → same stream on every
 * platform, so a stored game can regenerate byte-identical media.
 */
import crypto from 'crypto';

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number;
  /** One element of a non-empty list. */
  pick<T>(items: readonly T[]): T;
  /** True with probability p. */
  chance(p: number): boolean;
  /** An independent child stream (e.g. one per sound), stable for a given label. */
  fork(label: string): Rng;
}

export function seedWords(seed: string): [number, number, number, number] {
  const digest = crypto.createHash('sha256').update(seed, 'utf8').digest();
  return [digest.readUInt32LE(0), digest.readUInt32LE(4), digest.readUInt32LE(8), digest.readUInt32LE(12)];
}

export function createRng(seed: string): Rng {
  let [a, b, c, counter] = seedWords(seed);
  const nextU32 = (): number => {
    counter = (counter + 0x9e3779b9) >>> 0;
    let x = (a ^ counter) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
    // Rotate the state words so consecutive outputs depend on the whole seed.
    a = (b + x) >>> 0;
    b = (c ^ (x << 7 | x >>> 25)) >>> 0;
    c = (a + Math.imul(c, 5)) >>> 0;
    return x;
  };
  const rng: Rng = {
    next: () => nextU32() / 4294967296,
    range: (min, max) => min + (max - min) * rng.next(),
    int: (min, max) => min + Math.floor(rng.next() * (max - min + 1)),
    pick: (items) => items[Math.floor(rng.next() * items.length)],
    chance: (p) => rng.next() < p,
    fork: (label) => createRng(`${seed}/${label}`),
  };
  return rng;
}
