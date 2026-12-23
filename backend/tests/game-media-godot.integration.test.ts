/**
 * Procedural media layer on real headless Godot (pinned 4.7.2): one-prompt
 * builds get SINA-generated sound effects, a looping music track and (2D)
 * pixel-art sprites; the files are packed into the web export and referenced
 * by the manifest the vetted sina_media.gd reads; the self-test proves the
 * sounds fire on game events; `media.enabled=false` leaves a silent game;
 * a restore regenerates byte-identical media; an edit keeps the parent's media.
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
import { MEDIA_MANIFEST_RES, SFX_KINDS } from '../src/game/media';
import { Router } from '../src/routing/Router';

const base = loadEngineConfig();
const enabled = !!(process.env.GODOT_BIN || process.env.GODOT_HOME) && !!base.godotBin;
const d = enabled ? describe : describe.skip;
jest.setTimeout(300000);

const USER = 'ci-media';
const layer: EngineLayer | null = enabled ? createEngineLayer({ ...base, workRoot: fs.mkdtempSync(path.join(os.tmpdir(), 'sina-media-it-')) }) : null;
const jobs = new Map<string, StoredGameJob>();
const common = () => ({ userId: USER, providers: [], router: new Router(), report: () => undefined, layer: layer! });
const sha = (data: Buffer): string => crypto.createHash('sha256').update(data).digest('hex');

async function build(jobId: string, input: Record<string, unknown>) {
  const output = await runGodotGameJob({ ...common(), jobId, input });
  jobs.set(jobId, { userId: USER, status: 'completed', output });
  return output.metadata;
}

function project(jobId: string) {
  return layer!.godot.workspace({ userId: USER }, jobId);
}

d('procedural media in real Godot builds', () => {
  it.each([
    ['media-platformer', 'A mario style platformer in a forest with 10 seeds', 'platformer2d', ['player', 'pickup', 'tile_top', 'tile_fill', 'spikes', 'crate'], ['jump', 'pickup', 'win']],
    ['media-shooter', 'A top-down space shooter with alien waves', 'topdown_shooter2d', ['player_top', 'enemy', 'wall', 'crate'], ['shoot', 'explosion', 'win']],
  ])('%s: sfx + music + sprites generated, packed, referenced and fired by gameplay', async (jobId, prompt, genre, sprites, fired) => {
    const meta = await build(jobId, { prompt });
    expect(meta.genre).toBe(genre);
    expect(meta.soak.clean).toBe(true);
    expect(meta.media.enabled).toBe(true);
    expect(meta.media.music.seconds).toBeGreaterThan(10);
    const names = meta.media.files.map((f: { name: string }) => f.name);
    expect(names).toEqual(expect.arrayContaining([...SFX_KINDS, 'loop', ...sprites]));

    // Files on disk match the manifest and the hashes the adapter recorded (the only binaries the packer accepts).
    const ws = project(jobId);
    const manifest = JSON.parse(fs.readFileSync(ws.resolveRes(MEDIA_MANIFEST_RES), 'utf8'));
    const generated = ws.readMeta().generatedMedia || {};
    for (const f of meta.media.files) {
      const data = fs.readFileSync(ws.resolveRes(f.path));
      expect(sha(data)).toBe(manifest.files[f.path].sha256);
      expect(generated[f.path]).toBe(manifest.files[f.path].sha256);
    }
    expect(Object.values(manifest.sfx)).toHaveLength(SFX_KINDS.length);
    expect(manifest.music.res).toBe('res://media/music/loop.wav');
    expect(Object.keys(manifest.sprites).sort()).toEqual([...sprites].sort());
    // The manifest and the Media node travel with the stored project files.
    expect(meta.files[MEDIA_MANIFEST_RES]).toBeDefined();
    expect(meta.files['res://scenes/main.tscn']).toMatch(/name="Media"/);
    expect(meta.files['res://scripts/sina_media.gd']).toBeDefined();

    // The web pack ships every media file (paths are listed in the pck directory) and grew by their size.
    const pck = fs.readFileSync(path.join(ws.exportDir, 'web', 'index.pck'));
    for (const f of meta.media.files) expect(pck.includes(Buffer.from(f.path.replace('res://', '')))).toBe(true);
    expect(pck.length).toBeGreaterThan(meta.media.totalBytes);

    // Headless self-test: media loaded, and the gameplay events played their sounds.
    const markers: string[] = meta.selfTest.markers;
    expect(markers).toContain(`SINA_MEDIA_READY sfx=${SFX_KINDS.length} music=true sprites=${sprites.length}`);
    for (const s of fired) expect(markers).toContain(`SINA_MEDIA_SFX ${s}`);
  });

  it('honours the media section: explicit seed and mood, music off', async () => {
    const meta = await build('media-custom', { prompt: 'An endless runner in the desert, jump over cactus', media: { seed: 'sina-custom-1', mood: 'spooky', music: false, sfxVolume: 0.5 } });
    expect(meta.media).toMatchObject({ enabled: true, seed: 'sina-custom-1', mood: 'spooky', music: null });
    expect(meta.media.files.some((f: { kind: string }) => f.kind === 'music')).toBe(false);
    const manifest = JSON.parse(meta.files[MEDIA_MANIFEST_RES]);
    expect(manifest.volumes.sfx).toBe(0.5);
    expect(meta.selfTest.markers.find((m: string) => m.startsWith('SINA_MEDIA_READY'))).toMatch(/music=false sprites=6/);
  });

  it('media.enabled=false builds the silent game with drawn shapes (no media files, no Media node)', async () => {
    const meta = await build('media-off', { prompt: 'collect 8 stars in a 3D space arena', media: { enabled: false } });
    expect(meta.media.enabled).toBe(false);
    expect(meta.files[MEDIA_MANIFEST_RES]).toBeUndefined();
    expect(meta.files['res://scenes/main.tscn']).not.toMatch(/name="Media"/);
    expect(meta.selfTest.markers.some((m: string) => m.startsWith('SINA_MEDIA'))).toBe(false);
    expect(fs.existsSync(project('media-off').resolveRes('res://media'))).toBe(false);
  });

  it('3D arena keeps its meshes and gets sound', async () => {
    const meta = await build('media-arena', { prompt: 'A neon cyber city where I collect 12 data chips before time runs out' });
    expect(meta.genre).toBe('arena3d');
    expect(meta.media.files.filter((f: { kind: string }) => f.kind === 'sprite')).toHaveLength(0);
    // Pro 3D games play their effects through pro_fx_3d (Kenney CC0); the procedural layer only keeps the music.
    expect(meta.selfTest.markers).toEqual(expect.arrayContaining(['SINA_PRO3D_FX pickup', 'SINA_PRO3D_FX win']));
  });

  it('restoring a wiped export regenerates byte-identical media from the stored manifest', async () => {
    const meta = jobs.get('media-platformer')!.output!.metadata!;
    const before = JSON.parse(meta.files[MEDIA_MANIFEST_RES]).files as Record<string, { sha256: string }>;
    project('media-platformer').remove();
    const web = await new GodotGameBuilder(layer!).restoreExport({
      jobId: 'media-platformer', userId: USER, projectFiles: meta.files, title: meta.title, language: meta.language, genre: meta.genre,
    });
    expect(fs.existsSync(path.join(web, 'index.pck'))).toBe(true);
    const ws = project('media-platformer');
    for (const [res, file] of Object.entries(before)) expect(sha(fs.readFileSync(ws.resolveRes(res)))).toBe(file.sha256);
  });

  it('an edit keeps the parent game\'s sounds, music and art', async () => {
    const parent = jobs.get('media-shooter')!;
    const output = await runGodotGameEditJob({
      ...common(), jobId: 'media-shooter-v2', input: { parentJobId: 'media-shooter', prompt: 'make it harder', rootJobId: 'media-shooter' },
      loadJob: async (id) => jobs.get(id) || null,
    });
    const before = JSON.parse(parent.output!.metadata!.files[MEDIA_MANIFEST_RES]);
    const after = JSON.parse(output.metadata.files[MEDIA_MANIFEST_RES]);
    expect(output.metadata.media.seed).toBe(parent.output!.metadata!.media.seed);
    expect(after.files).toEqual(before.files);
  });
});
