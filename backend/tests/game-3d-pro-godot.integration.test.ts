/**
 * Pro 3D look, real Godot 4.7.2 headless E2E: arena3d and runner3d (EN + FA) are built with the CC0
 * library (sky, PBR, animated hero, models, particles, Kenney sound effects) through every gate
 * (self-test, web pack + boot check, soak). The pack must carry the library files, a wiped export must
 * restore from the stored text files (library files placed again by catalog id), the plan's own look
 * picks must reach the project, and `style: 'classic'` must still build the primitive scene.
 * Runs only when GODOT_BIN (or GODOT_HOME) points at the pinned binary.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createEngineLayer, EngineLayer } from '../src/engine';
import { loadEngineConfig } from '../src/engine/config';
import { LIBRARY3D } from '../src/engine/catalog/library3d';
import { GodotGameBuilder } from '../src/game/godot/GodotGameBuilder';
import { heuristicPlan } from '../src/game/godot/gamePlan';
import { runGodotGameJob } from '../src/game/godot/runner';
import { Router } from '../src/routing/Router';

const base = loadEngineConfig();
const enabled = !!(process.env.GODOT_BIN || process.env.GODOT_HOME) && !!base.godotBin;
const d = enabled ? describe : describe.skip;
jest.setTimeout(300000);

const layer: EngineLayer | null = enabled ? createEngineLayer({ ...base, workRoot: fs.mkdtempSync(path.join(os.tmpdir(), 'sina-3dpro-it-')) }) : null;
const user = 'ci-user';
const common = () => ({ userId: user, providers: [], router: new Router(), report: () => undefined, layer: layer! });
const projectDir = (jobId: string): string => layer!.godot.workspace({ userId: user }, jobId).projectDir;
const webDir = (jobId: string): string => path.join(layer!.godot.workspace({ userId: user }, jobId).exportDir, 'web');
const metrics: Record<string, unknown> = {};

d('pro 3D look (real headless Godot)', () => {
  it.each([
    ['pro-arena-en', 'collect 8 stars in a 3D space arena', 'arena3d', 'collected=8'],
    ['pro-arena-fa', 'یک بازی سه بعدی در جنگل که ۱۰ دانه جمع کنم', 'arena3d', 'collected=10'],
    ['pro-runner-en', 'a 3D lane runner in a neon city like subway surfers', 'runner3d', 'genre=runner3d'],
    ['pro-runner-fa', 'یک بازی دونده سه بعدی در کویر', 'runner3d', 'genre=runner3d'],
  ])('%s builds with the CC0 library and passes every gate', async (jobId, prompt, genre, pass) => {
    const started = Date.now();
    const output = await runGodotGameJob({ ...common(), jobId, input: { prompt, genre } });
    const meta: any = output.metadata;
    expect(meta.genre).toBe(genre);
    const markers: string[] = meta.selfTest.markers;
    expect(markers.find((m) => m.startsWith('SINA_AUTOTEST_PASS'))).toContain(pass);
    expect(markers.some((m) => /^SINA_PRO3D_WORLD sky=true ground=[1-9]\d* wall=[1-9]/.test(m))).toBe(true);
    expect(markers.some((m) => /^SINA_PRO3D_MODEL slot=hero anims=([1-9]\d*)/.test(m))).toBe(true);
    expect(markers).toEqual(expect.arrayContaining(['SINA_PRO3D_FX_READY sfx=true', 'SINA_PRO3D_FX pickup']));
    expect(meta.layout).toMatchObject({ look: 'pro' });
    expect(LIBRARY3D[meta.layout.lookHero as keyof typeof LIBRARY3D].kind).toBe('character');
    expect(meta.soak).toMatchObject({ clean: true, stalls: 0, errors: [] });
    expect(meta.soak.peakRssMb).toBeLessThan(512);
    // The library files are in the project, recorded in the slot manifest, and packed into the web build.
    const dir = projectDir(jobId);
    for (const f of ['sky.jpg', 'ground_albedo.jpg', 'wall_normal.jpg', 'hero.glb', 'pickup.glb', 'obstacle_a.glb', 'prop_d.glb', 'sfx_pickup.ogg']) {
      expect(fs.existsSync(path.join(dir, 'assets3d', f))).toBe(true);
    }
    const slots = JSON.parse(fs.readFileSync(path.join(dir, 'assets3d/sina_assets3d.json'), 'utf8')).slots;
    expect(slots.hero.asset).toBe(meta.layout.lookHero);
    expect(slots.hero.license).toBe('CC0-1.0');
    const pck = fs.statSync(path.join(webDir(jobId), 'index.pck')).size;
    expect(pck).toBeGreaterThan(900 * 1024);
    expect(pck).toBeLessThan(6 * 1024 * 1024);
    // Stored job files stay text-only (binaries are placed again from the catalog on restore).
    expect(Object.keys(output.metadata.files).some((f) => /\.(glb|jpg|ogg)$/.test(f))).toBe(false);
    metrics[jobId] = { ms: Date.now() - started, pckBytes: pck, selfTestRssMb: meta.selfTest.peakRssMb, exportRssMb: meta.exportCheck?.peakRssMb, soakRssMb: meta.soak.peakRssMb, timings: meta.timings };
  });

  it('restores a wiped pro export from the stored text files (library assets placed again by catalog id)', async () => {
    const builder = new GodotGameBuilder(layer!);
    const built = await builder.build({ jobId: 'pro-restore', userId: user, input: { prompt: 'a 3D forest adventure where I collect 6 seeds', engine: 'auto', language: 'auto', genre: 'arena3d' } });
    const before = fs.statSync(path.join(webDir('pro-restore'), 'index.pck')).size;
    layer!.godot.workspace({ userId: user }, 'pro-restore').remove();
    const dir = await new GodotGameBuilder(layer!).restoreExport({ jobId: 'pro-restore', userId: user, projectFiles: built.projectFiles, title: built.plan.title, genre: 'arena3d' });
    expect(fs.existsSync(path.join(projectDir('pro-restore'), 'assets3d/hero.glb'))).toBe(true);
    expect(Math.abs(fs.statSync(path.join(dir, 'index.pck')).size - before)).toBeLessThan(4096);
  });

  it('uses the plan\'s own look picks, and style "classic" keeps the primitive scene', async () => {
    const plan = { ...heuristicPlan('collect 6 stars in a 3D space arena', 'en', 'arena3d'), look: { style: 'pro' as const, sky: 'sky_day' as const, hero: 'char_oozi' as const, pickup: 'heart' as const } };
    const picked = await new GodotGameBuilder(layer!).build({ jobId: 'pro-picked', userId: user, input: { prompt: 'x x x', engine: 'auto', language: 'en' }, planOverride: { plan, source: 'edit' } });
    expect(picked.layout).toMatchObject({ look: 'pro', lookSky: 'sky_day', lookHero: 'char_oozi', lookPickup: 'heart' });
    const classicPlan = { ...plan, look: { style: 'classic' as const } };
    const classic = await new GodotGameBuilder(layer!).build({ jobId: 'pro-classic', userId: user, input: { prompt: 'x x x', engine: 'auto', language: 'en' }, planOverride: { plan: classicPlan, source: 'edit' } });
    expect(classic.layout.look).toBeUndefined();
    expect(classic.selfTest.markers.some((m: string) => m.startsWith('SINA_PRO3D'))).toBe(false);
    expect(fs.existsSync(path.join(projectDir('pro-classic'), 'assets3d'))).toBe(false);
    // eslint-disable-next-line no-console
    console.log('[3D-PRO] metrics', JSON.stringify(metrics));
  });
});
