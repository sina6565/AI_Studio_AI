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
import providerRegistry from '../src/providers/registry';
import { guideSystemPrompt, tidyGuideAnswer } from '../src/api/routes/guide';
import type { IProvider } from '../src/providers/interfaces/IProvider';

function fakeText(name: string, reply: string | Error): IProvider {
  return {
    name,
    capabilities: ['text_generation'],
    initialize: async () => undefined,
    validateInput: async () => ({ valid: true }),
    healthCheck: async () => true,
    validateCredentials: async () => true,
    getRateLimit: async () => ({ remaining: 1, resetAt: new Date() }),
    generateText: jest.fn(async () => {
      if (reply instanceof Error) throw reply;
      return { id: 'x', url: '', format: 'text/plain', size: reply.length, text: reply };
    }),
  } as unknown as IProvider;
}

describe('SINA guide Q&A', () => {
  const app = createApp();
  const registry = providerRegistry as unknown as { providers: Map<string, IProvider> };
  let saved: Map<string, IProvider>;

  beforeEach(() => {
    saved = new Map(registry.providers);
    registry.providers.clear();
  });
  afterEach(() => {
    registry.providers = saved;
    delete process.env.GUIDE_ALLOW_POLLINATIONS;
  });

  it('says it is not configured when no text model is connected (keyless Pollinations does not count)', async () => {
    registry.providers.set('pollinations', fakeText('pollinations', 'hi'));
    const res = await request(app).post('/api/v1/guide/ask').send({ question: 'How do I make a game?' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ configured: false, answer: null });
  });

  it('answers briefly in Persian from a configured free provider, scoped to the app', async () => {
    const gemini = fakeText('gemini', '**سلام!** روی سیارهٔ بازی بزن و ایده‌ات را در یک جمله بنویس. سینا آن را می‌سازد. جملهٔ سوم نباید بیاید.');
    registry.providers.set('gemini', gemini);
    const res = await request(app).post('/api/v1/guide/ask').send({ question: 'چطور بازی بسازم؟' });
    expect(res.status).toBe(200);
    expect(res.body.data.configured).toBe(true);
    expect(res.body.data.answer).toBe('سلام! روی سیارهٔ بازی بزن و ایده‌ات را در یک جمله بنویس.');
    const call = (gemini.generateText as jest.Mock).mock.calls[0][0];
    expect(call.systemInstruction).toContain('Persian');
    expect(call.systemInstruction).toContain('ONLY help people use the app');
    expect(call.maxOutputTokens).toBeLessThanOrEqual(200);
  });

  it('reports unavailable (not an error) when the providers fail', async () => {
    registry.providers.set('gemini', fakeText('gemini', Object.assign(new Error('quota'), { statusCode: 429 })));
    const res = await request(app).post('/api/v1/guide/ask').send({ question: 'What is SINA Plus?', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ configured: true, answer: null, unavailable: true });
  });

  it('rejects empty or very long questions', async () => {
    registry.providers.set('gemini', fakeText('gemini', 'ok.'));
    expect((await request(app).post('/api/v1/guide/ask').send({ question: '' })).status).toBe(400);
    expect((await request(app).post('/api/v1/guide/ask').send({ question: 'x'.repeat(301) })).status).toBe(400);
  });

  it('keeps answers short and plain', () => {
    expect(tidyGuideAnswer('# Hi. Two. Three.')).toBe('Hi. Two.');
    expect(tidyGuideAnswer('a'.repeat(800)).length).toBeLessThanOrEqual(420);
    expect(guideSystemPrompt('en')).toContain('English');
  });
});
