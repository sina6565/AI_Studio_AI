/**
 * Real Godot 4.7.2 headless integration (E1 exit gate). Runs only when
 * GODOT_BIN (or GODOT_HOME) points at the pinned binary, e.g. in the CI job
 * "Godot engine (real headless E2E)" after tools/godot-engine-runner/scripts/fetch-godot.sh.
 */
import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createEngineLayer, EngineLayer } from '../src/engine';
import { EngineConfig, loadEngineConfig } from '../src/engine/config';
import { probeBwrap } from '../src/engine/adapters/godot/GodotRunner';
import { GodotGameBuilder } from '../src/game/godot/GodotGameBuilder';
import { runGodotGameJob } from '../src/game/godot/runner';
import { GENRE_REGISTRY, GameGenre, genreDefinition } from '../src/game/godot/genres/registry';
import { Router } from '../src/routing/Router';

const base = loadEngineConfig();
const enabled = !!(process.env.GODOT_BIN || process.env.GODOT_HOME) && !!base.godotBin;
const d = enabled ? describe : describe.skip;
jest.setTimeout(240000);

function layerWith(overrides: Partial<EngineConfig> = {}): EngineLayer {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-engine-it-'));
  return createEngineLayer({ ...base, workRoot, ...overrides });
}

const ctx = { userId: 'ci-user' };
const MAIN = 'res://scenes/main.tscn';

function trustScript(layer: EngineLayer, projectId: string, res: string, source: string): void {
  const ws = layer.godot.workspace(ctx, projectId);
  const abs = ws.resolveRes(res);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, source);
  const meta = ws.readMeta();
  meta.trustedScripts[res] = crypto.createHash('sha256').update(source).digest('hex');
  ws.writeMeta(meta);
}

d('Godot engine tools (real headless)', () => {
  const layer = layerWith();
  const call = (name: string, input: Record<string, unknown>) => layer.registry.call(name, input, ctx);

  it('reports the pinned engine version', async () => {
    const health = await layer.godot.health();
    expect(health).toMatchObject({ ok: true, engineVersion: '4.7.2.stable' });
  });

  it('builds a sample project through the tools, checks scripts, runs, exports and packages it', async () => {
    const P = 'e1-sample';
    expect((await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'E1 Sample' })).ok).toBe(true);
    expect((await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'again' })).error?.code).toBe('PROJECT_EXISTS');
    expect((await call('engine.script_from_template', { projectId: P, template: 'spinner_3d', path: 'res://scripts/spin.gd' })).ok).toBe(true);
    expect((await call('engine.project_settings_set', { projectId: P, settings: { 'physics/3d/default_gravity': 12, 'autoload/Evil': 'res://x.gd' } })).data).toMatchObject({ applied: ['physics/3d/default_gravity'], rejected: [{ key: 'autoload/Evil' }] });
    expect((await call('engine.node_add', { projectId: P, scenePath: MAIN, type: 'CSGBox3D', name: 'Floor', properties: { size: [10, 1, 10], use_collision: true } })).ok).toBe(true);
    expect((await call('engine.node_add', { projectId: P, scenePath: MAIN, type: 'MeshInstance3D', name: 'Gem', transform: { position: [0, 2, 0] }, properties: { mesh: { mesh: { kind: 'torus', inner: 0.2, outer: 0.5, material: { color: '#ffcc00' } } } } })).ok).toBe(true);
    expect((await call('engine.script_attach', { projectId: P, scenePath: MAIN, nodePath: 'Gem', scriptPath: 'res://scripts/spin.gd', vars: { degrees_per_second: [0, 90, 0] } })).ok).toBe(true);
    expect((await call('engine.node_add', { projectId: P, scenePath: MAIN, type: 'Node3D', name: 'Temp' })).ok).toBe(true);
    expect((await call('engine.node_remove', { projectId: P, scenePath: MAIN, nodePath: 'Temp' })).ok).toBe(true);
    expect((await call('engine.node_add', { projectId: P, scenePath: MAIN, type: 'HTTPRequest', name: 'Net' })).error?.code).toBe('SCHEMA');

    const tree = await call('engine.scene_tree_get', { projectId: P, scenePath: MAIN });
    expect(tree.ok).toBe(true);
    const kids = (tree.data as any).tree.children.map((c: any) => `${c.name}:${c.type}`);
    expect(kids).toEqual(['Floor:CSGBox3D', 'Gem:MeshInstance3D']);
    expect((tree.data as any).tree.children[1].script).toBe('res://scripts/spin.gd');

    const set = await call('engine.node_set_properties', { projectId: P, scenePath: MAIN, nodePath: 'Floor', properties: { size: [12, 1, 12], bogus: 1 } });
    expect(set.data).toMatchObject({ applied: ['size'], rejected: [{ key: 'bogus' }] });

    expect((await call('engine.script_check', { projectId: P })).ok).toBe(true);
    const run = await call('engine.run_headless', { projectId: P, frames: 60, fixedFps: 60 });
    expect(run.ok).toBe(true);
    expect((run.data as any).peakRssMb).toBeLessThan(400);

    const exported = await call('engine.export_web', { projectId: P, page: { title: 'E1 Sample' } });
    expect(exported.ok).toBe(true);
    const webDir = path.join(layer.godot.workspace(ctx, P).exportDir, 'web');
    expect(fs.readFileSync(path.join(webDir, 'index.html'), 'utf8')).toContain('<canvas id="canvas"');
    expect(fs.statSync(path.join(webDir, 'index.pck')).size).toBeGreaterThan(100);

    const pkg = await call('engine.project_package', { projectId: P });
    expect(pkg.ok).toBe(true);
    // The package must open in Godot: unzip and import headless.
    const unzipDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-pkg-'));
    const zipPath = path.join(layer.godot.workspace(ctx, P).dir, (pkg.data as any).artifact);
    expect(spawnSync('unzip', ['-q', zipPath, '-d', unzipDir]).status).toBe(0);
    const projectRoot = path.join(unzipDir, fs.readdirSync(unzipDir)[0]);
    const imported = spawnSync(base.godotBin!, ['--headless', '--path', projectRoot, '--import'], { encoding: 'utf8', timeout: 120000, env: { HOME: unzipDir, PATH: '/usr/bin:/bin' } });
    expect(imported.status).toBe(0);
  });

  it('script_check catches a seeded parse error with file and line', async () => {
    const P = 'e1-parse';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Parse' });
    trustScript(layer, P, 'res://scripts/broken.gd', 'extends Node3D\nfunc _ready() -> void:\n\tvar x := 1\n\tx +=\n');
    const check = await call('engine.script_check', { projectId: P });
    expect(check.ok).toBe(false);
    expect(check.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ severity: 'error', file: 'res://scripts/broken.gd', line: 4 })]));
  });

  it('run_headless catches a seeded runtime error although Godot exits 0', async () => {
    const P = 'e1-runtime';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Runtime' });
    trustScript(layer, P, 'res://scripts/crash.gd', 'extends Node3D\nfunc _ready() -> void:\n\tvar n = null\n\tn.explode()\n');
    await call('engine.script_attach', { projectId: P, scenePath: MAIN, nodePath: '.', scriptPath: 'res://scripts/crash.gd' });
    const run = await call('engine.run_headless', { projectId: P, frames: 30 });
    expect((run.data as any).exitCode).toBe(0);
    expect(run.ok).toBe(false);
    expect(run.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ severity: 'error', file: 'res://scripts/crash.gd', line: 4 })]));
  });

  it('engine.test_run fails its "no errors" assertion on a runtime error that exits 0 (E2)', async () => {
    const P = 'e2-runtime';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Runtime E2' });
    trustScript(layer, P, 'res://scripts/crash.gd', 'extends Node3D\nfunc _ready() -> void:\n\tvar n = null\n\tn.explode()\n');
    await call('engine.script_attach', { projectId: P, scenePath: MAIN, nodePath: '.', scriptPath: 'res://scripts/crash.gd' });
    const run = await call('engine.test_run', { projectId: P, frames: 30, selfTest: false, assertions: { expectMarkers: [], forbidMarkers: [] } });
    expect(run.ok).toBe(false);
    expect(run.error?.code).toBe('TEST_FAILED');
    expect((run.data as any).exitCode).toBe(0);
    expect((run.data as any).checks).toEqual(expect.arrayContaining([{ name: 'exit', ok: true, detail: 'exit 0' }, expect.objectContaining({ name: 'errors', ok: false })]));
  });

  it('kills a run that exceeds its timeout', async () => {
    const P = 'e1-timeout';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Loop' });
    trustScript(layer, P, 'res://scripts/loop.gd', 'extends Node3D\nfunc _ready() -> void:\n\twhile true:\n\t\tpass\n');
    await call('engine.script_attach', { projectId: P, scenePath: MAIN, nodePath: '.', scriptPath: 'res://scripts/loop.gd' });
    const run = await call('engine.run_headless', { projectId: P, frames: 30, timeoutMs: 3000 });
    expect(run.ok).toBe(false);
    expect((run.data as any).timedOut).toBe(true);
    expect((run.data as any).durationMs).toBeLessThan(15000);
  });

  it('refuses model-authored scripts while GODOT_ALLOW_MODEL_SCRIPTS is off', async () => {
    const P = 'e1-noscripts';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'No scripts' });
    const write = await call('engine.script_write', { projectId: P, path: 'res://scripts/mine.gd', source: 'extends Node3D\n' });
    expect(write.error?.code).toBe('MODEL_SCRIPTS_DISABLED');
  });
});

d('model-authored GDScript behind GODOT_ALLOW_MODEL_SCRIPTS', () => {
  const layer = layerWith({ allowModelScripts: true, sandbox: 'auto' });
  const call = (name: string, input: Record<string, unknown>) => layer.registry.call(name, input, ctx);
  const bwrap = probeBwrap(true);

  it('rejects policy violations before saving', async () => {
    const P = 'ms-policy';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Policy' });
    const res = await call('engine.script_write', { projectId: P, path: 'res://scripts/evil.gd', source: 'extends Node\nfunc _ready():\n\tOS.execute("id", [])\n' });
    expect(res.error?.code).toBe('SCRIPT_POLICY');
    expect(fs.existsSync(layer.godot.workspace(ctx, P).resolveRes('res://scripts/evil.gd'))).toBe(false);
  });

  (bwrap.ok ? it : it.skip)('runs model scripts inside bwrap: no writes outside the job dir', async () => {
    const P = 'ms-bwrap';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Sandboxed' });
    const ok = await call('engine.script_write', { projectId: P, path: 'res://scripts/hello.gd', source: 'extends Node3D\nfunc _ready() -> void:\n\tprint("SINA_MODEL_SCRIPT_RAN")\n' });
    expect(ok.ok).toBe(true);
    await call('engine.script_attach', { projectId: P, scenePath: MAIN, nodePath: '.', scriptPath: 'res://scripts/hello.gd' });
    const run = await call('engine.run_headless', { projectId: P, frames: 10 });
    expect(run.ok).toBe(true);
    expect((run.data as any).sandbox).toBe('bwrap');
    expect((run.data as any).markers).toContain('SINA_MODEL_SCRIPT_RAN');

    // A script that slipped past the lint still cannot write to the host /tmp.
    const marker = path.join(os.tmpdir(), `sina-escape-${Date.now()}`);
    const ws = layer.godot.workspace(ctx, P);
    fs.writeFileSync(ws.resolveRes('res://scripts/hello.gd'), `extends Node3D\nfunc _ready() -> void:\n\tvar f = FileAccess.open("${marker}", FileAccess.WRITE)\n\tprint("SINA_ESCAPE_OPEN=", f != null)\n`);
    const escape = await call('engine.run_headless', { projectId: P, frames: 10 });
    expect((escape.data as any).sandbox).toBe('bwrap');
    expect(fs.existsSync(marker)).toBe(false);
  });

  (bwrap.ok ? it.skip : it)('fails closed when bwrap isolation is unavailable', async () => {
    const P = 'ms-closed';
    await call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Closed' });
    const res = await call('engine.script_write', { projectId: P, path: 'res://scripts/hello.gd', source: 'extends Node3D\n' });
    expect(res.error?.code).toBe('ISOLATION_UNAVAILABLE');
  });
});

d('one prompt → Godot project → web export (E2E)', () => {
  it('builds a playable web game from a single prompt with no LLM available', async () => {
    const layer = layerWith();
    const stages: string[] = [];
    const output = await runGodotGameJob({
      jobId: 'e2e-job-1', userId: 'ci-user', input: { prompt: 'A neon cyber city where I collect 12 data chips before time runs out' },
      providers: [], router: new Router(), report: (_p, stage) => { stages.push(stage); }, layer,
    });
    expect(output.metadata.engine).toBe('godot4');
    expect(output.metadata.engineVersion).toBe('4.7.2.stable');
    expect(output.metadata.selfTest.passed).toBe(true);
    expect(output.metadata.selfTest.markers).toContain('SINA_AUTOTEST_PASS collected=12 total=12');
    expect(output.metadata.files['res://scenes/main.tscn']).toContain('type="CharacterBody3D"');
    expect(stages).toEqual(expect.arrayContaining(['planning_game', 'running_headless_self_test', 'exporting_web_build']));
    const webDir = path.join(layer.godot.workspace({ userId: 'ci-user' }, 'e2e-job-1').exportDir, 'web');
    const html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
    expect(html).toContain('<script src="godot.js"></script>');
    expect(html).toContain('Neon Cyber City Run');
    expect(fs.existsSync(path.join(webDir, 'index.pck'))).toBe(true);
    if (layer.config.webDir) expect(fs.existsSync(path.join(layer.config.webDir, 'godot.wasm'))).toBe(true);
    // Report sizes/RAM for the PR (visible in CI logs).
    // eslint-disable-next-line no-console
    console.log('[E2E] godot one-prompt build', JSON.stringify({ timings: output.metadata.timings, selfTestRssMb: output.metadata.selfTest.peakRssMb, exportCheck: output.metadata.exportCheck, ownBytes: output.metadata.artifact.ownBytes }));
  });

  it('restores a wiped export from stored project files (no LLM)', async () => {
    const layer = layerWith();
    const builder = new GodotGameBuilder(layer);
    const built = await builder.build({ jobId: 'e2e-job-2', userId: 'ci-user', input: { prompt: 'A snowy winter garden with 5 crystals', engine: 'auto', language: 'auto' } });
    const ws = layer.godot.workspace({ userId: 'ci-user' }, 'e2e-job-2');
    ws.remove();
    const dir = await new GodotGameBuilder(layer).restoreExport({ jobId: 'e2e-job-2', userId: 'ci-user', projectFiles: built.projectFiles, title: built.plan.title });
    expect(fs.existsSync(path.join(dir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'index.pck'))).toBe(true);
  });

  (base.webTemplateZip ? it : it.skip)('also exports through the official editor exporter (ENGINE_EXPORT_MODE=editor)', async () => {
    const layer = layerWith({ exportMode: 'editor' });
    const P = 'editor-export';
    await layer.registry.call('engine.project_create', { projectId: P, template: 'empty_3d', name: 'Editor Export' }, ctx);
    const exported = await layer.registry.call('engine.export_web', { projectId: P }, ctx);
    expect(exported.ok).toBe(true);
    expect(fs.existsSync(path.join(layer.godot.workspace(ctx, P).exportDir, 'web', 'index.pck'))).toBe(true);
    // eslint-disable-next-line no-console
    console.log('[E2E] editor exporter peak RSS MB', (exported.data as any).exportPeakRssMb);
  });
});

d('Phase 1 genres: one prompt → 2D/3D game → self-test → web export (E2E)', () => {
  const layer = layerWith();
  // Every registered genre's own samples (English + Persian), plus a few extra prompts.
  const cases = ([
    ...GENRE_REGISTRY.flatMap((g) => [
      [`reg-${g.id.replace(/_/g, '-')}`, g.samples.en, g.id],
      [`reg-${g.id.replace(/_/g, '-')}-fa`, g.samples.fa, g.id],
    ] as Array<[string, string, string]>),
    ['p1-fa-platformer', 'یک بازی پلتفرمر در جنگل با ۸ دانه', 'platformer2d'],
    ['p1-fa-runner', 'یک بازی دونده در کویر', 'runner2d'],
    ['e2-fa-runner3d', 'یک بازی دونده سه بعدی سخت در برف', 'runner3d'],
  ] as Array<[string, string, string]>).filter((c, i, all) => all.findIndex((o) => o[1] === c[1]) === i);

  it.each(cases)('%s builds, proves itself winnable headless and exports', async (jobId, prompt, genre) => {
    const output = await runGodotGameJob({ jobId, userId: 'ci-user', input: { prompt }, providers: [], router: new Router(), report: () => undefined, layer });
    const meta = output.metadata;
    expect(meta.genre).toBe(genre);
    expect(meta.selfTest.passed).toBe(true);
    expect(meta.selfTest.markers.some((m: string) => m.startsWith(genreDefinition(genre as GameGenre).passMarker))).toBe(true);
    const fa = /[\u0600-\u06FF]/.test(prompt);
    expect(meta.selfTest.markers).toContain(`SINA_HUD_READY font=true rtl=${fa}`);
    // Phase 2: builds of the soak-gated genres are also soak-tested on their exported pack; newer genres report it skipped.
    expect(meta.soak.clean).toBe(true);
    if (genreDefinition(genre as GameGenre).templates.includes('soak_probe')) {
      expect(meta.soak.skipped).toBeUndefined();
      expect(meta.buildScore).toMatchObject({ builds: true, soakClean: true });
    } else {
      expect(meta.soak.skipped).toMatch(/no soak probe/);
      expect(meta.buildScore).toMatchObject({ builds: true, soakClean: false, soakSkipped: true });
    }
    expect(meta.files['res://sina_assets.json']).toContain('OFL-1.1');
    if (['platformer2d', 'runner2d', 'topdown_shooter2d'].includes(genre)) expect(meta.files['res://scenes/main.tscn']).toContain('type="CharacterBody2D"');
    if (genreDefinition(genre as GameGenre).orientation === 'portrait') expect(meta.files['res://project.godot']).toContain('viewport_height=1280');
    if (genre === 'runner3d') {
      expect(meta.files['res://scripts/runner_player_3d.gd']).toBeDefined();
      expect(meta.layout.rows).toBeGreaterThan(5);
      expect(meta.selfTest.checks.every((c: { ok: boolean }) => c.ok)).toBe(true);
    }
    if (fa) expect(meta.files['res://scenes/main.tscn']).toContain(meta.plan.winText);
    const ws = layer.godot.workspace({ userId: 'ci-user' }, jobId);
    const html = fs.readFileSync(path.join(ws.exportDir, 'web', 'index.html'), 'utf8');
    expect(html).toContain(fa ? 'dir="rtl"' : 'dir="ltr"');
    // Own-file budget without the procedural media layer (sound, music, sprites; ~0.45 MB, see GAME_MEDIA.md), which has its own budget.
    expect(fs.statSync(path.join(ws.exportDir, 'web', 'index.pck')).size - meta.media.totalBytes).toBeLessThan((['arena3d', 'runner3d'].includes(genre) ? 2200 : 400) * 1024); // pro 3D look ships its CC0 library slice (models, textures, sky)
    expect(meta.media.totalBytes).toBeLessThan(700 * 1024);
    expect(meta.exportCheck.peakRssMb).toBeLessThan(400);
    // eslint-disable-next-line no-console
    console.log(`[E2E] ${jobId}`, JSON.stringify({ markers: meta.selfTest.markers.filter((m: string) => /AUTOTEST/.test(m)), layout: meta.layout, timings: meta.timings, ownBytes: meta.artifact.ownBytes, rssMb: meta.selfTest.peakRssMb }));
  });

  it('restores a Persian 2D game (font re-copied from the pinned library) and packages the font with its licence', async () => {
    const builder = new GodotGameBuilder(layer);
    const built = await builder.build({ jobId: 'p1-restore', userId: 'ci-user', input: { prompt: 'یک بازی دونده در جنگل', engine: 'auto', language: 'auto' } });
    const ws = layer.godot.workspace({ userId: 'ci-user' }, 'p1-restore');
    const zipPath = path.join(ws.exportDir, 'project.zip');
    const list = spawnSync('unzip', ['-l', zipPath], { encoding: 'utf8' }).stdout;
    expect(list).toContain('fonts/Vazirmatn-Bold.ttf');
    expect(list).toContain('fonts/Vazirmatn-OFL.txt');
    expect(Object.keys(built.projectFiles)).not.toContain('res://fonts/Vazirmatn-Bold.ttf');
    ws.remove();
    const dir = await new GodotGameBuilder(layer).restoreExport({
      jobId: 'p1-restore', userId: 'ci-user', projectFiles: built.projectFiles, title: built.plan.title, language: 'fa', genre: built.plan.genre,
    });
    expect(fs.existsSync(path.join(dir, 'index.pck'))).toBe(true);
    expect(fs.existsSync(ws.resolveRes('res://fonts/Vazirmatn-Bold.ttf'))).toBe(true);
    const boot = spawnSync(base.godotBin!, ['--headless', '--main-pack', path.join(dir, 'index.pck'), '--quit-after', '20'], { encoding: 'utf8', timeout: 60000, env: { HOME: ws.homeDir, PATH: '/usr/bin:/bin' } });
    expect(boot.stdout).toContain('SINA_HUD_READY font=true rtl=true');
  });

  it('still restores an E1 game whose stored game_manager.gd is the retired template', async () => {
    const built = await new GodotGameBuilder(layer).build({ jobId: 'p1-legacy', userId: 'ci-user', input: { prompt: 'A forest with 5 seeds', engine: 'auto', language: 'auto' } });
    const legacy = fs.readFileSync(path.resolve(__dirname, '../../tools/godot-engine-runner/vetted-legacy/game_manager.e1.gd'), 'utf8');
    const files: Record<string, string> = { ...built.projectFiles, 'res://scripts/game_manager.gd': legacy };
    delete files['res://sina_assets.json'];
    layer.godot.workspace({ userId: 'ci-user' }, 'p1-legacy').remove();
    const dir = await new GodotGameBuilder(layer).restoreExport({ jobId: 'p1-legacy', userId: 'ci-user', projectFiles: files, title: built.plan.title });
    expect(fs.existsSync(path.join(dir, 'index.pck'))).toBe(true);
  });

  it('runner3d obstacles really stop the hero: a row with every lane blocked fails the self-test (E2)', async () => {
    const P = 'e2-blocked';
    const tool = async (name: string, input: Record<string, unknown>) => {
      const r = await layer.registry.call(name, { projectId: P, ...input }, ctx);
      expect(r.ok).toBe(true);
      return r;
    };
    await tool('engine.project_create', { template: 'empty_3d', name: 'Blocked' });
    for (const id of ['runner_player_3d', 'runner_obstacle', 'runner_manager']) await tool('engine.script_from_template', { template: id, path: `res://scripts/${id}.gd` });
    const node = (parentPath: string, type: string, name: string, extra: Record<string, unknown> = {}) => tool('engine.node_add', { scenePath: MAIN, parentPath, type, name, ...extra });
    await node('.', 'Node3D', 'Player');
    await tool('engine.script_attach', { scenePath: MAIN, nodePath: 'Player', scriptPath: 'res://scripts/runner_player_3d.gd' });
    for (const [i, x] of [-2, 0, 2].entries()) {
      await node('.', 'CSGBox3D', `Wall${i}`, { properties: { size: [1.7, 1.9, 0.6] }, transform: { position: [x, 0.95, -30] } });
      await tool('engine.script_attach', { scenePath: MAIN, nodePath: `Wall${i}`, scriptPath: 'res://scripts/runner_obstacle.gd', vars: { kind: 'block' } });
    }
    await node('.', 'Node', 'Game');
    await tool('engine.script_attach', { scenePath: MAIN, nodePath: 'Game', scriptPath: 'res://scripts/runner_manager.gd', vars: { player_path: { nodePath: '../Player' }, finish_z: -60 } });
    const run = await layer.registry.call('engine.test_run', { projectId: P, frames: 900, assertions: { expectMarkers: ['SINA_AUTOTEST_PASS'] } }, ctx);
    expect(run.ok).toBe(false);
    expect((run.data as any).markers).toEqual(expect.arrayContaining([expect.stringMatching(/^SINA_AUTOTEST_FAIL genre=runner3d crash kind=block distance=(29|30)/)]));
    expect((run.data as any).checks).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'errors', ok: true }), expect.objectContaining({ name: 'forbid SINA_AUTOTEST_FAIL', ok: false })]));
  });

  it('refuses to pack a font that is not the pinned library file', async () => {
    const P = 'p1-badfont';
    await layer.registry.call('engine.project_create', { projectId: P, template: 'empty_2d', name: 'Bad font' }, ctx);
    expect((await layer.registry.call('engine.asset_from_library', { projectId: P, asset: 'font_vazirmatn' }, ctx)).ok).toBe(true);
    fs.appendFileSync(layer.godot.workspace(ctx, P).resolveRes('res://fonts/Vazirmatn-Bold.ttf'), 'x');
    const exported = await layer.registry.call('engine.export_web', { projectId: P }, ctx);
    expect(exported.error?.code).toBe('ASSET_NOT_VETTED');
  });
});

