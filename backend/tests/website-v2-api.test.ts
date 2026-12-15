import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.WEBSITE_ARTIFACT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wb2-artifacts-'));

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
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job } from '../src/database/models';
import jobQueueProcessor from '../src/jobs/JobQueueProcessor';
import { Orchestrator } from '../src/orchestrator/Orchestrator';
import { Router } from '../src/routing/Router';
import { generateToken } from '../src/api/middleware/auth';
import { runWebsiteV2Job } from '../src/website/v2/runner';
import { jobDistDir, signPreviewToken } from '../src/website/v2/artifacts';
import { isTemplateInstalled } from '../src/website/v2/SandboxBuilder';
import { JobType, JobStatus } from '../src/types';
import { createMockLlm } from './helpers/websiteV2Fixtures';

const mockJob = Job as unknown as { findById: jest.Mock; create: jest.Mock };
const noopReport = async () => undefined;

function textProvider(generate: (req: any) => Promise<string>) {
  return {
    name: 'mock-text',
    capabilities: ['text_generation'],
    generateText: jest.fn(async (params: any) => ({ id: 'x', url: '', format: 'text/plain', size: 0, text: await generate({ system: params.systemInstruction, prompt: params.prompt }) })),
    healthCheck: async () => true,
  } as any;
}

describe('Website Builder v2 — runner', () => {
  it('falls back to the template builder when no text provider is available', async () => {
    const output = await runWebsiteV2Job({
      jobId: 'job-fallback', userId: 'u1', input: { prompt: 'A clean website for my yoga studio' },
      providers: [], router: new Router(), report: noopReport, loadJob: async () => null,
    });
    expect(output.metadata.engine).toBe('template-fallback');
    expect(output.metadata.fallback).toBe(true);
    expect(String(output.metadata.html)).toContain('<!doctype html>');
  });

  it('refuses to edit a job owned by someone else', async () => {
    const { generate } = createMockLlm();
    await expect(runWebsiteV2Job({
      jobId: 'job-edit', userId: 'u1',
      input: { prompt: 'A clean website for my yoga studio', editOf: 'parent-1', instruction: 'make it blue' },
      providers: [textProvider(generate)], router: new Router(), report: noopReport,
      loadJob: async () => ({ userId: 'someone-else', status: 'completed', output: { metadata: {} } }),
    })).rejects.toMatchObject({ code: 'WEBSITE_PARENT_NOT_FOUND' });
  });

  (isTemplateInstalled() ? it : it.skip)('produces preview + zip artifacts and job metadata through a provider', async () => {
    const { generate } = createMockLlm();
    const output = await runWebsiteV2Job({
      jobId: 'job-ok-1', userId: 'u1', input: { prompt: 'A website for Nova Bakery with a menu page', language: 'en' },
      providers: [textProvider(generate)], router: new Router(), report: noopReport, loadJob: async () => null,
      serviceOptions: { providerRetryDelayMs: 0 },
    });
    expect(output.metadata.engine).toBe('website-builder-v2');
    expect(output.url).toBe('/api/v1/website/preview/job-ok-1/');
    expect(output.metadata.build).toMatchObject({ verified: true, iterations: 1, bundler: 'esbuild' });
    expect(output.metadata.files['src/App.tsx']).toContain('<Routes>');
    expect(fs.existsSync(path.join(jobDistDir('job-ok-1'), 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(process.env.WEBSITE_ARTIFACT_DIR!, 'job-ok-1', 'source.zip'))).toBe(true);
  }, 120000);
});

describe('Website Builder v2 — orchestrator', () => {
  beforeEach(() => jest.clearAllMocks());

  it('fails a v2 job immediately (no re-queue) when the build fails honestly', async () => {
    const orchestrator = new Orchestrator();
    const { generate } = createMockLlm({ plan: { siteName: 'X' } });
    orchestrator.registerProvider(textProvider(generate));
    const job: any = {
      _id: 'job-fail', id: 'job-fail', userId: 'u1', type: JobType.WEBSITE_BUILD, status: JobStatus.QUEUED,
      input: { prompt: 'A website for Nova Bakery with a menu page' },
      metadata: { retryCount: 0, maxRetries: 3, provider: 'website-builder-v2' },
      save: jest.fn(async () => undefined),
    };
    mockJob.findById.mockResolvedValue(job);
    await orchestrator.executeJob('job-fail');
    expect(job.status).toBe(JobStatus.FAILED);
    expect(job.error.code).toBe('WEBSITE_PLAN_INVALID');
    expect((jobQueueProcessor.enqueueJob as jest.Mock)).not.toHaveBeenCalled();
  });
});

describe('Website Builder v2 — HTTP routes', () => {
  const app = createApp();
  const auth = 'Bearer ' + generateToken('u1', 'u1@test.dev', 'user');

  function v2Job(id: string, userId = 'u1') {
    return {
      _id: id, userId, status: 'completed', input: { prompt: 'A website for Nova Bakery' }, metadata: {},
      output: { metadata: { engine: 'website-builder-v2', prompt: 'A website for Nova Bakery', language: 'en', plan: { siteName: 'Nova Bakery', tagline: 't', language: 'en' }, files: { 'src/App.tsx': 'x' } } },
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    const dist = jobDistDir('job-route-1');
    fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Nova</title>');
    fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
  });

  it('issues a preview URL only to the owner', async () => {
    mockJob.findById.mockResolvedValue(v2Job('job-route-1', 'other-user'));
    const denied = await request(app).get('/api/v1/website/job-route-1/preview-url').set('Authorization', auth);
    expect(denied.status).toBe(403);

    mockJob.findById.mockResolvedValue(v2Job('job-route-1'));
    const ok = await request(app).get('/api/v1/website/job-route-1/preview-url').set('Authorization', auth);
    expect(ok.status).toBe(200);
    expect(ok.body.data.url).toMatch(/^\/api\/v1\/website\/preview\/job-route-1\/[^/]+\/$/);
  });

  it('serves the built site with a sandboxing CSP for a valid token', async () => {
    mockJob.findById.mockResolvedValue(v2Job('job-route-1'));
    const token = signPreviewToken('job-route-1', 'u1');
    const page = await request(app).get(`/api/v1/website/preview/job-route-1/${token}/`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('<title>Nova</title>');
    expect(page.headers['content-security-policy']).toContain('sandbox allow-scripts');
    expect(page.headers['content-security-policy']).toContain("connect-src 'none'");
    expect(page.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const js = await request(app).get(`/api/v1/website/preview/job-route-1/${token}/assets/app.js`);
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toContain('javascript');
  });

  it('rejects bad tokens, tokens for another job and traversal', async () => {
    mockJob.findById.mockResolvedValue(v2Job('job-route-1'));
    expect((await request(app).get('/api/v1/website/preview/job-route-1/not-a-token/')).status).toBe(401);
    const otherToken = signPreviewToken('job-route-2', 'u1');
    expect((await request(app).get(`/api/v1/website/preview/job-route-1/${otherToken}/`)).status).toBe(401);
    const token = signPreviewToken('job-route-1', 'u1');
    const traversal = await request(app).get(`/api/v1/website/preview/job-route-1/${token}/..%2F..%2Fsource.zip`);
    expect(traversal.status).toBe(404);
  });

  it('downloads the source zip for the owner', async () => {
    mockJob.findById.mockResolvedValue(v2Job('job-route-1'));
    const response = await request(app).get('/api/v1/website/job-route-1/source.zip').set('Authorization', auth)
      .buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/zip');
    expect((response.body as Buffer).readUInt32LE(0)).toBe(0x04034b50);
  });

  it('queues an edit as a new website job', async () => {
    mockJob.findById.mockResolvedValue(v2Job('job-route-1'));
    mockJob.create.mockImplementation(async (doc: any) => ({ ...doc, id: doc._id, createdAt: new Date(), save: jest.fn() }));
    const response = await request(app).post('/api/v1/website/job-route-1/edit').set('Authorization', auth).send({ instruction: 'Make the hero darker' });
    expect(response.status).toBe(201);
    expect(mockJob.create).toHaveBeenCalledWith(expect.objectContaining({
      type: 'website_build',
      input: expect.objectContaining({ editOf: 'job-route-1', instruction: 'Make the hero darker' }),
    }));
  });
});
