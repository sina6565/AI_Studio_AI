/**
 * racing2d — top-down lap racing (portrait). The track centre line is a
 * seeded smooth closed curve (radial harmonics on a tall ellipse, so it never
 * crosses itself); TypeScript checks every bend is wider than the car's
 * turning circle at top speed and that the race fits the self-test budget.
 * Rival speeds and laps come from SINA presets per difficulty.
 */
import type { GamePlan } from '../gamePlan';
import { hashString } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex, seededRandom, touchBox } from './sceneKit';
import type { GenreBuilder } from './types';

export interface RacingPreset { maxSpeed: number; accel: number; steerRate: number; rivals: number[]; width: number }
export interface RacingLayout { points: Array<[number, number]>; length: number; minRadius: number; laps: number; preset: RacingPreset; estimatedFrames: number }

export const RACING_PRESETS: Record<GamePlan['difficulty'], RacingPreset> = {
  easy: { maxSpeed: 520, accel: 420, steerRate: 2.6, rivals: [0.78, 0.82, 0.86], width: 250 },
  normal: { maxSpeed: 560, accel: 420, steerRate: 2.5, rivals: [0.84, 0.88, 0.92], width: 230 },
  hard: { maxSpeed: 600, accel: 440, steerRate: 2.5, rivals: [0.88, 0.92, 0.95], width: 210 },
};
const POINTS = 48;
const RX = 650;
const RY = 1050;

/** Radius of the circle through three points (Infinity on a straight). */
export function circumradius(a: [number, number], b: [number, number], c: [number, number]): number {
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return cross < 1e-9 ? Infinity : (ab * bc * ca) / (2 * cross);
}

/** Tightest bend of a closed polyline (radius in px). */
export function minTurnRadius(points: Array<[number, number]>): number {
  let min = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    min = Math.min(min, circumradius(points[(i - 1 + points.length) % points.length], points[i], points[(i + 1) % points.length]));
  }
  return min;
}

function trackPoints(a: number, b: number, p1: number, p2: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < POINTS; i += 1) {
    const t = (i / POINTS) * Math.PI * 2;
    const r = 1 + a * Math.sin(2 * t + p1) + b * Math.sin(3 * t + p2);
    out.push([Math.round(RX * r * Math.cos(t)), Math.round(RY * r * Math.sin(t))]);
  }
  return out;
}

/** Car turning circle at top speed (px): v / steer rate. */
export function turningRadius(p: RacingPreset): number {
  return p.maxSpeed / p.steerRate;
}

export function racingLayout(plan: GamePlan, seed: string): RacingLayout {
  const preset = RACING_PRESETS[plan.difficulty];
  const rand = seededRandom(hashString(`racing:${seed}`));
  const need = turningRadius(preset) * 1.25;
  let points = trackPoints(0, 0, 0, 0);
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const candidate = trackPoints(0.06 + rand() * 0.12, 0.03 + rand() * 0.08, rand() * Math.PI * 2, rand() * Math.PI * 2);
    if (minTurnRadius(candidate) >= need) { points = candidate; break; }
  }
  const length = points.reduce((sum, p, i) => sum + Math.hypot(points[(i + 1) % points.length][0] - p[0], points[(i + 1) % points.length][1] - p[1]), 0);
  let laps = Math.max(2, Math.min(4, Math.round(plan.levelLength / 4)));
  const framesFor = (n: number): number => Math.ceil(((length * n) / (preset.maxSpeed * 0.93)) * 60 + 150);
  while (laps > 1 && framesFor(laps) > 3300) laps -= 1;
  const layout = { points, length: Math.round(length), minRadius: Math.round(minTurnRadius(points)), laps, preset, estimatedFrames: framesFor(laps) };
  validateRacing(layout);
  return layout;
}

export function validateRacing(l: { points: Array<[number, number]>; preset: RacingPreset; estimatedFrames: number }): void {
  if (l.points.length < 12) throw new Error('track needs at least 12 points');
  const tight = minTurnRadius(l.points);
  if (tight < turningRadius(l.preset) * 1.2) throw new Error(`track bend of ${Math.round(tight)}px is tighter than the car can turn at top speed (${Math.round(turningRadius(l.preset))}px)`);
  if (l.preset.rivals.some((f) => f >= 0.97)) throw new Error('a rival must be slower than the player car');
  if (l.estimatedFrames > 3450) throw new Error('race is longer than the self-test budget');
}

export const racingBuilder: GenreBuilder<RacingLayout> = {
  prepare: (plan, seed, warn) => {
    const l = racingLayout(plan, seed);
    const asked = Math.max(2, Math.min(4, Math.round(plan.levelLength / 4)));
    if (l.laps < asked) warn(`Laps reduced to ${l.laps} to fit the self-test time budget.`);
    return l;
  },
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const c = plan.colors;
    await api.node('.', 'Camera2D', 'Camera', { enabled: true, position: [l.points[0][0], l.points[0][1]] });
    await api.node('.', 'Node2D', 'Race');
    await api.hud([
      { name: 'TouchLeft', action: 'ui_left', icon: 'left', box: touchBox('left', 30, 40, 150) },
      { name: 'TouchBrake', action: 'ui_down', icon: 'down', box: touchBox('right', 200, 40, 110) },
      { name: 'TouchRight', action: 'ui_right', icon: 'right', box: touchBox('right', 30, 40, 150) },
    ], { top: 100, width: 330 });
    await api.attach('Race', 'racing_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      camera_path: { nodePath: '../Camera' },
      track: l.points.map((p) => `${p[0]}:${p[1]}`).join(','), track_width: l.preset.width, laps: l.laps,
      rival_speeds: l.preset.rivals.join(','), max_speed: l.preset.maxSpeed, accel: l.preset.accel, steer_rate: l.preset.steerRate,
      grass_color: { color: mixHex(c.floor, '#1f6b2a', 0.35) }, road_color: { color: mixHex(c.wall, '#2a2a30', 0.7) }, kerb_color: { color: c.obstacle },
      player_color: { color: c.player }, rival_color: { color: c.item },
      lap_word: words.lap, position_word: words.position, go_text: words.go, start_hint: words.tapToStart,
      win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'باختی!' : 'Game over'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): taps the start line, steers at random and restarts through the real end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'racing2d', still_epsilon: 6 });
  },
  summary: (l) => ({ laps: l.laps, trackLength: l.length, minRadius: l.minRadius, rivals: l.preset.rivals.length, estimatedFrames: l.estimatedFrames }),
  selfTest: (l) => ({ frames: Math.min(3600, l.estimatedFrames + 300), timeoutMs: 60000 }),
};
