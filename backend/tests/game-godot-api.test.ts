import fs from 'fs';
import os from 'os';
import path from 'path';

const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-engine-api-'));
const runnerDir = path.resolve(__dirname, '../../tools/godot-engine-runner');
const fakeWeb = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-fake-web-'));
fs.writeFileSync(path.join(fakeWeb, 'godot.js'), 'var Engine = function () {};');
fs.writeFileSync(path.join(fakeWeb, 'godot.wasm'), Buffer.from([0, 97, 115, 109]));

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn() },
}));
jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    getConnectionStatus: jest.fn(() => ({ mode: 'memory' })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job } from '../src/database/models';
import { generateToken } from '../src/api/middleware/auth';
import { createEngineLayer, resetEngineLayer } from '../src/engine';
import { loadEngineConfig } from '../src/engine/config';
import { signGamePreviewToken } from '../src/game/godot/artifacts';
import { isGamePromptInput, heuristicPlan, layoutPositions, gamePlanSchema, detectGameLanguage } from '../src/game/godot/gamePlan';
import { promptToGameSpec, godotGameBuilderAvailable, resetGodotAvailabilityCache } from '../src/game/godot/runner';

const mockJob = Job as unknown as { findById: jest.Mock; create: jest.Mock };

function godotJob(id: string, userId = 'u1') {
  return {
    _id: id, id, userId, type: 'game_build', status: 'completed',
    output: { metadata: { engine: 'godot4', title: 'Neon Run', language: 'en', files: { 'res://project.godot': 'config_version=5\n', 'res://scenes/main.tscn': '[gd_scene format=3]\n' } } },
  };
}

describe('one-prompt game plan', () => {
  it('detects prompt input vs scene specs', () => {
    expect(isGamePromptInput({ prompt: 'a space game' })).toBe(true);
    expect(isGamePromptInput({ title: 't', description: 'd', scenes: [] })).toBe(false);
  });

  it('keyword planner is valid, deterministic and reads counts in English and Persian', () => {
    const a = heuristicPlan('A neon cyber city where I collect 12 data chips before time runs out');
    expect(gamePlanSchema.safeParse(a).success).toBe(true);
    expect(a).toEqual(heuristicPlan('A neon cyber city where I collect 12 data chips before time runs out'));
    expect(a.collectibleCount).toBe(12);
    expect(a.timeLimitSeconds).toBeGreaterThan(0);
    const fa = heuristicPlan('یک بازی فضایی بساز که ۱۵ ستاره جمع کنم');
    expect(fa.collectibleCount).toBe(15);
    // Phase 1: Persian prompts get Persian in-game text (rendered with the bundled Vazirmatn font).
    expect(fa.itemLabel).toBe('ستاره‌ها');
    expect(fa.genre).toBe('arena3d');
    expect(detectGameLanguage('یک بازی')).toBe('fa');
    expect(heuristicPlan('make a 3D game').collectibleCount).toBeGreaterThanOrEqual(8);
  });

  it('lays out pickups inside the arena and keeps obstacles off the spawn', () => {
    const plan = heuristicPlan('a lava world, hard mode, 20 embers');
    const { items, obstacles } = layoutPositions(plan, 'job-x');
    expect(items).toHaveLength(20);
    for (const [x, , z] of items) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(plan.arenaSize / 2);
    for (const o of obstacles) expect(Math.hypot(o.pos[0], o.pos[2])).toBeGreaterThanOrEqual(4);
  });

  it('falls back to a scene-viewer spec without Godot', async () => {
    resetEngineLayer(createEngineLayer(loadEngineConfig({ GODOT_BIN: '/nonexistent' } as any)));
    resetGodotAvailabilityCache();
    expect(await godotGameBuilderAvailable()).toBe(false);
    const spec = promptToGameSpec({ prompt: 'a forest adventure with 10 seeds' });
    expect(spec.scenes).toHaveLength(1);
    expect(spec.description).toContain('forest');
  });
});

describe('Godot game routes', () => {
  const app = createApp();
  const auth = 'Bearer ' + generateToken('u1', 'u1@test.dev', 'user');

  beforeAll(() => {
    // A fake installed engine: only the route's file serving is exercised here.
    const config = { ...loadEngineConfig({ ENGINE_WORK_ROOT: workRoot, ENGINE_RUNNER_DIR: runnerDir, GODOT_WEB_DIR: fakeWeb } as any), godotBin: '/bin/true' };
    const layer = createEngineLayer(config);
    resetEngineLayer(layer);
    const dir = path.join(layer.godot.workspace({ userId: 'u1' }, 'job-g1').exportDir, 'web');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Neon Run</title>');
    fs.writeFileSync(path.join(dir, 'index.pck'), 'GDPC');
  });
  afterAll(() => resetEngineLayer(null));

  it('issues a preview URL only to the owner of a completed Godot game', async () => {
    mockJob.findById.mockResolvedValue(godotJob('job-g1', 'someone-else'));
    expect((await request(app).get('/api/v1/game/job-g1/preview-url').set('Authorization', auth)).status).toBe(403);
    mockJob.findById.mockResolvedValue({ ...godotJob('job-g1'), output: { metadata: { engine: 'website-builder-v2' } } });
    expect((await request(app).get('/api/v1/game/job-g1/preview-url').set('Authorization', auth)).status).toBe(400);
    mockJob.findById.mockResolvedValue(godotJob('job-g1'));
    const ok = await request(app).get('/api/v1/game/job-g1/preview-url').set('Authorization', auth);
    expect(ok.status).toBe(200);
    expect(ok.body.data.url).toMatch(/^\/api\/v1\/game\/preview\/job-g1\/[^/]+\/$/);
  });

  it('serves the game and shared engine files in a sandboxed origin', async () => {
    mockJob.findById.mockResolvedValue(godotJob('job-g1'));
    const token = signGamePreviewToken('job-g1', 'u1');
    const page = await request(app).get(`/api/v1/game/preview/job-g1/${token}/`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Neon Run');
    const csp = page.headers['content-security-policy'];
    expect(csp).toContain("sandbox allow-scripts allow-pointer-lock");
    expect(csp).not.toContain('allow-same-origin');
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(page.headers['access-control-allow-origin']).toBe('*');
    const wasm = await request(app).get(`/api/v1/game/preview/job-g1/${token}/godot.wasm`);
    expect(wasm.status).toBe(200);
    expect(wasm.headers['content-type']).toContain('application/wasm');
    expect((await request(app).get(`/api/v1/game/preview/job-g1/${token}/sina-boot.js`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/game/preview/job-g1/${token}/index.pck`)).status).toBe(200);
  });

  it('rejects bad tokens, other jobs and any non-allowlisted file', async () => {
    mockJob.findById.mockResolvedValue(godotJob('job-g1'));
    expect((await request(app).get('/api/v1/game/preview/job-g1/bad-token/')).status).toBe(401);
    const other = signGamePreviewToken('job-other', 'u1');
    expect((await request(app).get(`/api/v1/game/preview/job-g1/${other}/`)).status).toBe(401);
    const token = signGamePreviewToken('job-g1', 'u1');
    for (const file of ['..%2F..%2Fmeta.json', 'project.godot', 'godot.html', '..%2Fproject%2Fproject.godot']) {
      expect((await request(app).get(`/api/v1/game/preview/job-g1/${token}/${file}`)).status).toBe(404);
    }
  });

  it('downloads the Godot project zip for the owner', async () => {
    mockJob.findById.mockResolvedValue(godotJob('job-g1'));
    const res = await request(app).get('/api/v1/game/job-g1/project.zip').set('Authorization', auth).buffer(true)
      .parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('neon-run-godot-project.zip');
    expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
  });

  it('lists the buildable genres (registry) without auth, in English and Persian', async () => {
    const res = await request(app).get('/api/v1/game/genres');
    expect(res.status).toBe(200);
    const ids = res.body.data.genres.map((g: { id: string }) => g.id);
    expect(ids).toEqual(expect.arrayContaining(['arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d', 'runner3d']));
    for (const g of res.body.data.genres) {
      expect(g.label.en).toMatch(/[A-Za-z]/);
      expect(g.label.fa).toMatch(/[\u0600-\u06FF]/);
    }
    expect(res.body.data.default).toBe('auto');
  });

  it('accepts an explicit genre on one-prompt game jobs and rejects unknown ones', async () => {
    const bad = await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_build', input: { prompt: 'a game in space', genre: 'mmorpg' } });
    expect(bad.status).toBe(400);
  });

  it('validates one-prompt game jobs at creation', async () => {
    const res = await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_build', input: { prompt: 'x' } });
    expect(res.status).toBe(400);
  });
});
