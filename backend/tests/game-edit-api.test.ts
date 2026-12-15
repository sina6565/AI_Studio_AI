/**
 * Phase 2 API: game_edit job creation (ownership, completed Godot parent,
 * server-side root id, strict input) and the version history route.
 */
jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), find: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn() },
}));
jest.mock('../src/orchestrator/Orchestrator', () => ({
  __esModule: true,
  default: { createJob: jest.fn(async () => ({ jobId: 'edit-1', status: 'queued', createdAt: new Date() })), getJobStatus: jest.fn(), cancelJob: jest.fn() },
}));
jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    enqueueJob: jest.fn(async () => undefined), removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    getConnectionStatus: jest.fn(() => ({ mode: 'memory' })), close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job, Project } from '../src/database/models';
import orchestrator from '../src/orchestrator/Orchestrator';
import { generateToken } from '../src/api/middleware/auth';

const mockJob = Job as unknown as { findById: jest.Mock; find: jest.Mock };
const mockCreate = (orchestrator as unknown as { createJob: jest.Mock }).createJob;
const app = createApp();
const auth = 'Bearer ' + generateToken('u1', 'u1@test.dev', 'user');

const score = { builds: true, soakClean: true, promptMatch: { ok: true, passed: 3, total: 3, checks: [] }, score: 100 };
function game(id: string, extra: Record<string, any> = {}) {
  return {
    _id: id, userId: 'u1', type: 'game_build', status: 'completed', input: { prompt: 'a platformer' }, createdAt: new Date(),
    output: { metadata: { engine: 'godot4', title: 'Leap', genre: 'platformer2d', prompt: 'a platformer', buildScore: score, soak: { clean: true, frames: 1800, restarts: 2 }, version: { number: 1, rootJobId: id } } },
    metadata: { projectId: '507f1f77bcf86cd799439011' },
    ...extra,
  };
}

beforeEach(() => {
  (Project as unknown as { findOne: jest.Mock }).findOne.mockResolvedValue({ _id: '507f1f77bcf86cd799439011', userId: 'u1' });
  mockJob.findById.mockReset();
  mockJob.find.mockReset();
  mockCreate.mockClear();
});

describe('POST /api/v1/jobs type=game_edit', () => {
  it('queues an edit of the user\'s finished Godot game with the server-side root id', async () => {
    mockJob.findById.mockResolvedValue(game('v2', { type: 'game_edit', output: { metadata: { engine: 'godot4', version: { number: 2, rootJobId: 'v1' } } } }));
    const res = await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_edit', input: { parentJobId: 'v2', prompt: 'سریع‌تر' } });
    expect(res.status).toBe(201);
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ jobType: 'game_edit', input: { parentJobId: 'v2', prompt: 'سریع‌تر', rootJobId: 'v1' } }));
  });

  it('refuses other users\' games, unfinished or non-Godot parents and client-chosen root ids', async () => {
    mockJob.findById.mockResolvedValue(game('v1', { userId: 'someone-else' }));
    expect((await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_edit', input: { parentJobId: 'v1', prompt: 'faster' } })).status).toBe(404);
    mockJob.findById.mockResolvedValue(game('v1', { status: 'processing' }));
    expect((await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_edit', input: { parentJobId: 'v1', prompt: 'faster' } })).status).toBe(400);
    mockJob.findById.mockResolvedValue(game('v1', { output: { metadata: { engine: 'scene-viewer' } } }));
    expect((await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_edit', input: { parentJobId: 'v1', prompt: 'faster' } })).status).toBe(400);
    mockJob.findById.mockResolvedValue(game('v1'));
    expect((await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_edit', input: { parentJobId: 'v1', prompt: 'faster', rootJobId: 'x' } })).status).toBe(400);
    expect((await request(app).post('/api/v1/jobs').set('Authorization', auth).send({ type: 'game_edit', input: { parentJobId: { $gt: '' }, prompt: 'faster' } })).status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/game/:jobId/versions', () => {
  const chain = (rows: any[]) => ({ sort: () => ({ limit: () => ({ lean: async () => rows }) }) });

  it('lists the original build and its edits with build scores', async () => {
    mockJob.findById.mockResolvedValue(game('v2', { type: 'game_edit', input: { parentJobId: 'v1', prompt: 'شب', rootJobId: 'v1' } }));
    mockJob.find.mockReturnValue(chain([
      game('v1'),
      game('v2', { type: 'game_edit', input: { parentJobId: 'v1', prompt: 'شب', rootJobId: 'v1' }, output: { metadata: { engine: 'godot4', buildScore: score, version: { number: 2, rootJobId: 'v1', parentJobId: 'v1', edits: { source: 'keywords', applied: ['night'], ignored: [] } } } } }),
      { _id: 'v3', userId: 'u1', type: 'game_edit', status: 'failed', input: { parentJobId: 'v2', prompt: 'faster', rootJobId: 'v1' }, error: { code: 'SOAK_FAILED', message: 'softlock', details: { buildScore: { ...score, soakClean: false, score: 70 }, soak: { reason: 'softlock' } } }, createdAt: new Date() },
    ]));
    const res = await request(app).get('/api/v1/game/v2/versions').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(mockJob.find).toHaveBeenCalledWith({ userId: { $eq: 'u1' }, $or: [{ _id: { $eq: 'v1' } }, { type: { $eq: 'game_edit' }, 'input.rootJobId': { $eq: 'v1' } }] });
    const v = res.body.data.versions;
    expect(res.body.data.rootJobId).toBe('v1');
    expect(v.map((x: any) => [x.jobId, x.number, x.status])).toEqual([['v1', 1, 'completed'], ['v2', 2, 'completed'], ['v3', null, 'failed']]);
    expect(v[1]).toMatchObject({ prompt: 'شب', edits: { applied: ['night'] }, buildScore: { score: 100 } });
    expect(v[2]).toMatchObject({ error: { code: 'SOAK_FAILED' }, buildScore: { score: 70 }, soak: { clean: false, reason: 'softlock' } });
    expect(JSON.stringify(v)).not.toContain('files');
  });

  it('is only for the owner\'s game jobs', async () => {
    mockJob.findById.mockResolvedValue(game('v1', { userId: 'other' }));
    expect((await request(app).get('/api/v1/game/v1/versions').set('Authorization', auth)).status).toBe(403);
    mockJob.findById.mockResolvedValue(game('v1', { type: 'image_generation' }));
    expect((await request(app).get('/api/v1/game/v1/versions').set('Authorization', auth)).status).toBe(400);
    mockJob.findById.mockResolvedValue(null);
    expect((await request(app).get('/api/v1/game/nope/versions').set('Authorization', auth)).status).toBe(404);
    expect((await request(app).get('/api/v1/game/v1/versions')).status).toBe(401);
  });
});
