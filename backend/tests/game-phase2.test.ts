/**
 * Phase 2 game builder: negation-aware prompt reading (fixes "without enemies"
 * → shooter), the deterministic edit parser (English + Persian), plan edits
 * within schema bounds, the zod-validated model patch, prompt-match checks,
 * the build score and the soak verdict.
 */
import fs from 'fs';
import path from 'path';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import { toolSchemas, VETTED_SCRIPT_IDS } from '../src/engine/types';
import { GENRE_SCRIPTS } from '../src/game/godot/GodotGameBuilder';
import { detectGenre, gamePlanSchema, genreSignal, heuristicPlan } from '../src/game/godot/gamePlan';
import { readPromptIntent } from '../src/game/godot/promptIntent';
import {
  EditOp, applyEdits, applyModelPatch, gameEditInputSchema, gameEditRequestSchema, luminance, parseEditPrompt,
} from '../src/game/godot/editPlan';
import { buildScore, promptMatchForBuild, promptMatchForEdit } from '../src/game/godot/buildScore';
import { evaluateSoak, skippedSoak, soakSeconds, soakSeed } from '../src/game/godot/soak';
import { GENRE_REGISTRY } from '../src/game/godot/genres/registry';
import { SIDE_PHYSICS, SHOOTER_TUNING, generateShooterArena, generateSideLevel, shooterTuningFor, sidePhysicsFor } from '../src/game/godot/levels2d';

const RUNNER_DIR = path.resolve(__dirname, '../../tools/godot-engine-runner');
const kinds = (ops: EditOp[]): string[] => ops.map((o) => o.kind);

describe('negation-aware prompts', () => {
  it.each([
    ['a game without enemies', 'arena3d'],
    ['a platformer without enemies', 'platformer2d'],
    ['without enemies, just jumping between platforms', 'platformer2d'],
    ['a space game with no enemies and no shooting', 'arena3d'],
    ['بدون دشمن، یک بازی در جنگل', 'arena3d'],
    ['یک بازی بی‌دشمن در فضا', 'arena3d'],
    ['دشمن نباشد، فقط سکو', 'platformer2d'],
    ['an endless runner, no enemies', 'runner2d'],
    ['a shooter with lots of enemies', 'topdown_shooter2d'],
    ['بازی دویدن بی‌پایان در کویر', 'runner2d'],
  ])('%s → %s', (prompt, genre) => {
    expect(detectGenre(prompt)).toBe(genre);
    expect(heuristicPlan(prompt).genre).toBe(genre);
  });

  it('records negated concepts and blanks them out of the keyword text', () => {
    const intent = readPromptIntent('without any scary enemies or traps, no time limit');
    expect([...intent.negated].sort()).toEqual(['enemies', 'hazards', 'timer']);
    expect(intent.positive).not.toMatch(/enemies|traps|time/);
    expect(readPromptIntent('a shooter with many enemies').negated.size).toBe(0);
    expect([...readPromptIntent('دشمن‌ها را حذف کن').negated]).toEqual(['enemies']);
  });

  it('turns negations into plan settings', () => {
    const noTimer = heuristicPlan('a fast platformer in the city with no timer');
    expect(noTimer.timeLimitSeconds).toBe(0);
    expect(heuristicPlan('a fast platformer in the city').timeLimitSeconds).toBeGreaterThan(0);
    expect(heuristicPlan('a platformer without spikes').hazards).toBe(false);
    expect(heuristicPlan('not too hard platformer').difficulty).toBe('normal');
    expect(genreSignal('a game without enemies').excluded).toContain('topdown_shooter2d');
    expect(genreSignal('a game without enemies').excluded).toContain('tower_defense2d');
    expect(detectGenre('a tower defense game without enemies')).not.toBe('tower_defense2d');
  });

  it('keeps every registry sample prompt detecting as its own genre (EN + FA)', () => {
    for (const def of GENRE_REGISTRY) {
      expect([def.id, detectGenre(def.samples.en)]).toEqual([def.id, def.id]);
      expect([def.id, detectGenre(def.samples.fa)]).toEqual([def.id, def.id]);
    }
  });
});

describe('edit prompt parser (English + Persian)', () => {
  it.each([
    ['سریع‌تر', ['speed']],
    ['سریعتر', ['speed']],
    ['faster', ['speed']],
    ['دشمن بیشتر', ['enemies']],
    ['more enemies', ['enemies']],
    ['رنگ آبی', ['color']],
    ['سخت‌تر', ['difficulty']],
    ['harder please', ['difficulty']],
    ['۲۰ تا ستاره', ['count']],
    ['20 stars', ['count']],
    ['پرش بلندتر', ['jump']],
    ['jump higher', ['jump']],
    ['شب', ['mood']],
    ['make it night', ['mood']],
    ['بدون دشمن', ['enemies_off']],
    ['without enemies', ['enemies_off']],
    ['no timer', ['timer']],
    ['make it a runner', ['genre']],
    ['make it space', ['theme']],
  ])('%s → %j', (prompt, expected) => {
    expect(kinds(parseEditPrompt(prompt))).toEqual(expected);
  });

  it('reads several edits, directions and colour targets', () => {
    const ops = parseEditPrompt('slower, lower jumps and a red player');
    expect(ops).toEqual(expect.arrayContaining([
      { kind: 'speed', delta: -1 }, { kind: 'jump', delta: -1 }, expect.objectContaining({ kind: 'color', target: 'player', name: 'red' }),
    ]));
    expect(parseEditPrompt('۲۰ تا ستاره')).toEqual([{ kind: 'count', value: 20, noun: 'ستاره' }]);
    expect(parseEditPrompt('آسمان بنفش')).toEqual([expect.objectContaining({ kind: 'color', target: 'sky', name: 'purple' })]);
    // Not a count of collectibles.
    expect(kinds(parseEditPrompt('30 seconds timer'))).not.toContain('count');
    // "without enemies" must never read as "more enemies" or a shooter switch.
    expect(kinds(parseEditPrompt('without enemies'))).toEqual(['enemies_off']);
  });
});

describe('applying edits', () => {
  const platformer = heuristicPlan('یک بازی پلتفرمر در جنگل با ۱۰ دانه');
  const shooter = heuristicPlan('space shooter with alien waves');
  const arena = heuristicPlan('collect 10 stars in a 3D space arena');

  it('changes only what was asked, within the schema bounds, per genre', () => {
    const fast = applyEdits(platformer, parseEditPrompt('سریع‌تر'), 'fa');
    expect(fast.plan.speedStep).toBe(1);
    expect({ ...fast.plan, speedStep: 0 }).toEqual(platformer);
    expect(applyEdits(arena, parseEditPrompt('faster'), 'en').plan.playerSpeed).toBeGreaterThan(arena.playerSpeed);
    const stars = applyEdits(platformer, parseEditPrompt('۲۰ تا ستاره'), 'fa');
    expect(stars.plan.collectibleCount).toBe(20);
    expect(stars.plan.itemLabel).toBe('ستاره‌ها');
    expect(applyEdits(platformer, parseEditPrompt('50 coins'), 'fa').plan.collectibleCount).toBe(30);
    const more = applyEdits(shooter, parseEditPrompt('دشمن بیشتر'), 'en');
    expect(more.plan.enemyStep).toBe(1);
    expect(more.plan.waves).toBe(shooter.waves + 1);
    expect(applyEdits(platformer, parseEditPrompt('بدون دشمن'), 'fa').plan.hazards).toBe(false);
    const night = applyEdits(platformer, parseEditPrompt('شب'), 'fa');
    expect(luminance(night.plan.colors.sky)).toBeLessThan(luminance(platformer.colors.sky));
    const blue = applyEdits(platformer, parseEditPrompt('رنگ آبی'), 'fa');
    expect(blue.plan.colors.sky).not.toBe(platformer.colors.sky);
    expect(gamePlanSchema.safeParse(blue.plan).success).toBe(true);
    expect(applyEdits(platformer, parseEditPrompt('make it a runner'), 'fa').plan.genre).toBe('runner2d');
  });

  it('explains edits it cannot apply instead of guessing', () => {
    const noJump = applyEdits(shooter, parseEditPrompt('jump higher'), 'en');
    expect(noJump.applied).toEqual([]);
    expect(noJump.ignored[0].reason).toMatch(/no jumping/);
    const noEnemies = applyEdits(shooter, parseEditPrompt('without enemies'), 'en');
    expect(noEnemies.plan.genre).toBe('topdown_shooter2d');
    expect(noEnemies.ignored[0].reason).toMatch(/needs enemies/);
    let plan = platformer;
    for (let i = 0; i < 6; i += 1) plan = applyEdits(plan, parseEditPrompt('faster'), 'fa').plan;
    expect(plan.speedStep).toBe(3);
    expect(applyEdits(plan, parseEditPrompt('faster'), 'fa').ignored[0].reason).toMatch(/limit/);
  });

  it('accepts only a valid data-only model patch', () => {
    expect(applyModelPatch(platformer, { lives: 7, colors: { player: '#123456' } })?.changed.sort()).toEqual(['colors', 'lives']);
    expect(applyModelPatch(platformer, { lives: 70 })).toBeNull();
    expect(applyModelPatch(platformer, { script: 'extends Node' })).toBeNull();
    expect(applyModelPatch(platformer, { title: 'Bad\u202Etitle' })).toBeNull();
    expect(applyModelPatch(platformer, {})).toBeNull();
    expect(applyModelPatch(platformer, 'not json')).toBeNull();
  });

  it('validates edit requests; rootJobId is server-side only', () => {
    expect(gameEditRequestSchema.safeParse({ parentJobId: 'abc-123', prompt: 'faster' }).success).toBe(true);
    expect(gameEditRequestSchema.safeParse({ parentJobId: 'abc-123', prompt: 'faster', rootJobId: 'x' }).success).toBe(false);
    expect(gameEditRequestSchema.safeParse({ parentJobId: { $ne: null }, prompt: 'faster' }).success).toBe(false);
    expect(gameEditInputSchema.safeParse({ parentJobId: 'a', prompt: 'x' }).success).toBe(false);
  });

  it('parses plans stored by Phase 1 with the new edit fields at their defaults', () => {
    const { speedStep: _s, jumpStep: _j, enemyStep: _e, hazards: _h, ...legacy } = platformer;
    expect(gamePlanSchema.parse(legacy)).toMatchObject({ speedStep: 0, jumpStep: 0, enemyStep: 0, hazards: true });
  });
});

describe('edited plans still produce validated layouts', () => {
  const base = heuristicPlan('a platformer in the forest with 10 seeds');

  it('scales the vetted physics by the edit steps and keeps step 0 identical', () => {
    expect(sidePhysicsFor(base)).toBe(SIDE_PHYSICS.normal);
    expect(sidePhysicsFor({ ...base, speedStep: 2, jumpStep: 1 })).toMatchObject({ runSpeed: Math.round(300 * 1.16), jumpVelocity: Math.round(620 * 1.05) });
    expect(shooterTuningFor({ difficulty: 'normal', speedStep: 0, enemyStep: 0 })).toBe(SHOOTER_TUNING.normal);
    expect(shooterTuningFor({ difficulty: 'normal', speedStep: 1, enemyStep: 2 })).toMatchObject({ firstWave: 6, enemySpeed: 108 });
    // Unchanged plans generate exactly the Phase 1 level.
    expect(generateSideLevel(base, 'seed-1')).toEqual(generateSideLevel({ ...base }, 'seed-1'));
  });

  it.each([
    ['faster', 'platformer2d'], ['پرش بلندتر', 'platformer2d'], ['بدون دشمن', 'platformer2d'], ['سخت‌تر', 'runner2d'], ['faster', 'runner2d'],
  ])('%s on %s generates a level the simulation can finish', (edit, genre) => {
    const plan = applyEdits({ ...base, genre: genre as any }, parseEditPrompt(edit), 'en').plan;
    const level = generateSideLevel(plan, 'edit-seed');
    expect(level.platforms.length).toBeGreaterThan(3);
    if (!plan.hazards) expect(level.hazards).toHaveLength(0);
    expect(level.physics.runSpeed).toBe(sidePhysicsFor(plan).runSpeed);
  });

  it('builds a shooter arena with more enemies inside the frame budget', () => {
    const shooter = applyEdits(heuristicPlan('space shooter'), parseEditPrompt('more enemies, faster'), 'en').plan;
    const arena = generateShooterArena(shooter, 'edit-seed');
    expect(arena.tuning.firstWave).toBeGreaterThan(SHOOTER_TUNING.normal.firstWave);
    expect(arena.estimatedFrames).toBeLessThanOrEqual(3300);
  });
});

describe('build score and prompt match', () => {
  it('checks genre, theme, count, negation and language deterministically', () => {
    const prompt = 'a platformer in the forest with 10 seeds without enemies';
    const plan = heuristicPlan(prompt);
    const match = promptMatchForBuild(prompt, plan, { collectibles: 10 });
    expect(match.ok).toBe(true);
    expect(match.checks.map((c) => c.check)).toEqual(expect.arrayContaining(['genre', 'negation', 'theme', 'count', 'language']));
    const wrong = promptMatchForBuild(prompt, { ...plan, genre: 'topdown_shooter2d' }, { collectibles: 7 });
    expect(wrong.ok).toBe(false);
    expect(wrong.checks.filter((c) => !c.pass).map((c) => c.check).sort()).toEqual(['genre', 'negation']);
    const fa = promptMatchForBuild('یک بازی پلتفرمر در جنگل با ۱۰ دانه', { ...plan, title: 'English' , itemLabel: 'Seeds', winText: 'You win!' });
    expect(fa.checks.find((c) => c.check === 'language')?.pass).toBe(false);
  });

  it('checks that every applied edit is visible in the new plan', () => {
    const parent = heuristicPlan('یک بازی پلتفرمر در جنگل با ۱۰ دانه');
    const ops = parseEditPrompt('سریع‌تر، شب، ۲۰ تا ستاره');
    const edit = applyEdits(parent, ops, 'fa');
    const match = promptMatchForEdit(parent, edit.plan, ops, edit.applied, { collectibles: 20 });
    expect(match).toMatchObject({ ok: true, total: 3 });
    expect(promptMatchForEdit(parent, parent, ops, edit.applied, { collectibles: 10 }).ok).toBe(false);
  });

  it('scores builds 40, clean soak 30 and prompt match 30', () => {
    const full = { ok: true, passed: 4, total: 4, checks: [] };
    expect(buildScore(true, true, full).score).toBe(100);
    expect(buildScore(true, false, full).score).toBe(70);
    expect(buildScore(false, false, { ok: false, passed: 2, total: 4, checks: [] }).score).toBe(15);
  });

  it('scores a genre without a soak probe out of builds + prompt match, and says the soak was skipped', () => {
    const full = { ok: true, passed: 4, total: 4, checks: [] };
    expect(buildScore(true, false, full, true)).toMatchObject({ soakClean: false, soakSkipped: true, score: 100 });
    expect(buildScore(false, false, full, true).score).toBe(43);
    expect(skippedSoak(5, 'no soak probe for match3 yet')).toMatchObject({ clean: true, skipped: 'no soak probe for match3 yet', frames: 0 });
  });
});

describe('soak verdict', () => {
  const base = { seed: 7, framesTarget: 1800, exitCode: 0, timedOut: false, diagnostics: [] as any[] };
  const pass = ['SINA_SOAK_START genre=platformer2d seed=7 frames=1800', 'SINA_SOAK_SHOTS skipped reason=headless_renderer',
    'SINA_SOAK_STATS genre=platformer2d seed=7 frames=1800 restarts=2 wins=0 losses=2 touches=5 max_frame_ms=4.2 stalls=0', 'SINA_SOAK_PASS genre=platformer2d frames=1800 restarts=2'];

  it('is clean only with a PASS marker, a normal exit and a quiet log', () => {
    const ok = evaluateSoak({ ...base, markers: pass });
    expect(ok).toMatchObject({ clean: true, frames: 1800, restarts: 2, losses: 2, touches: 5, maxFrameMs: 4.2, screenshots: { status: 'skipped', reason: 'headless_renderer' } });
    expect(evaluateSoak({ ...base, markers: [] })).toMatchObject({ clean: false, reason: 'the soak probe did not report a verdict' });
    expect(evaluateSoak({ ...base, markers: pass, timedOut: true }).reason).toBe('soak run timed out');
    expect(evaluateSoak({ ...base, markers: pass, exitCode: 1 }).clean).toBe(false);
    expect(evaluateSoak({ ...base, markers: pass, peakRssMb: 600, memoryLimitMb: 512 }).reason).toMatch(/512 MB/);
  });

  it('fails on probe findings, engine errors and the game\'s own script warnings', () => {
    const fail = evaluateSoak({ ...base, markers: ['SINA_SOAK_FAIL reason=softlock no_progress_for=8s pos=(10,20,0) frame=900'] });
    expect(fail).toMatchObject({ clean: false, reason: 'softlock no_progress_for=8s pos=(10,20,0) frame=900' });
    const error = evaluateSoak({ ...base, markers: pass, diagnostics: [{ severity: 'error', source: 'engine', message: 'Invalid call', file: 'res://scripts/x.gd', line: 3 }] });
    expect(error.reason).toMatch(/^engine error: res:\/\/scripts\/x.gd:3: Invalid call/);
    const warn = evaluateSoak({ ...base, markers: pass, diagnostics: [{ severity: 'warning', source: 'engine', message: 'unused', file: 'res://scripts/x.gd' }] });
    expect(warn.reason).toMatch(/^script warning/);
    const engineWarn = evaluateSoak({ ...base, markers: pass, diagnostics: [{ severity: 'warning', source: 'engine', message: 'some engine notice' }] });
    expect(engineWarn.clean).toBe(true);
    expect(engineWarn.warnings).toHaveLength(1);
  });

  it('uses a deterministic seed per job and a bounded length', () => {
    expect(soakSeed('job-1')).toBe(soakSeed('job-1'));
    expect(soakSeed('job-1')).not.toBe(soakSeed('job-2'));
    expect(soakSeconds({} as any)).toBe(30);
    expect(soakSeconds({ GAME_SOAK_SECONDS: '20' } as any)).toBe(20);
    expect(soakSeconds({ GAME_SOAK_SECONDS: '600' } as any)).toBe(30);
  });

  it('lets the 3D arena restart after a win or timeout (Enter or tap) and lets the soak probe drive it', () => {
    const manager = fs.readFileSync(path.join(RUNNER_DIR, 'vetted', 'game_manager.gd'), 'utf8');
    expect(lintGdScript(manager, 'res://scripts/game_manager.gd')).toEqual([]);
    expect(manager).toContain('reload_current_scene()');
    expect(manager).toContain('InputEventScreenTouch');
    expect(manager).toContain('ui_accept');
    expect(manager).toContain('restart_hint');
    expect(manager).toMatch(/_autotest/); // the headless self-test never restarts
    const probe = fs.readFileSync(path.join(RUNNER_DIR, 'vetted', 'soak_probe.gd'), 'utf8');
    expect(probe).not.toContain('the 3D arena has no restart');
  });

  it('ships the soak probe as a vetted, policy-clean template in the soak-gated genres', () => {
    expect(VETTED_SCRIPT_IDS).toContain('soak_probe');
    // Phase 2 soak gate covers the four original genres plus every newer genre with a probe (flyer2d, racing2d, match3, quiz, tower_defense2d, runner3d, slide_puzzle, maze).
    for (const genre of ['arena3d', 'platformer2d', 'runner2d', 'topdown_shooter2d', 'flyer2d', 'racing2d', 'match3', 'quiz', 'tower_defense2d', 'runner3d', 'slide_puzzle', 'maze', 'memory_pairs'] as const) expect(GENRE_SCRIPTS[genre]).toContain('soak_probe');
    const source = fs.readFileSync(path.join(RUNNER_DIR, 'vetted', 'soak_probe.gd'), 'utf8');
    expect(lintGdScript(source, 'res://scripts/soak_probe.gd')).toEqual([]);
    for (const marker of ['SINA_SOAK_PASS', 'SINA_SOAK_FAIL', 'SINA_SOAK_STATS', '--sina-soak']) expect(source).toContain(marker);
    expect(toolSchemas['engine.run_headless'].safeParse({ projectId: 'p1', selfTest: true, soak: { seed: 1, frames: 600 } }).success).toBe(false);
    expect(toolSchemas['engine.run_headless'].safeParse({ projectId: 'p1', soak: { seed: 1, frames: 600 } }).success).toBe(true);
    expect(fs.existsSync(path.join(RUNNER_DIR, 'vetted-legacy', 'side_game_2d.phase1.gd'))).toBe(true);
  });
});
