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

/*
 * Fighting duel: choreography + real hit detection.
 *
 * Owner bug 2026-12-25: hits used to land on a timer even when the fist or
 * foot visibly stopped short of the opponent. Now every strike is resolved
 * from the same geometry the fighters are drawn with: the striking limb's tip
 * is a hitbox that only exists during the move's active frames, and it must
 * be inside the defender's hurtbox at the real distance between the two
 * fighters. A strike that falls short whiffs: no spark, no hurt pose, no
 * damage. All lengths are in fighter units (the drawing's local space, feet at
 * y = 0, attacker facing +x), so the result does not depend on canvas size.
 */
export type DuelMove = 'jab' | 'kick' | 'uppercut';
export const DUEL_CYCLE = 1.2;
const DUEL_MOVES = ['jab', 'kick', 'jab', 'uppercut'] as const;
/** Active frames of a strike, as a fraction of its exchange (limb near full extension). */
export const STRIKE_ACTIVE: readonly [number, number] = [0.38, 0.56];
/** Defender hurtbox in its own frame: x is toward the attacker (front) / away (back). */
export const HURTBOX = { front: 16, back: 12, top: -110, bottom: -36 } as const;
/** Gap between the two fighters' feet when nobody is attacking. */
export const DUEL_NEUTRAL_GAP = 112;
/** Gap at the moment of impact for a committed strike (inside reach) … */
export const DUEL_COMMIT_GAP = 70;
/** … and for a read-and-dodge exchange, where the defender steps back out of reach. */
export const DUEL_DODGE_GAP = 98;

export function strikeActive(phase: number): boolean {
  return phase >= STRIKE_ACTIVE[0] && phase <= STRIKE_ACTIVE[1];
}

/** Limb extension 0..1 over an exchange (same curve the renderer draws). */
export function strikeExtension(phase: number): number {
  return Math.max(0, Math.sin(Math.min(1, Math.max(0, phase)) * Math.PI));
}

/**
 * Tip of the striking limb, attacker's local frame (matches drawFighter in
 * GameReel.tsx: fist ends at 28 + 34e, -84 - 8e; foot at 40 + 22e, -44 - 14e).
 */
export function limbTip(move: DuelMove, extension: number): { x: number; y: number } {
  const e = Math.min(1, Math.max(0, extension));
  if (move === 'kick') return { x: 40 + e * 22, y: -44 - e * 14 };
  return { x: 28 + e * 34, y: -84 - e * 8 };
}

/** Longest reach of a move (fully extended limb tip), in fighter units. */
export function moveReach(move: DuelMove): number {
  return limbTip(move, 1).x;
}

/**
 * True when the strike connects: it is in its active frames AND the limb tip
 * lies inside the defender's hurtbox, `gap` units in front of the attacker.
 */
export function strikeConnects(move: DuelMove, phase: number, gap: number): boolean {
  if (!strikeActive(phase)) return false;
  const tip = limbTip(move, strikeExtension(phase));
  const nearEdge = gap - HURTBOX.front;
  const farEdge = gap + HURTBOX.back;
  return tip.x >= nearEdge && tip.x <= farEdge && tip.y >= HURTBOX.top && tip.y <= HURTBOX.bottom;
}

/** Every fifth exchange the defender reads the strike and steps out of range. */
export function duelDodges(exchange: number): boolean {
  return exchange % 5 === 4;
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Distance between the fighters' feet during an exchange (lunge in, hold, recover). */
export function duelGap(exchange: number, phase: number): number {
  const impact = duelDodges(exchange) ? DUEL_DODGE_GAP : DUEL_COMMIT_GAP;
  const close = smooth(phase / STRIKE_ACTIVE[0]);
  const recover = smooth((phase - 0.62) / 0.38);
  return DUEL_NEUTRAL_GAP + (impact - DUEL_NEUTRAL_GAP) * close * (1 - recover);
}

/** Does exchange k land at all? (sampled over its active frames with the real gap). */
export function exchangeLands(exchange: number): boolean {
  const move = DUEL_MOVES[((exchange % DUEL_MOVES.length) + DUEL_MOVES.length) % DUEL_MOVES.length];
  for (let i = 0; i <= 12; i += 1) {
    const phase = STRIKE_ACTIVE[0] + ((STRIKE_ACTIVE[1] - STRIKE_ACTIVE[0]) * i) / 12;
    if (strikeConnects(move, phase, duelGap(exchange, phase))) return true;
  }
  return false;
}

export interface DuelFrame {
  exchange: number;
  attacker: 0 | 1;
  phase: number;
  move: DuelMove;
  /** Gap between the fighters' feet, fighter units. */
  gap: number;
  extension: number;
  active: boolean;
  /** Limb tip in the attacker's frame (fighter units). */
  tip: { x: number; y: number };
  /** The strike is touching the defender's hurtbox this frame. */
  hit: boolean;
}

export function duelFrame(local: number): DuelFrame {
  const t = Math.max(0, local);
  const exchange = Math.floor(t / DUEL_CYCLE);
  const phase = (t % DUEL_CYCLE) / DUEL_CYCLE;
  const move = DUEL_MOVES[exchange % DUEL_MOVES.length];
  const gap = duelGap(exchange, phase);
  const extension = strikeExtension(phase);
  return {
    exchange,
    attacker: (exchange % 2) as 0 | 1,
    phase,
    move,
    gap,
    extension,
    active: strikeActive(phase),
    tip: limbTip(move, extension),
    hit: strikeConnects(move, phase, gap),
  };
}

/** Back-compat view of duelFrame (older callers/tests). `hit` is the real contact test. */
export function duelBeat(local: number): { attacker: 0 | 1; phase: number; hit: boolean; move: DuelMove } {
  const f = duelFrame(local);
  return { attacker: f.attacker, phase: f.phase, hit: f.hit, move: f.move };
}

/** Health left for each fighter: drains only for strikes that actually landed. */
export function duelHealth(local: number): [number, number] {
  const t = Math.max(0, local);
  const current = Math.floor(t / DUEL_CYCLE);
  const phase = (t % DUEL_CYCLE) / DUEL_CYCLE;
  let p1Taken = 0;
  let p2Taken = 0;
  for (let k = 0; k <= current; k += 1) {
    if (k === current && phase < STRIKE_ACTIVE[0]) break;
    if (!exchangeLands(k)) continue;
    if (k % 2 === 0) p2Taken += 1;
    else p1Taken += 1;
  }
  return [Math.max(0.12, 1 - p1Taken * 0.11), Math.max(0.08, 1 - p2Taken * 0.13)];
}

/** Rally road curvature at distance z (smooth, repeating stage). */
export function roadCurve(z: number): number {
  return Math.sin(z * 0.0021) * 0.9 + Math.sin(z * 0.0057 + 1.3) * 0.45;
}

/*
 * Arcade shooter hit test, in pixels, against the shapes actually drawn: the
 * enemy is a downward triangle 24 px wide at y-6 narrowing to a point at
 * y+10; a shot is a 3 x 10 px bolt. The old test used a fixed fraction of the
 * canvas (±4 % of width), so on a wide screen bolts popped enemies they
 * visibly missed. The shot is swept from its previous position, so a fast
 * bolt cannot tunnel through an enemy between two frames either.
 */
export const ARCADE_ENEMY = { halfWidth: 12, top: -6, bottom: 10 } as const;
export const ARCADE_SHOT = { halfWidth: 1.5, length: 10 } as const;

export function arcadeShotHits(shotX: number, shotTop: number, prevShotTop: number, enemyX: number, enemyY: number): boolean {
  const eTop = enemyY + ARCADE_ENEMY.top;
  const eBottom = enemyY + ARCADE_ENEMY.bottom;
  const sTop = Math.min(shotTop, prevShotTop);
  const sBottom = Math.max(shotTop, prevShotTop) + ARCADE_SHOT.length;
  if (sBottom < eTop || sTop > eBottom) return false;
  // widest slice of the triangle the bolt overlaps (the triangle is widest at its top)
  const y = Math.max(eTop, sTop);
  const half = (ARCADE_ENEMY.halfWidth * (eBottom - y)) / (eBottom - eTop);
  return Math.abs(shotX - enemyX) <= half + ARCADE_SHOT.halfWidth;
}
