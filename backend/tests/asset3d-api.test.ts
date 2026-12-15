/**
 * SINA AI STUDIO - /api/v1/assets3d routes and the asset_3d_generation job.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-assets3d-test-'));
process.env.ASSET3D_STORAGE_DIR = storageRoot;
delete process.env.ASSET3D_GPU_WORKER_URL;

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
import { Orchestrator } from '../src/orchestrator/Orchestrator';
import { JobType } from '../src/types';
import { validateGlb } from '../src/asset3d/glb/GlbValidator';
import { signAssetDownloadToken } from '../src/asset3d/storage';
import { resetAsset3DService } from '../src/asset3d/Asset3DService';

const mockJob = Job as unknown as { findById: jest.Mock; create: jest.Mock };
const app = createApp();
const token = generateToken('u1', 'u1@example.com', 'user');
const auth = { Authorization: `Bearer ${token}` };

const binaryParser = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

afterAll(() => fs.rmSync(storageRoot, { recursive: true, force: true }));
beforeEach(() => { resetAsset3DService(null); mockJob.findById.mockReset(); mockJob.create.mockReset(); });

/** Runs a real asset_3d_generation job through the Orchestrator with an in-memory job document. */
async function runJob(input: Record<string, unknown>, id = 'job-asset-1') {
  const doc: any = {
    _id: id, id, userId: 'u1', type: JobType.ASSET_3D_GENERATION, status: 'queued', input,
    metadata: { provider: 'asset3d', retryCount: 0, maxRetries: 3 },
    save: jest.fn(async () => undefined),
  };
  mockJob.findById.mockImplementation(async () => doc);
  const orchestrator = new Orchestrator();
  await orchestrator.executeJob(id);
  return doc;
}

describe('asset_3d_generation job', () => {
  it('creates without any AI provider and validates input', async () => {
    mockJob.create.mockImplementation(async (d: any) => ({ ...d, id: d._id, createdAt: new Date(), save: jest.fn() }));
    const orchestrator = new Orchestrator();
    const created = await orchestrator.createJob({ userId: 'u1', jobType: JobType.ASSET_3D_GENERATION, input: { prompt: 'treasure chest' } });
    expect(created.status).toBe('queued');
    expect(mockJob.create.mock.calls[0][0].metadata.provider).toBe('asset3d');
    expect(mockJob.create.mock.calls[0][0].input).toEqual({ prompt: 'treasure chest', mode: 'auto', lod: true });
    await expect(orchestrator.createJob({ userId: 'u1', jobType: JobType.ASSET_3D_GENERATION, input: { prompt: 'x', heightM: -1 } })).rejects.toMatchObject({ statusCode: 400 });
    await expect(orchestrator.createJob({ userId: 'u1', jobType: JobType.ASSET_3D_GENERATION, input: { prompt: 'x', hack: true } })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('runs to a stored, valid GLB with a download URL and LOD1', async () => {
    const doc = await runJob({ prompt: 'a glowing blue crystal', mode: 'auto', lod: true });
    expect(doc.status).toBe('completed');
    expect(doc.result.contentUrl).toBe('/api/v1/assets3d/job-asset-1/model.glb');
    expect(doc.result.format).toBe('model/gltf-binary');
    expect(doc.output.metadata).toMatchObject({ engine: 'asset3d', provider: 'sina-procedural', mode: 'procedural', regenerable: true, fallback: false });
    expect(doc.output.metadata.lod.url).toBe('/api/v1/assets3d/job-asset-1/model_lod1.glb');
    const stored = fs.readFileSync(path.join(storageRoot, 'job-asset-1', 'model.glb'));
    expect(validateGlb(stored).valid).toBe(true);
    expect(fs.existsSync(path.join(storageRoot, 'job-asset-1', 'model_lod1.glb'))).toBe(true);
  });

  it('fails without retries when gpu mode is requested but no worker exists', async () => {
    const doc = await runJob({ prompt: 'rock', mode: 'gpu', lod: false }, 'job-asset-gpu');
    expect(doc.status).toBe('failed');
    expect(doc.error.code).toBe('GPU_WORKER_DISABLED');
  });
});

describe('/api/v1/assets3d', () => {
  it('requires auth', async () => {
    await request(app).get('/api/v1/assets3d/capabilities').expect(401);
    await request(app).post('/api/v1/assets3d/instant').send({ prompt: 'coin' }).expect(401);
  });

  it('GET /capabilities reports the free provider on and the GPU worker off', async () => {
    const res = await request(app).get('/api/v1/assets3d/capabilities').set(auth).expect(200);
    expect(res.body.data).toMatchObject({ procedural: { enabled: true }, gpuWorker: { enabled: false } });
  });

  it('POST /instant returns a valid GLB immediately', async () => {
    const res = await request(app).post('/api/v1/assets3d/instant').set(auth).send({ prompt: 'یک سکه طلایی', heightM: 0.5 }).buffer(true).parse(binaryParser).expect(200);
    expect(res.headers['content-type']).toBe('model/gltf-binary');
    expect(res.headers['x-sina-asset-kind']).toBe('coin');
    const check = validateGlb(res.body);
    expect(check.valid).toBe(true);
    expect(check.stats.sizeM![1]).toBeCloseTo(0.5, 3);
  });

  it('POST /instant rejects bad input', async () => {
    await request(app).post('/api/v1/assets3d/instant').set(auth).send({}).expect(400);
    await request(app).post('/api/v1/assets3d/instant').set(auth).send({ prompt: 'x'.repeat(2001) }).expect(400);
  });

  it('POST / queues a job (202) and /generate/asset3d is an alias', async () => {
    mockJob.create.mockImplementation(async (d: any) => ({ ...d, id: d._id, createdAt: new Date(), save: jest.fn() }));
    const res = await request(app).post('/api/v1/assets3d').set(auth).send({ prompt: 'barrel' }).expect(202);
    expect(res.body.data.jobId).toBeTruthy();
    await request(app).post('/api/v1/generate/asset3d').set(auth).send({ prompt: 'barrel' }).expect(202);
    await request(app).post('/api/v1/assets3d').set(auth).send({ prompt: '' }).expect(400);
  });

  describe('downloads', () => {
    let doc: any;
    beforeAll(async () => {
      doc = await runJob({ prompt: 'ringed planet', mode: 'auto', lod: true }, 'job-dl-1');
    });
    beforeEach(() => mockJob.findById.mockImplementation(async (id: string) => (id === 'job-dl-1' ? doc : null)));

    it('owner downloads model.glb and model_lod1.glb', async () => {
      const res = await request(app).get('/api/v1/assets3d/job-dl-1/model.glb').set(auth).buffer(true).parse(binaryParser).expect(200);
      expect(res.headers['content-disposition']).toMatch(/sina-planet\.glb/);
      expect(validateGlb(res.body).valid).toBe(true);
      const lod = await request(app).get('/api/v1/assets3d/job-dl-1/model_lod1.glb').set(auth).buffer(true).parse(binaryParser).expect(200);
      expect(validateGlb(lod.body).stats.triangles).toBeLessThan(validateGlb(res.body).stats.triangles);
    });

    it('other users, unknown files and unknown jobs are refused', async () => {
      const other = generateToken('u2', 'u2@example.com', 'user');
      await request(app).get('/api/v1/assets3d/job-dl-1/model.glb').set({ Authorization: `Bearer ${other}` }).expect(403);
      await request(app).get('/api/v1/assets3d/job-dl-1/secret.txt').set(auth).expect(404);
      await request(app).get('/api/v1/assets3d/nope/model.glb').set(auth).expect(404);
      await request(app).get('/api/v1/assets3d/..%2F..%2Fetc/model.glb').set(auth).expect(404);
    });

    it('signed URLs work without a header and expire / bind to the job', async () => {
      const res = await request(app).get('/api/v1/assets3d/job-dl-1/download-url').set(auth).expect(200);
      expect(res.body.data.url).toMatch(/^\/api\/v1\/assets3d\/file\/job-dl-1\/[^/]+\/model\.glb$/);
      expect(res.body.data.lodUrl).toMatch(/model_lod1\.glb$/);
      const file = await request(app).get(res.body.data.url).buffer(true).parse(binaryParser).expect(200);
      expect(file.headers['access-control-allow-origin']).toBe('*');
      expect(validateGlb(file.body).valid).toBe(true);
      const wrongJob = signAssetDownloadToken('job-other', 'u1');
      await request(app).get(`/api/v1/assets3d/file/job-dl-1/${wrongJob}/model.glb`).expect(401);
      const expired = signAssetDownloadToken('job-dl-1', 'u1', -10);
      await request(app).get(`/api/v1/assets3d/file/job-dl-1/${expired}/model.glb`).expect(401);
      await request(app).get('/api/v1/assets3d/file/job-dl-1/garbage/model.glb').expect(401);
    });

    it('rebuilds a deterministic procedural GLB byte-for-byte after the disk is wiped', async () => {
      const before = fs.readFileSync(path.join(storageRoot, 'job-dl-1', 'model.glb'));
      fs.rmSync(path.join(storageRoot, 'job-dl-1'), { recursive: true, force: true });
      const res = await request(app).get('/api/v1/assets3d/job-dl-1/model.glb').set(auth).buffer(true).parse(binaryParser).expect(200);
      expect(Buffer.compare(res.body, before)).toBe(0);
    });

    it('answers 410 when a non-regenerable GLB is gone', async () => {
      const gone = { ...doc, _id: 'job-gone', id: 'job-gone', output: { ...doc.output, metadata: { ...doc.output.metadata, regenerable: false } } };
      mockJob.findById.mockImplementation(async () => gone);
      await request(app).get('/api/v1/assets3d/job-gone/model.glb').set(auth).expect(410);
    });
  });
});
