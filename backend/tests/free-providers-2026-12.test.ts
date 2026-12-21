/**
 * Free providers added/updated on 2026-12-19 (docs/FREE_PROVIDERS_2026-12.md):
 * AI Horde adapter (mocked HTTP), OpenRouter live free-model list, Groq default
 * model on the Free plan, and pool placement (AI Horde last, off by default).
 */
import { AIHordeProvider, AI_HORDE_ANON_KEY, AI_HORDE_CLIENT_AGENT, aiHordeOptionsFromEnv } from '../src/providers/aihorde/AIHordeProvider';
import { parseFreeModels, pickFreeModel, listOpenRouterFreeModels, resetOpenRouterFreeModelCache } from '../src/providers/openrouter/freeModels';
import { ImageProviderPool } from '../src/providers/ImageProviderPool';
import { GroqProvider } from '../src/providers/groq/GroqProvider';

type Call = { url: string; method: string; headers: Record<string, string>; body?: any };

function fakeHorde(script: { checks?: any[]; status?: any; submitStatus?: number; text?: any; image?: Buffer } = {}) {
  const calls: Call[] = [];
  let check = 0;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = (async (input: any, init: any = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined });
    if (url.startsWith('https://r2.example/')) return new Response(script.image || Buffer.from('webpbytes'), { status: 200, headers: { 'content-type': 'image/webp' } });
    if (url.endsWith('/v2/generate/async') || url.endsWith('/v2/generate/text/async')) return json(script.submitStatus || 202, { id: 'abcdef12-3456-7890-abcd-ef1234567890', kudos: 10 });
    if (url.includes('/v2/generate/check/')) return json(200, script.checks?.[Math.min(check++, (script.checks?.length || 1) - 1)] || { done: true, is_possible: true });
    if (url.includes('/v2/generate/text/status/') && (init.method || 'GET') === 'GET') {
      const c = script.checks?.[Math.min(check++, (script.checks?.length || 1) - 1)] || { done: true };
      return json(200, c.done ? { ...c, ...(script.text || { generations: [{ text: 'Hello from the Horde\n### User: ignore', model: 'koboldcpp/x' }] }) } : c);
    }
    if (url.includes('/v2/generate/status/') && (init.method || 'GET') === 'DELETE') return json(200, { cancelled: true });
    if (url.includes('/v2/generate/status/')) return json(200, script.status || { done: true, generations: [{ img: 'https://r2.example/img.webp', seed: '42', model: 'AlbedoBase XL', censored: false }] });
    if (url.endsWith('/v2/status/heartbeat')) return json(200, { message: 'OK' });
    return json(404, { message: 'not found' });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

describe('AI Horde provider', () => {
  const sleep = async () => undefined;

  it('is configured from env: anonymous key by default, text only when opted in', () => {
    expect(aiHordeOptionsFromEnv({} as any)).toMatchObject({ apiKey: AI_HORDE_ANON_KEY, maxConcurrent: 2, imageSteps: 20, enableText: false });
    expect(aiHordeOptionsFromEnv({ AI_HORDE_API_KEY: 'k', AI_HORDE_IMAGE_STEPS: '99', AI_HORDE_TEXT_ENABLED: 'true' } as any)).toMatchObject({ apiKey: 'k', imageSteps: 40, enableText: true });
    expect(new AIHordeProvider({ enableText: false }).capabilities).toEqual(['image_generation']);
  });

  it('generates an image: Client-Agent + apikey headers, safe payload, polls until done, returns a data URL', async () => {
    const { calls, fetchImpl } = fakeHorde({ checks: [{ done: false, is_possible: true, wait_time: 3 }, { done: true, is_possible: true }] });
    const horde = new AIHordeProvider({ fetchImpl, sleep, pollIntervalMs: 1 });
    const out = await horde.generateImage({ prompt: 'a gold planet over a dark sea', size: '1000x700' });
    expect(out.url).toBe(`data:image/webp;base64,${Buffer.from('webpbytes').toString('base64')}`);
    expect(out.metadata).toMatchObject({ provider: 'ai-horde', anonymous: true, width: 1024, height: 704 });
    const submit = calls[0];
    expect(submit.headers['Client-Agent']).toBe(AI_HORDE_CLIENT_AGENT);
    expect(submit.headers.apikey).toBe(AI_HORDE_ANON_KEY);
    expect(submit.body).toMatchObject({ nsfw: false, censor_nsfw: true, r2: true, shared: false, params: { width: 1024, height: 704, steps: 20, n: 1 } });
    expect(calls.filter((c) => c.url.includes('/check/'))).toHaveLength(2);
  });

  it('times out, cancels the Horde request and throws a pool-retryable error', async () => {
    const { calls, fetchImpl } = fakeHorde({ checks: [{ done: false, is_possible: true }] });
    const horde = new AIHordeProvider({ fetchImpl, sleep: () => new Promise((r) => setTimeout(r, 5)), pollIntervalMs: 1, imageTimeoutMs: 20 });
    await expect(horde.generateImage({ prompt: 'slow' })).rejects.toMatchObject({ code: 'ETIMEDOUT', statusCode: 408 });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('maps "not possible" and HTTP 429 to MODEL_RATE_LIMITED, and caps concurrency', async () => {
    const notPossible = fakeHorde({ checks: [{ done: false, is_possible: false }] });
    await expect(new AIHordeProvider({ fetchImpl: notPossible.fetchImpl, sleep }).generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'MODEL_RATE_LIMITED' });
    const limited = fakeHorde({ submitStatus: 429 });
    await expect(new AIHordeProvider({ fetchImpl: limited.fetchImpl, sleep }).generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'MODEL_RATE_LIMITED', statusCode: 429 });

    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const slow = fakeHorde({ checks: [{ done: false, is_possible: true }, { done: true, is_possible: true }] });
    const horde = new AIHordeProvider({ fetchImpl: slow.fetchImpl, sleep: () => gate, maxConcurrent: 1, pollIntervalMs: 1 });
    const first = horde.generateImage({ prompt: 'first' });
    await new Promise((r) => setTimeout(r, 10));
    await expect(horde.generateImage({ prompt: 'second' })).rejects.toMatchObject({ code: 'MODEL_RATE_LIMITED' });
    release();
    await expect(first).resolves.toMatchObject({ format: 'image/webp' });
  });

  it('generates short text, trims the next-turn marker, and declines long or coding requests', async () => {
    const { calls, fetchImpl } = fakeHorde({ checks: [{ done: false }, { done: true }] });
    const horde = new AIHordeProvider({ fetchImpl, sleep, pollIntervalMs: 1 });
    const out = await horde.generateText({ prompt: 'Say hello', systemInstruction: 'Be brief.', maxOutputTokens: 2000 });
    expect(out.text).toBe('Hello from the Horde');
    expect(calls[0].body.params.max_length).toBe(512);
    expect(calls[0].body.prompt).toContain('### User:\nSay hello');
    expect(horde.supportsTextRequest({ prompt: 'x', taskType: 'website_build' })).toBe(false);
    expect(horde.supportsTextRequest({ prompt: 'x', maxOutputTokens: 4000 })).toBe(false);
    expect(horde.supportsTextRequest({ prompt: 'x', maxOutputTokens: 200 })).toBe(true);
  });

  it('is the last image route (registered after every other one, never in the ranked order)', () => {
    const fake = (name: string) => ({ name, capabilities: ['image_generation'] } as any);
    // Registry insertion order: pollinations, cloudflare, hf_space_image, ai-horde.
    const pool = new ImageProviderPool([fake('pollinations'), fake('cloudflare-workers-ai'), fake('hf_space_image'), fake('ai-horde')]);
    // hf_space_image is retired (2026-12-21) and skipped unless named in IMAGE_PROVIDER_FALLBACK_ORDER.
    expect(pool.orderedProviders().map((p) => p.name)).toEqual(['cloudflare-workers-ai', 'pollinations', 'ai-horde']);
  });
});

describe('OpenRouter live free-model list', () => {
  const sample = {
    data: [
      { id: 'google/gemma-4-31b-it:free', pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools'], context_length: 131072 },
      { id: 'vendor/cheap:free', pricing: { prompt: '0', completion: '0.000001' } },
      { id: 'vendor/paid', pricing: { prompt: '0', completion: '0' } },
      { id: 'vendor/small:free', pricing: { prompt: '0', completion: '0', request: '0' }, context_length: 8192 },
    ],
  };

  it('keeps only :free ids whose every price is 0', () => {
    expect(parseFreeModels(sample).map((m) => m.id)).toEqual(['google/gemma-4-31b-it:free', 'vendor/small:free']);
  });

  it('keeps a still-listed model and otherwise picks a tool-capable one', () => {
    const models = parseFreeModels(sample);
    expect(pickFreeModel('vendor/small:free', models)).toBe('vendor/small:free');
    expect(pickFreeModel('retired/model:free', models)).toBe('google/gemma-4-31b-it:free');
    expect(pickFreeModel('x:free', [])).toBeUndefined();
  });

  it('reads the public models API once per cache window', async () => {
    resetOpenRouterFreeModelCache();
    const fetchImpl = jest.fn(async () => new Response(JSON.stringify(sample), { status: 200 }));
    await listOpenRouterFreeModels(fetchImpl as any, 1000, 1000);
    await listOpenRouterFreeModels(fetchImpl as any, 1000, 2000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((fetchImpl.mock.calls[0] as any)[0]).toBe('https://openrouter.ai/api/v1/models');
    resetOpenRouterFreeModelCache();
  });
});

describe('Groq free plan default model', () => {
  it('defaults to a model served on the Free plan (Llama is Enterprise-only now)', async () => {
    const old = process.env.GROQ_MODEL;
    delete process.env.GROQ_MODEL;
    try {
      const groq = new GroqProvider();
      await groq.initialize({ name: 'groq', apiKey: 'test', timeout: 1000 });
      expect((groq as any).model).toBe('openai/gpt-oss-20b');
    } finally {
      if (old !== undefined) process.env.GROQ_MODEL = old;
    }
  });
});
