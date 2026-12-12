/**
 * Game creation API integration tests.
 *
 * Verifies the game job is accepted through the existing authenticated jobs
 * endpoint, that invalid game specs are rejected with a clear message, and that
 * authentication is still required.
 */

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: false, state: 'connecting' }),
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => true),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

jest.mock('../src/database/models', () => ({
  Job: {
    create: jest.fn(async (doc: any) => ({ ...doc, id: doc._id })),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    updateMany: jest.fn(),
  },
  Project: {
    findOne: jest.fn(),
    updateOne: jest.fn(),
  },
  User: {},
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job, Project } from '../src/database/models';
import orchestrator from '../src/orchestrator/Orchestrator';
import { generateToken } from '../src/api/middleware/auth';
import type { IProvider } from '../src/providers/interfaces/IProvider';

const fakeProvider = {
  name: 'fake-image',
  capabilities: ['image_generation'],
  initialize: async () => undefined,
  generateImage: async () => ({
    id: 'a',
    url: 'https://cdn.test/a.png',
    format: 'png',
    size: 1,
  }),
  generateVideo: async () => ({ id: 'v', url: '', format: 'mp4', size: 0 }),
  generateAudio: async () => ({ id: 'au', url: '', format: 'mp3', size: 0 }),
  synthesizeSpeech: async () => ({ id: 's', url: '', format: 'mp3', size: 0 }),
  healthCheck: async () => true,
  getRateLimit: async () => ({ remaining: 10, resetTime: 0, limit: 10 }),
  validateInput: async () => ({ valid: true }),
  validateCredentials: async () => true,
} as unknown as IProvider;

const validSpec = {
  title: 'Dungeon of Echoes',
  description: 'A short dungeon-crawling adventure.',
  genre: 'dungeon crawler',
  artStyle: 'pixel art',
  scenes: [{ name: 'Entrance', description: 'A mossy stone doorway.' }],
};

describe('POST /api/v1/jobs with a game spec', () => {
  const app = createApp();
  const token = generateToken('user-1', 'user@example.com', 'user');

  beforeAll(() => {
    orchestrator.registerProvider(fakeProvider);
  });

  it('accepts a valid game spec and returns a queued job', async () => {
    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'game_creation', input: validSpec });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.jobId).toBe('string');
    expect(res.body.data.status).toBe('queued');
  });

  it('accepts a previously generated manifest as game_build input without stripping its assets', async () => {
    const manifest = {
      version: '1.0',
      title: validSpec.title,
      description: validSpec.description,
      genre: validSpec.genre,
      artStyle: validSpec.artStyle,
      scenes: [
        {
          id: 'scene-1',
          name: 'Entrance',
          description: 'A mossy stone doorway.',
          imageUrl: 'https://cdn.test/entrance.png',
        },
      ],
      assets: [
        {
          sceneId: 'scene-1',
          url: 'https://cdn.test/entrance.png',
          format: 'png',
          provider: 'fake-image',
        },
      ],
      assetCount: 1,
      playable: false,
      engine: { type: 'scene-viewer', runtime: 'html5' },
      generatedAt: '2026-10-25T00:00:00.000Z',
      notes: 'game definition',
    };
    const createJob = Job.create as jest.Mock;
    createJob.mockClear();

    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'game_build', input: manifest });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(createJob).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'game_build', input: manifest }),
    );
  });

  it('attaches generated game jobs to an owned project', async () => {
    const projectId = '507f1f77bcf86cd799439011';
    const findProject = Project.findOne as jest.Mock;
    const updateProject = Project.updateOne as jest.Mock;
    const createJob = Job.create as jest.Mock;
    findProject.mockReset().mockResolvedValueOnce({ _id: projectId });
    updateProject.mockReset().mockResolvedValueOnce({ matchedCount: 1 });
    createJob.mockClear();

    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'game_build', input: validSpec, projectId });

    expect(res.status).toBe(201);
    expect(findProject).toHaveBeenCalledWith({ _id: { $eq: projectId }, userId: { $eq: 'user-1' } });
    expect(createJob).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ projectId }),
      }),
    );
    expect(updateProject).toHaveBeenCalledWith(
      { _id: { $eq: projectId }, userId: { $eq: 'user-1' } },
      { $addToSet: { jobs: expect.any(String) } },
    );
  });

  it('rejects linking a job to a project the user does not own', async () => {
    const findProject = Project.findOne as jest.Mock;
    const createJob = Job.create as jest.Mock;
    findProject.mockReset().mockResolvedValueOnce(null);
    createJob.mockClear();

    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'game_build',
        input: validSpec,
        projectId: '507f1f77bcf86cd799439011',
      });

    expect(res.status).toBe(404);
    expect(createJob).not.toHaveBeenCalled();
  });

  it('never lets a projectId object reach Mongo as a query operator', async () => {
    const findProject = Project.findOne as jest.Mock;
    const createJob = Job.create as jest.Mock;
    findProject.mockReset();
    createJob.mockClear();

    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'game_build', input: validSpec, projectId: { $ne: null } });

    expect(res.status).toBe(400);
    expect(findProject).not.toHaveBeenCalled();
    expect(createJob).not.toHaveBeenCalled();
  });

  it('rejects a game spec with no scenes and explains why', async () => {
    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'game_creation',
        input: { title: 'x', description: 'y', scenes: [] },
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(String(res.body.error.message)).toMatch(/scenes/i);
  });

  it('rejects a game spec with a missing title', async () => {
    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'game_creation',
        input: { ...validSpec, title: '' },
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/v1/jobs')
      .send({ type: 'game_creation', input: validSpec });

    expect(res.status).toBe(401);
  });
});
