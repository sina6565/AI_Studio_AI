/**
 * flyer2d — tap-to-flap endless flyer (portrait). Gate gaps are generated
 * here from a seed as a bounded random walk (every climb / drop between two
 * gaps is within reach of the preset physics) and passed to the vetted
 * template; the self-test autopilot then flies the real physics through all
 * of them without a hit.
 */
import type { GamePlan } from '../gamePlan';
import { hashString } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex, seededRandom } from './sceneKit';
import type { GenreBuilder } from './types';

export interface FlyerPhysics { gap: number; spacing: number; speed: number; maxDelta: number; gravity: number; flap: number; radius: number }
export interface FlyerLayout { physics: FlyerPhysics; gaps: Array<{ y: number; h: number }>; requested: number; estimatedFrames: number }

export const FLYER_PRESETS: Record<GamePlan['difficulty'], FlyerPhysics> = {
  easy: { gap: 340, spacing: 400, speed: 210, maxDelta: 150, gravity: 1600, flap: -540, radius: 24 },
  normal: { gap: 300, spacing: 380, speed: 230, maxDelta: 180, gravity: 1700, flap: -560, radius: 24 },
  hard: { gap: 265, spacing: 360, speed: 250, maxDelta: 185, gravity: 1800, flap: -580, radius: 24 },
};
/** Playfield bounds of the template (fixed 720 x 1280 world). */
const MIN_Y = 270;
const MAX_Y = 960;
const LEAD_IN = 720 + 160 - 220; // first gate x minus flyer x
const FRAME_BUDGET = 3200;
const GATE_WIDTH = 110;

/**
 * Highest climb (px) possible between two gates: flapping at every apex
 * rises flap^2 / (2 g) per flap, one flap every |flap| / g seconds, during
 * the time the flyer spends between the gates.
 */
export function maxClimb(p: FlyerPhysics): number {
  const between = (p.spacing - GATE_WIDTH - 2 * p.radius) / p.speed;
  const risePerFlap = (p.flap * p.flap) / (2 * p.gravity);
  return (risePerFlap / (Math.abs(p.flap) / p.gravity)) * between;
}

export function flyerLayout(plan: GamePlan, seed: string): FlyerLayout {
  const physics = FLYER_PRESETS[plan.difficulty];
  const requested = Math.max(10, Math.min(36, plan.levelLength * 2));
  const fit = Math.floor(((FRAME_BUDGET / 60) * physics.speed - LEAD_IN - 200) / physics.spacing);
  const count = Math.max(6, Math.min(requested, fit));
  const rand = seededRandom(hashString(`flyer:${seed}`));
  const gaps: Array<{ y: number; h: number }> = [];
  let y = 620;
  for (let i = 0; i < count; i += 1) {
    if (i > 0) {
      const step = (rand() * 2 - 1) * physics.maxDelta;
      y = Math.round(Math.max(MIN_Y, Math.min(MAX_Y, y + step)));
    }
    const h = Math.round(physics.gap + (rand() - 0.5) * 30);
    gaps.push({ y, h });
  }
  validateFlyer({ physics, gaps });
  const estimatedFrames = Math.ceil(((LEAD_IN + count * physics.spacing) / physics.speed) * 60);
  return { physics, gaps, requested, estimatedFrames };
}

/** Every gap fits the flyer with margin, stays in the playfield, and neighbouring gaps are within reach. */
export function validateFlyer(l: { physics: FlyerPhysics; gaps: Array<{ y: number; h: number }> }): void {
  const { physics, gaps } = l;
  if (gaps.length < 2) throw new Error('flyer level needs at least two gates');
  if (physics.maxDelta > 0.8 * maxClimb(physics)) throw new Error(`flyer preset climbs ${physics.maxDelta}px between gates but can only make ${Math.round(maxClimb(physics))}px`);
  const rise = (physics.flap * physics.flap) / (2 * physics.gravity);
  if (physics.gap / 2 - physics.radius < rise * 0.6 + 40) throw new Error(`flyer gap ${physics.gap}px leaves no room for one flap (${Math.round(rise)}px)`);
  gaps.forEach((g, i) => {
    if (g.h < physics.radius * 2 + 120) throw new Error(`gate ${i + 1}: gap ${g.h}px is too small for the flyer`);
    if (g.y < MIN_Y || g.y > MAX_Y) throw new Error(`gate ${i + 1}: gap centre ${g.y} is outside the playfield`);
    if (i > 0 && Math.abs(g.y - gaps[i - 1].y) > physics.maxDelta + 1) throw new Error(`gate ${i + 1}: ${Math.abs(g.y - gaps[i - 1].y)}px jump from the previous gap is out of reach`);
  });
}

export const flyerBuilder: GenreBuilder<FlyerLayout> = {
  prepare: (plan, seed, warn) => {
    const l = flyerLayout(plan, seed);
    if (l.gaps.length < l.requested) warn(`Gates reduced to ${l.gaps.length} to fit the self-test time budget.`);
    return l;
  },
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const ph = l.physics;
    await api.backdrop();
    await api.node('.', 'Node2D', 'World');
    await api.hud([], { top: 100, width: 330 });
    await api.attach('World', 'flyer_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      gates: l.gaps.map((g) => `${g.y}:${g.h}`).join(','),
      gate_spacing: ph.spacing, gate_width: GATE_WIDTH, speed: ph.speed, gravity: ph.gravity, flap_velocity: ph.flap, flyer_radius: ph.radius,
      lives: Math.max(1, Math.min(5, plan.lives)),
      flyer_color: { color: plan.colors.player }, gate_color: { color: plan.colors.obstacle === plan.colors.sky ? mixHex(plan.colors.obstacle, '#ffffff', 0.4) : plan.colors.obstacle },
      ground_color: { color: plan.colors.floor }, star_color: { color: plan.colors.item },
      score_word: words.score, lives_word: words.lives, start_hint: words.tapToStart,
      win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'باختی!' : 'Game over'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): taps the screen at random rhythms and restarts through the real end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'flyer2d', still_epsilon: 6 });
  },
  summary: (l) => ({ gates: l.gaps.length, estimatedFrames: l.estimatedFrames }),
  selfTest: (l) => ({ frames: Math.min(3600, l.estimatedFrames + 240), timeoutMs: 60000 }),
};
