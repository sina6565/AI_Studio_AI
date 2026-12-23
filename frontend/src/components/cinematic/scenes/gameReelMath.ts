/**
 * Pure timing for the GAME world's live gameplay reel (unit-tested).
 * Three original in-engine scenes rotate like a broadcast: a fighting duel,
 * a rally stage and an arcade space shooter. No footage, characters or logos
 * of existing games — everything is drawn by code.
 */
export const REEL_GENRES = ['fight', 'rally', 'arcade'] as const;
export type ReelGenre = (typeof REEL_GENRES)[number];
/** Seconds each scene stays on air. */
export const REEL_SHOT = 7;

export function reelGenreAt(t: number, pinned?: ReelGenre | null): { genre: ReelGenre; local: number; index: number } {
  if (pinned) {
    const index = REEL_GENRES.indexOf(pinned);
    return { genre: pinned, local: t % 60, index };
  }
  const n = Math.floor(Math.max(0, t) / REEL_SHOT);
  const index = n % REEL_GENRES.length;
  return { genre: REEL_GENRES[index], local: Math.max(0, t) - n * REEL_SHOT, index };
}

/** Fighting duel choreography: a 2.4 s exchange loop → which fighter attacks and the hit moment. */
export function duelBeat(local: number): { attacker: 0 | 1; phase: number; hit: boolean; move: 'jab' | 'kick' | 'uppercut' } {
  const cycle = 1.2;
  const k = Math.floor(local / cycle);
  const phase = (local % cycle) / cycle;
  const moves = ['jab', 'kick', 'jab', 'uppercut'] as const;
  return { attacker: (k % 2) as 0 | 1, phase, hit: phase > 0.42 && phase < 0.52, move: moves[k % moves.length] };
}

/** Health left for each fighter (drains with each landed hit, refills every round). */
export function duelHealth(local: number): [number, number] {
  const cycle = 1.2;
  const hits = Math.floor(local / cycle);
  const p1Hits = Math.floor(hits / 2);
  const p2Hits = Math.ceil(hits / 2);
  return [Math.max(0.12, 1 - p1Hits * 0.11), Math.max(0.08, 1 - p2Hits * 0.13)];
}

/** Rally road curvature at distance z (smooth, repeating stage). */
export function roadCurve(z: number): number {
  return Math.sin(z * 0.0021) * 0.9 + Math.sin(z * 0.0057 + 1.3) * 0.45;
}
