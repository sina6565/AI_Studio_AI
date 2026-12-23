/**
 * E2: runner3d (3D lane runner) genre detection, plan, seeded track generator
 * and its validation, vetted templates, engine.test_run schema, and the
 * data-plan repair loop (with a fake engine so it runs without Godot).
 */
import fs from 'fs';
import path from 'path';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import { VETTED_SCRIPT_IDS, toolSchemas, ToolResult } from '../src/engine/types';
import { GENRE_SCRIPTS, GodotBuildError, GodotGameBuilder } from '../src/game/godot/GodotGameBuilder';
import { GAME_GENRES, GamePlan, detectGenre, gamePlanSchema, heuristicPlan } from '../src/game/godot/gamePlan';
import { BuildFailure, MAX_REPAIRS, failureSignature, isRepairable, repairPlan } from '../src/game/godot/repair';
import {
  RUNNER_FRAME_BUDGET, RUNNER_PHYSICS, RunnerTrack, framesToCover, generateRunnerTrack, minRowGap, validateRunnerTrack,
} from '../src/game/godot/runner3d';
import { controlsHint } from '../src/game/godot/uiText';

const RUNNER_DIR = path.resolve(__dirname, '../../tools/godot-engine-runner');

describe('runner3d genre detection', () => {
  it.each([
    ['A 3D lane runner in a neon city like subway surfers', 'runner3d'],
    ['temple run style game in the jungle', 'runner3d'],
    ['a pepsiman runner with coins', 'runner3d'],
    ['endless runner 3d in space', 'runner3d'],
    ['3D runner on ice, hard', 'runner3d'],
    ['یک بازی دونده سه بعدی در برف', 'runner3d'],
    ['بازی دویدن سه‌بعدی در شهر', 'runner3d'],
    ['یک رانر سه لاین در کویر', 'runner3d'],
    // unchanged Phase 1 behaviour
    ['endless runner in the desert, jump over cactus', 'runner2d'],
    ['یک بازی دونده در شهر', 'runner2d'],
    ['make a 3D platformer', 'arena3d'],
    ['یک بازی سه بعدی فضایی با ۱۵ ستاره', 'arena3d'],
  ])('%s → %s', (prompt, genre) => {
    expect(detectGenre(prompt)).toBe(genre);
    const plan = heuristicPlan(prompt);
    expect(plan.genre).toBe(genre);
    expect(gamePlanSchema.safeParse(plan).success).toBe(true);
  });

  it('writes Persian runner3d text and never sets a timer', () => {
    const fa = heuristicPlan('یک بازی دونده سه بعدی در برف');
    expect(fa.title).toBe('مسیر سرزمین یخ');
    expect(fa.loseText).toBe('برخورد کردی!');
    expect(fa.timeLimitSeconds).toBe(0);
    expect(heuristicPlan('3D lane runner, race against time').timeLimitSeconds).toBe(0);
    expect(GAME_GENRES).toContain('runner3d');
    expect(controlsHint('runner3d', 'fa')).toMatch(/موبایل/);
    expect(controlsHint('runner3d', 'en')).toMatch(/Slide/);
  });
});

describe('runner3d track generator', () => {
  const plans: GamePlan[] = [];
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    for (const levelLength of [6, 12, 20, 30]) plans.push({ ...heuristicPlan('3D lane runner'), difficulty, levelLength, collectibleCount: 30 });
  }

  it('leaves a free lane in every row, keeps rows apart and fits the self-test budget (300 seeds)', () => {
    let rows = 0;
    for (const plan of plans) {
      for (let seed = 0; seed < 25; seed += 1) {
        const track = generateRunnerTrack(plan, `seed-${seed}`);
        expect(validateRunnerTrack(track)).toEqual({ ok: true });
        for (const row of track.rows) {
          const blocked = new Set(row.obstacles.map((o) => o.lane));
          expect(blocked.size).toBeLessThan(track.physics.laneCount);
          rows += 1;
        }
        expect(track.estimatedFrames).toBeLessThanOrEqual(RUNNER_FRAME_BUDGET);
        expect(track.coins.length).toBeLessThanOrEqual(plan.collectibleCount);
      }
    }
    expect(rows).toBeGreaterThan(1000);
  });

  it('is deterministic per seed and differs between seeds', () => {
    const plan = plans[5];
    expect(generateRunnerTrack(plan, 'a')).toEqual(generateRunnerTrack(plan, 'a'));
    expect(generateRunnerTrack(plan, 'a').rows).not.toEqual(generateRunnerTrack(plan, 'b').rows);
  });

  it('rejects tracks that break the rules', () => {
    const good = generateRunnerTrack(plans[6], 'x');
    const clone = (): RunnerTrack => JSON.parse(JSON.stringify(good));
    const allBlocked = clone();
    allBlocked.rows[0].obstacles = [0, 1, 2].map((lane) => ({ lane, kind: 'block', z: allBlocked.rows[0].z }));
    expect(validateRunnerTrack(allBlocked)).toMatchObject({ ok: false, reason: expect.stringContaining('no free lane') });
    const tooClose = clone();
    tooClose.rows[1].z = tooClose.rows[0].z - 3;
    tooClose.rows[1].obstacles.forEach((o) => { o.z = tooClose.rows[1].z; });
    expect(validateRunnerTrack(tooClose).ok).toBe(false);
    const coinOnBlock = clone();
    const o = coinOnBlock.rows[0].obstacles[0];
    coinOnBlock.coins.push({ lane: o.lane, z: o.z, y: 0.9 });
    expect(validateRunnerTrack(coinOnBlock)).toMatchObject({ ok: false, reason: 'coin on an obstacle' });
    const tooLong = clone();
    tooLong.estimatedFrames = RUNNER_FRAME_BUDGET + 1;
    expect(validateRunnerTrack(tooLong).ok).toBe(false);
  });

  it('row gap covers a two-lane move at top speed', () => {
    for (const ph of Object.values(RUNNER_PHYSICS)) {
      const seconds = (2 * ph.laneWidth) / ph.laneChangeSpeed;
      expect(minRowGap(ph)).toBeGreaterThan(ph.maxSpeed * seconds + 2);
      expect(framesToCover(ph, 420)).toBeLessThanOrEqual(RUNNER_FRAME_BUDGET);
    }
  });
});

describe('runner3d vetted templates', () => {
  it('are registered, used by the genre and pass the script policy', () => {
    for (const id of ['runner_player_3d', 'runner_obstacle', 'runner_pickup', 'runner_manager'] as const) {
      expect(VETTED_SCRIPT_IDS).toContain(id);
      expect(GENRE_SCRIPTS.runner3d).toContain(id);
      const file = path.join(RUNNER_DIR, 'vetted', `${id}.gd`);
      const source = fs.readFileSync(file, 'utf8');
      expect(lintGdScript(source, `res://scripts/${id}.gd`)).toEqual([]);
    }
    const manager = fs.readFileSync(path.join(RUNNER_DIR, 'vetted', 'runner_manager.gd'), 'utf8');
    expect(manager).toContain('SINA_AUTOTEST_PASS genre=runner3d');
    expect(manager).toContain('SINA_AUTOTEST_FAIL genre=runner3d');
  });
});

describe('engine.test_run schema', () => {
  it('defaults to a self-test that forbids SINA_AUTOTEST_FAIL and runtime errors', () => {
    const parsed = toolSchemas['engine.test_run'].parse({ projectId: 'p1' });
    expect(parsed).toMatchObject({ frames: 600, fixedFps: 60, selfTest: true, assertions: { expectMarkers: [], forbidMarkers: ['SINA_AUTOTEST_FAIL'], maxErrors: 0, mustExitCleanly: true } });
    expect(toolSchemas['engine.test_run'].safeParse({ projectId: 'p1', assertions: { expectMarkers: ['rm -rf'] } }).success).toBe(false);
    expect(toolSchemas['engine.test_run'].safeParse({ projectId: 'p1', frames: 99999 }).success).toBe(false);
  });
});

describe('data-plan repair loop', () => {
  const base = heuristicPlan('hard 3D lane runner in the city');

  it('normalises signatures so the same root cause repeats', () => {
    const a: BuildFailure = { code: 'SELF_TEST_FAILED', message: '', diagnostics: [], markers: ['SINA_AUTOTEST_FAIL genre=runner3d crash kind=block distance=88 frames=530'] };
    const b: BuildFailure = { ...a, markers: ['SINA_AUTOTEST_FAIL genre=runner3d crash kind=block distance=140 frames=811'] };
    const c: BuildFailure = { ...a, markers: ['SINA_AUTOTEST_FAIL genre=runner3d crash kind=low distance=140 frames=811'] };
    expect(failureSignature(a)).toBe(failureSignature(b));
    expect(failureSignature(a)).not.toBe(failureSignature(c));
    const rt = (line: number): BuildFailure => ({ code: 'RUNTIME_ERRORS', message: '', diagnostics: [{ severity: 'error', source: 'engine', message: `Invalid call on null instance (frame ${line})`, file: 'res://scripts/x.gd', line: 12 }] });
    expect(failureSignature(rt(5))).toBe(failureSignature(rt(9)));
  });

  it('makes the plan easier, then shorter, and only for repairable codes', () => {
    const crash: BuildFailure = { code: 'SELF_TEST_FAILED', message: '', diagnostics: [], markers: ['SINA_AUTOTEST_FAIL genre=runner3d crash kind=block distance=88'] };
    const first = repairPlan(base, crash)!;
    expect(first.plan.difficulty).toBe('normal');
    const second = repairPlan(first.plan, crash)!;
    expect(second.plan.difficulty).toBe('easy');
    const third = repairPlan(second.plan, crash)!;
    expect(third.plan.levelLength).toBeLessThan(second.plan.levelLength);
    expect(gamePlanSchema.safeParse(third.plan).success).toBe(true);
    const timeout = repairPlan(base, { code: 'SELF_TEST_FAILED', message: '', diagnostics: [], markers: [] })!;
    expect(timeout.plan.levelLength).toBeLessThan(base.levelLength);
    expect(isRepairable({ code: 'ENGINE_UNAVAILABLE', message: '', diagnostics: [] })).toBe(false);
    expect(isRepairable({ code: 'BUDGET_EXCEEDED', message: '', diagnostics: [] })).toBe(false);
    expect(isRepairable(crash)).toBe(true);
  });

  /** Minimal engine double: every tool succeeds except engine.test_run, which follows a script. */
  function fakeEngine(testRuns: Array<(call: number) => ToolResult>) {
    const calls: string[] = [];
    let runs = 0;
    const ws = { exists: () => false, remove: () => undefined, listFiles: () => [] as any[] };
    const layer: any = {
      config: {},
      godot: { workspace: () => ws, engineVersion: () => '4.7.2.stable' },
      registry: {
        call: async (name: string): Promise<ToolResult> => {
          calls.push(name);
          if (name === 'engine.test_run') { const fn = testRuns[Math.min(runs, testRuns.length - 1)]; runs += 1; return fn(runs); }
          if (name === 'engine.project_package') return { ok: true, data: { sha256: 'x', sizeBytes: 1 } };
          if (name === 'engine.export_web') return { ok: true, data: { sizeBytes: 1 } };
          if (name === 'engine.run_headless') {
            return { ok: true, data: { exitCode: 0, markers: [
              'SINA_SOAK_STATS genre=runner3d seed=1 frames=1800 restarts=2 wins=0 losses=2 touches=0 max_frame_ms=5.0 stalls=0',
              'SINA_SOAK_PASS genre=runner3d frames=1800 restarts=2',
            ] } };
          }
          return { ok: true, data: {} };
        },
      },
    };
    return { layer, calls, runs: () => runs };
  }
  const pass: (n: number) => ToolResult = () => ({ ok: true, data: { markers: ['SINA_AUTOTEST_PASS genre=runner3d pickups=1 total=2 frames=900'] } });
  const crash = (kind: string) => (n: number): ToolResult => ({
    ok: false, data: { markers: [`SINA_AUTOTEST_FAIL genre=runner3d crash kind=${kind} distance=${40 + n} frames=${300 + n}`] }, diagnostics: [], error: { code: 'TEST_FAILED', message: 'x' },
  });
  const runtimeError: (n: number) => ToolResult = (n) => ({
    ok: false,
    data: { exitCode: 0, markers: ['SINA_AUTOTEST_PASS genre=runner3d pickups=0 total=1 frames=900'] },
    diagnostics: [{ severity: 'error', source: 'engine', message: `Invalid access to property 'x' on a null instance (${n})`, file: 'res://scripts/runner_manager.gd', line: 40 }],
    error: { code: 'TEST_FAILED', message: 'errors' },
  });
  const input = { prompt: 'hard 3D lane runner in the city', engine: 'auto' as const, language: 'auto' as const };

  it('repairs a failed self-test and records what it changed', async () => {
    const engine = fakeEngine([crash('block'), crash('low'), pass]);
    const result = await new GodotGameBuilder(engine.layer).build({ jobId: 'r1', userId: 'u', input });
    expect(engine.runs()).toBe(3);
    expect(result.repairs).toHaveLength(2);
    expect(result.repairs[0]).toMatchObject({ attempt: 1, code: 'SELF_TEST_FAILED' });
    expect(result.repairs[0].change).toMatch(/difficulty hard→normal/);
    expect(result.plan.difficulty).toBe('easy');
    expect(result.layout.seed).toMatch(/repair2$/);
    expect(engine.calls.filter((c) => c === 'engine.project_create')).toHaveLength(3);
  });

  it('treats runtime errors that exit 0 as failures even when the goal was reached', async () => {
    const engine = fakeEngine([runtimeError, pass]);
    const result = await new GodotGameBuilder(engine.layer).build({ jobId: 'r2', userId: 'u', input });
    expect(result.repairs[0].code).toBe('RUNTIME_ERRORS');
  });

  it('stops when the same diagnostic comes back', async () => {
    const engine = fakeEngine([runtimeError]);
    const error = await new GodotGameBuilder(engine.layer).build({ jobId: 'r3', userId: 'u', input }).catch((e) => e);
    expect(error).toBeInstanceOf(GodotBuildError);
    expect(error.code).toBe('RUNTIME_ERRORS');
    expect(error.message).toMatch(/same failure came back/);
    expect(engine.runs()).toBe(2);
    expect(error.repairs).toHaveLength(1);
  });

  it(`gives up after ${MAX_REPAIRS} repairs`, async () => {
    const kinds = ['block', 'low', 'high', 'block2', 'x'];
    const engine = fakeEngine(kinds.map((k) => crash(k)));
    const error = await new GodotGameBuilder(engine.layer).build({ jobId: 'r4', userId: 'u', input }).catch((e) => e);
    expect(error.code).toBe('SELF_TEST_FAILED');
    expect(engine.runs()).toBe(MAX_REPAIRS + 1);
    expect(error.repairs).toHaveLength(MAX_REPAIRS);
  });

  it('can be disabled (maxRepairs: 0)', async () => {
    const engine = fakeEngine([crash('block'), pass]);
    await expect(new GodotGameBuilder(engine.layer).build({ jobId: 'r5', userId: 'u', input, maxRepairs: 0 })).rejects.toMatchObject({ code: 'SELF_TEST_FAILED' });
    expect(engine.runs()).toBe(1);
  });
});
