/**
 * Release-gate evidence (auth/authz review): object-level ownership (IDOR).
 * User B holding a valid token must never read, download, cancel or modify a
 * job/project/asset that belongs to user A, whichever id they guess.
 */
jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: false, state: 'connecting' }),
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), find: jest.fn(), countDocuments: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), find: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job, Project } from '../src/database/models';
import { generateToken } from '../src/api/middleware/auth';

const mockJob = Job as unknown as { findById: jest.Mock; find: jest.Mock };
const mockProject = Project as unknown as { findOne: jest.Mock; findOneAndUpdate: jest.Mock };

const JOB_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const app = createApp();
const tokenA = generateToken('user-A', 'a@example.com', 'user');
const tokenB = generateToken('user-B', 'b@example.com', 'user');
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

const ownedByA = (extra: Record<string, unknown> = {}) => ({
  _id: JOB_ID,
  userId: 'user-A',
  type: 'game_build',
  status: 'completed',
  output: { metadata: { engine: 'godot4', title: 'Secret game', files: { 'res://a.gd': 'x' } } },
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('job ownership', () => {
  it('lets the owner read their job', async () => {
    mockJob.findById.mockResolvedValue(ownedByA());
    const res = await request(app).get(`/api/v1/jobs/${JOB_ID}`).set(bearer(tokenA));
    expect(res.status).toBe(200);
  });

  it('refuses another user reading the job (403, no data leaked)', async () => {
    mockJob.findById.mockResolvedValue(ownedByA());
    const res = await request(app).get(`/api/v1/jobs/${JOB_ID}`).set(bearer(tokenB));
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('Secret game');
  });

  it('refuses another user cancelling the job', async () => {
    mockJob.findById.mockResolvedValue(ownedByA({ status: 'queued' }));
    const res = await request(app).post(`/api/v1/jobs/${JOB_ID}/cancel`).set(bearer(tokenB));
    expect(res.status).toBe(403);
  });

  it('answers 404 for an unknown job id', async () => {
    mockJob.findById.mockResolvedValue(null);
    const res = await request(app).get(`/api/v1/jobs/${JOB_ID}`).set(bearer(tokenB));
    expect(res.status).toBe(404);
  });

  it('only ever lists jobs filtered by the caller id', async () => {
    const query = { sort: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) };
    mockJob.find.mockReturnValue(query);
    await request(app).get('/api/v1/jobs').set(bearer(tokenB));
    expect(mockJob.find).toHaveBeenCalledWith({ userId: 'user-B' });
  });
});

describe('game job ownership', () => {
  it.each([
    ['preview-url', `/api/v1/game/${JOB_ID}/preview-url`],
    ['project.zip', `/api/v1/game/${JOB_ID}/project.zip`],
    ['versions', `/api/v1/game/${JOB_ID}/versions`],
  ])('refuses another user on %s', async (_name, url) => {
    mockJob.findById.mockResolvedValue(ownedByA());
    const res = await request(app).get(url).set(bearer(tokenB));
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('Secret game');
  });

  it('gives the owner a signed preview url', async () => {
    mockJob.findById.mockResolvedValue(ownedByA());
    const res = await request(app).get(`/api/v1/game/${JOB_ID}/preview-url`).set(bearer(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.data.url).toContain(JOB_ID);
  });
});

describe('3D asset ownership', () => {
  const asset = () =>
    ownedByA({ type: 'asset_3d_generation', output: { metadata: { engine: 'asset3d', plan: { kind: 'tree' }, regenerable: true, request: { prompt: 'a tree' } } } });

  it('refuses another user a download url', async () => {
    mockJob.findById.mockResolvedValue(asset());
    const res = await request(app).get(`/api/v1/assets3d/${JOB_ID}/download-url`).set(bearer(tokenB));
    expect(res.status).toBe(403);
  });

  it('refuses another user the model file', async () => {
    mockJob.findById.mockResolvedValue(asset());
    const res = await request(app).get(`/api/v1/assets3d/${JOB_ID}/model.glb`).set(bearer(tokenB));
    expect(res.status).toBe(403);
    expect(res.headers['content-type']).not.toMatch(/gltf/);
  });

  it('gives the owner a download url', async () => {
    mockJob.findById.mockResolvedValue(asset());
    const res = await request(app).get(`/api/v1/assets3d/${JOB_ID}/download-url`).set(bearer(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.data.url).toContain(`/file/${JOB_ID}/`);
  });

  it('refuses a download token minted for a different job', async () => {
    const res = await request(app).get(`/api/v1/assets3d/file/bbbbbbbbbbbbbbbbbbbbbbbb/not-a-token/model.glb`);
    expect([400, 401, 403, 404]).toContain(res.status);
  });
});

describe('project ownership', () => {
  it('scopes project reads to the caller', async () => {
    mockProject.findOne.mockResolvedValue(null);
    const res = await request(app).get('/api/v1/projects/proj-1').set(bearer(tokenB));
    expect(res.status).toBe(404);
    expect(mockProject.findOne).toHaveBeenCalledWith({ _id: 'proj-1', userId: 'user-B' });
  });

  it('rejects a smuggled userId on a project update (mass assignment)', async () => {
    const res = await request(app)
      .patch('/api/v1/projects/proj-1')
      .set(bearer(tokenB))
      .send({ name: 'mine now', userId: 'user-B' });
    expect(res.status).toBe(400);
    expect(mockProject.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('scopes project updates to the caller', async () => {
    mockProject.findOneAndUpdate.mockResolvedValue(null);
    const res = await request(app).patch('/api/v1/projects/proj-1').set(bearer(tokenB)).send({ name: 'x' });
    expect(res.status).toBe(404);
    expect(mockProject.findOneAndUpdate.mock.calls[0][0]).toEqual({ _id: 'proj-1', userId: 'user-B' });
  });
});
