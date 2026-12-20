/**
 * Phase 2 real-Godot E2E (pinned 4.7.2, headless): the soak quality gate on
 * every genre (EN + FA), soak failures on deliberately broken games (NaN
 * position, escaping the level, softlock, runtime error), prompt-based edits
 * across genres rebuilt through every gate with version history, and restoring
 * a Phase 1 game whose side_game_2d.gd is the retired template.
 * Runs only when GODOT_BIN (or GODOT_HOME) points at the pinned binary.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createEngineLayer, EngineLayer } from '../src/engine';
import { loadEngineConfig } from '../src/engine/config';
import { GodotGameBuilder } from '../src/game/godot/GodotGameBuilder';
import { runGodotGameEditJob, runGodotGameJob, StoredGameJob } from '../src/game/godot/runner';
import { evaluateSoak, soakSeed } from '../src/game/godot/soak';
import { Router } from '../src/routing/Router';

const base = loadEngineConfig();
const enabled = !!(process.env.GODOT_BIN || process.env.GODOT_HOME) && !!base.godotBin;
const d = enabled ? describe : describe.skip;
jest.setTimeout(300000);

const ctx = { userId: 'ci-user' };
const MAIN = 'res://scenes/main.tscn';
const layer: EngineLayer | null = enabled ? createEngineLayer({ ...base, workRoot: fs.mkdtempSync(path.join(os.tmpdir(), 'sina-p2-it-')) }) : null;

function trustScript(projectId: string, res: string, source: string): void {
  const ws = layer!.godot.workspace(ctx, projectId);
  const abs = ws.resolveRes(res);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, source);
  const meta = ws.readMeta();
  meta.trustedScripts[res] = crypto.createHash('sha256').update(source).digest('hex');
  ws.writeMeta(meta);
}

const jobs = new Map<string, StoredGameJob>();
const common = () => ({ userId: 'ci-user', providers: [], router: new Router(), report: () => undefined, layer: layer! });

async function build(jobId: string, prompt: string) {
  const output = await runGodotGameJob({ ...common(), jobId, input: { prompt } });
  jobs.set(jobId, { userId: 'ci-user', status: 'completed', output });
  return output.metadata;
}

async function edit(jobId: string, parentJobId: string, prompt: string) {
  const parent = jobs.get(parentJobId)!;
  const rootJobId = parent.output!.metadata!.version.rootJobId;
  const output = await runGodotGameEditJob({ ...common(), jobId, input: { parentJobId, prompt, rootJobId }, loadJob: async (id) => jobs.get(id) || null });
  jobs.set(jobId, { userId: 'ci-user', status: 'completed', output });
  return output.metadata;
}

d('soak quality gate (real headless Godot)', () => {
  it.each([
    ['p2-soak-arena', 'collect 8 stars in a 3D space arena', 'arena3d'],
    ['p2-soak-platformer', 'a platformer in the forest with 10 seeds', 'platformer2d'],
    ['p2-soak-shooter', 'a top-down zombie shooter', 'topdown_shooter2d'],
    ['p2-soak-runner', 'an endless runner in the desert', 'runner2d'],
    ['p2-soak-fa-platformer', 'یک بازی پلتفرمر در جنگل با ۱۰ دانه', 'platformer2d'],
    ['p2-soak-fa-shooter', 'یک بازی تیراندازی در شهر نئونی', 'topdown_shooter2d'],
    ['p2-soak-flyer', 'a flappy style endless flyer where a little bird flies through gaps in the clouds', 'flyer2d'],
    ['p2-soak-fa-flyer', 'یک بازی پرواز با یک پرنده که از بین ستون‌ها رد می‌شود', 'flyer2d'],
    ['p2-soak-racing', 'a top-down racing game around a neon circuit with rival cars', 'racing2d'],
    ['p2-soak-match3', 'a match three gem puzzle with 24 moves and a target score', 'match3'],
    ['p2-soak-quiz', 'a trivia quiz game about space', 'quiz'],
    ['p2-soak-runner3d', 'a 3D lane runner in a neon city like subway surfers', 'runner3d'],
    ['p2-soak-td', 'a tower defense game where I defend the castle from goblins', 'tower_defense2d'],
    ['p2-soak-slide', 'a sliding tile puzzle with numbered stone tiles in an ancient temple', 'slide_puzzle'],
    ['p2-soak-memory', 'a memory card matching game with pairs of glowing runes', 'memory_pairs'],
    ['p2-soak-maze', 'a maze game where I find the exit of an ancient labyrinth and collect gems', 'maze'],
    ['p2-soak-noenemies', 'a game without enemies in the city', 'arena3d'],
  ])('%s: the exported pack survives 30 s of seeded random + scripted play', async (jobId, prompt, genre) => {
    const meta = await build(jobId, prompt);
    expect(meta.genre).toBe(genre);
    expect(meta.soak).toMatchObject({ clean: true, frames: 1800, framesTarget: 1800, seed: soakSeed(jobId), stalls: 0, errors: [] });
    expect(meta.soak.screenshots).toEqual({ status: 'skipped', reason: 'headless_renderer', files: [] });
    expect(meta.soak.peakRssMb).toBeLessThan(512);
    if (genre !== 'arena3d') expect(meta.soak.restarts + meta.soak.touches).toBeGreaterThan(0);
    expect(meta.buildScore).toMatchObject({ builds: true, soakClean: true, score: 100 });
    expect(meta.version).toEqual({ number: 1, rootJobId: jobId });
    expect(meta.timings.soakMs).toBeLessThan(20000);
    // eslint-disable-next-line no-console
    console.log(`[E2E soak] ${jobId}`, JSON.stringify({ soak: { ...meta.soak, warnings: undefined }, score: meta.buildScore.score }));
  });
});

d('soak catches broken games', () => {
  const call = (name: string, input: Record<string, unknown>) => layer!.registry.call(name, input, ctx);
  const manager = 'extends Node\nvar finished := false\nvar collected := 0\nfunc _ready() -> void:\n\tadd_to_group("game_manager")\n';

  async function soakBroken(projectId: string, playerSource: string): Promise<ReturnType<typeof evaluateSoak>> {
    await call('engine.project_create', { projectId, template: 'empty_2d', name: projectId });
    trustScript(projectId, 'res://scripts/player.gd', playerSource);
    trustScript(projectId, 'res://scripts/manager.gd', manager);
    await call('engine.script_from_template', { projectId, template: 'soak_probe', path: 'res://scripts/soak_probe.gd' });
    await call('engine.node_add', { projectId, scenePath: MAIN, parentPath: '.', type: 'CharacterBody2D', name: 'Player', properties: { position: [100, 100] } });
    await call('engine.script_attach', { projectId, scenePath: MAIN, nodePath: 'Player', scriptPath: 'res://scripts/player.gd' });
    await call('engine.node_add', { projectId, scenePath: MAIN, parentPath: '.', type: 'Node', name: 'Game' });
    await call('engine.script_attach', { projectId, scenePath: MAIN, nodePath: 'Game', scriptPath: 'res://scripts/manager.gd' });
    await call('engine.node_add', { projectId, scenePath: MAIN, parentPath: '.', type: 'Node', name: 'Soak' });
    await call('engine.script_attach', {
      projectId, scenePath: MAIN, nodePath: 'Soak', scriptPath: 'res://scripts/soak_probe.gd',
      vars: { genre: 'platformer2d', bounds_min: [0, 0, -1], bounds_max: [2000, 1000, 1], still_epsilon: 6 },
    });
    expect((await call('engine.export_web', { projectId })).ok).toBe(true);
    const run = await call('engine.run_headless', { projectId, frames: 900, timeoutMs: 30000, soak: { seed: 42, frames: 900, exportedPack: true, screenshots: false } });
    const data = run.data as any;
    return evaluateSoak({ markers: data.markers, diagnostics: run.diagnostics || [], exitCode: data.exitCode, timedOut: data.timedOut, seed: 42, framesTarget: 900 });
  }

  const player = (body: string) => `extends CharacterBody2D\nvar frames := 0\nfunc _ready() -> void:\n\tadd_to_group("player")\nfunc _physics_process(_d: float) -> void:\n\tframes += 1\n${body}`;

  it('fails on a NaN position', async () => {
    const r = await soakBroken('p2-bad-nan', player('\tif frames > 30:\n\t\tglobal_position = Vector2(NAN, 0)\n\telse:\n\t\tglobal_position.x += 8.0\n'));
    expect(r.clean).toBe(false);
    expect(r.reason).toMatch(/^nan_position node=Player/);
  });

  it('fails when the player escapes the level bounds', async () => {
    const r = await soakBroken('p2-bad-escape', player('\tglobal_position.x += 40.0\n'));
    expect(r.reason).toMatch(/^out_of_bounds node=Player/);
  });

  it('fails on a softlock (no movement and no progress)', async () => {
    const r = await soakBroken('p2-bad-softlock', player('\tpass\n'));
    expect(r.reason).toMatch(/^softlock no_progress_for=8s/);
  });

  it('fails on a runtime script error even when the probe passes', async () => {
    const r = await soakBroken('p2-bad-error', player('\tglobal_position.x = 100.0 + float(frames % 120) * 4.0\n\tif frames == 200:\n\t\tvar n = null\n\t\tn.explode()\n'));
    expect(r.clean).toBe(false);
    expect(r.reason).toMatch(/^engine error: .*player\.gd/);
  });
});

d('prompt-based edits rebuilt through every gate', () => {
  it('iterates a Persian platformer with Persian edits and keeps version history', async () => {
    const v1 = await build('p2-edit-fa-v1', 'یک بازی پلتفرمر در جنگل با ۱۰ دانه');
    const steps: Array<[string, string, (m: any) => void]> = [
      ['p2-edit-fa-v2', 'سریع‌تر', (m) => expect(m.plan.speedStep).toBe(1)],
      ['p2-edit-fa-v3', 'پرش بلندتر', (m) => expect(m.plan.jumpStep).toBe(1)],
      ['p2-edit-fa-v4', '۲۰ تا ستاره', (m) => { expect(m.plan.collectibleCount).toBe(20); expect(m.layout.collectibles).toBe(20); expect(m.plan.itemLabel).toBe('ستاره‌ها'); }],
      ['p2-edit-fa-v5', 'شب', (m) => expect(m.plan.colors.sky).not.toBe(v1.plan.colors.sky)],
      ['p2-edit-fa-v6', 'بدون دشمن', (m) => { expect(m.plan.hazards).toBe(false); expect(m.layout.hazards).toBe(0); expect(m.genre).toBe('platformer2d'); }],
      ['p2-edit-fa-v7', 'سخت‌تر', (m) => expect(m.plan.difficulty).toBe('hard')],
    ];
    let parent = 'p2-edit-fa-v1';
    for (const [i, [jobId, prompt, check]] of steps.entries()) {
      const meta = await edit(jobId, parent, prompt);
      expect(meta.version).toMatchObject({ number: i + 2, rootJobId: 'p2-edit-fa-v1', parentJobId: parent, editPrompt: prompt });
      expect(meta.version.edits.source).toBe('keywords');
      expect(meta.version.edits.applied.length).toBeGreaterThan(0);
      expect(meta.selfTest.passed).toBe(true);
      expect(meta.soak.clean).toBe(true);
      expect(meta.buildScore).toMatchObject({ builds: true, soakClean: true, promptMatch: { ok: true } });
      expect(meta.language).toBe('fa');
      expect(meta.layout.seed).toBe(v1.layout.seed);
      check(meta);
      parent = jobId;
    }
  });

  it.each([
    ['p2-edit-shooter', 'a top-down zombie shooter', ['دشمن بیشتر', 'faster'], (m: any) => { expect(m.plan.enemyStep).toBe(1); expect(m.plan.speedStep).toBe(1); }],
    ['p2-edit-runner', 'an endless runner in the desert', ['jump higher', 'night'], (m: any) => { expect(m.plan.jumpStep).toBe(1); }],
    ['p2-edit-arena', 'collect 8 stars in a 3D space arena', ['رنگ آبی', '20 stars'], (m: any) => { expect(m.plan.collectibleCount).toBe(20); }],
    ['p2-edit-genre', 'a platformer in the forest with 10 seeds', ['make it a runner'], (m: any) => { expect(m.genre).toBe('runner2d'); }],
  ])('%s: %s + %j', async (root, prompt, edits, check) => {
    await build(root, prompt);
    let parent = root;
    let meta: any;
    for (const [i, e] of (edits as string[]).entries()) {
      meta = await edit(`${root}-v${i + 2}`, parent, e);
      expect(meta.soak.clean).toBe(true);
      expect(meta.buildScore.promptMatch.ok).toBe(true);
      parent = `${root}-v${i + 2}`;
    }
    (check as (m: any) => void)(meta);
    expect(meta.version.number).toBe((edits as string[]).length + 1);
  });

  it('fails honestly when an edit cannot be applied', async () => {
    await build('p2-edit-noop', 'a top-down zombie shooter');
    await expect(edit('p2-edit-noop-v2', 'p2-edit-noop', 'jump higher')).rejects.toMatchObject({ code: 'EDIT_NOT_APPLIED' });
    await expect(edit('p2-edit-noop-v3', 'p2-edit-noop', 'without enemies')).rejects.toMatchObject({ code: 'EDIT_NOT_APPLIED' });
  });
});

d('Phase 1 games stay restorable', () => {
  it('restores a platformer whose stored side_game_2d.gd is the retired Phase 1 template', async () => {
    const built = await new GodotGameBuilder(layer!).build({ jobId: 'p2-legacy-side', userId: 'ci-user', input: { prompt: 'a platformer with 6 coins', engine: 'auto', language: 'auto' } });
    const legacy = fs.readFileSync(path.resolve(__dirname, '../../tools/godot-engine-runner/vetted-legacy/side_game_2d.phase1.gd'), 'utf8');
    const files = { ...built.projectFiles, 'res://scripts/side_game_2d.gd': legacy };
    layer!.godot.workspace(ctx, 'p2-legacy-side').remove();
    const dir = await new GodotGameBuilder(layer!).restoreExport({ jobId: 'p2-legacy-side', userId: 'ci-user', projectFiles: files, title: built.plan.title, genre: 'platformer2d' });
    expect(fs.existsSync(path.join(dir, 'index.pck'))).toBe(true);
  });
});
