import { OpenRouterProvider, OPENROUTER_DEFAULT_FREE_MODEL } from './openrouter/OpenRouterProvider';
import { HuggingFaceProvider, HUGGINGFACE_DEFAULT_MODEL } from './huggingface/HuggingFaceProvider';
import { GeminiProvider, isFreeGeminiModel, normalizeGeminiError } from './gemini/GeminiProvider';
import { ProviderPool } from './ProviderPool';

const FAKE_KEY = 'sk-test-not-a-real-key-1234567890';

async function openRouter(post: jest.Mock, model = ''): Promise<OpenRouterProvider> {
  const provider = new OpenRouterProvider();
  await provider.initialize({ name: 'openrouter', apiKey: FAKE_KEY, timeout: 1000, models: { text: model } });
  Object.assign((provider as any).client, { post });
  return provider;
}

async function huggingFace(post: jest.Mock, model = ''): Promise<HuggingFaceProvider> {
  const provider = new HuggingFaceProvider();
  await provider.initialize({ name: 'huggingface', apiKey: FAKE_KEY, timeout: 1000, models: { text: model } });
  Object.assign((provider as any).client, { post });
  return provider;
}

const chat = (text: string, model = 'm') => ({ data: { model, choices: [{ message: { content: text }, finish_reason: 'stop' }] } });
const httpError = (status: number, message = 'limit', headers: Record<string, string> = {}) => ({
  response: { status, headers, data: { error: { message } } },
  config: { headers: { Authorization: `Bearer ${FAKE_KEY}` } },
});

describe('OpenRouterProvider (free :free models only)', () => {
  it('defaults to a free model and calls chat completions', async () => {
    const post = jest.fn().mockResolvedValue(chat('hi there'));
    const provider = await openRouter(post);
    const out = await provider.generateText({ prompt: 'hi', maxOutputTokens: 16 });
    expect(out.text).toBe('hi there');
    expect(post).toHaveBeenCalledWith('/chat/completions', expect.objectContaining({ model: OPENROUTER_DEFAULT_FREE_MODEL, max_tokens: 16 }));
  });

  it('refuses a paid default model at initialize time', async () => {
    const provider = new OpenRouterProvider();
    await expect(provider.initialize({ name: 'openrouter', apiKey: FAKE_KEY, timeout: 1000, models: { text: 'openai/gpt-4o' } }))
      .rejects.toMatchObject({ code: 'PAID_MODEL_BLOCKED' });
    await expect(provider.initialize({ name: 'openrouter', apiKey: FAKE_KEY, timeout: 1000, models: { text: 'openrouter/auto' } }))
      .rejects.toMatchObject({ code: 'PAID_MODEL_BLOCKED' });
  });

  it('replaces a paid per-request model with the free default', async () => {
    const post = jest.fn().mockResolvedValue(chat('ok'));
    const provider = await openRouter(post);
    await provider.generateText({ prompt: 'hi', model: 'anthropic/claude-sonnet-4' });
    expect(post.mock.calls[0][1].model).toBe(OPENROUTER_DEFAULT_FREE_MODEL);
    await provider.generateText({ prompt: 'hi', model: 'google/gemma-4-26b-a4b-it:free' });
    expect(post.mock.calls[1][1].model).toBe('google/gemma-4-26b-a4b-it:free');
  });

  it.each([429, 402])('maps HTTP %s to a quota error the Pool falls back on, without leaking the key', async (status) => {
    const provider = await openRouter(jest.fn().mockRejectedValue(httpError(status, 'Rate limit exceeded: free-models-per-day', { 'retry-after': '30' })));
    const error: any = await provider.generateText({ prompt: 'hi' }).catch((e) => e);
    expect(error).toMatchObject({ statusCode: 429, code: 'QUOTA_EXCEEDED', upstreamStatus: status, retryAfterMs: 30000 });
    expect(JSON.stringify(error)).not.toContain(FAKE_KEY);
    expect(String(error.message)).not.toContain(FAKE_KEY);
  });

  it('treats a 200 reply carrying an inline 429 error as quota exhaustion', async () => {
    const provider = await openRouter(jest.fn().mockResolvedValue({ data: { error: { code: 429, message: 'upstream rate limited' } } }));
    await expect(provider.generateText({ prompt: 'hi' })).rejects.toMatchObject({ statusCode: 429, code: 'QUOTA_EXCEEDED' });
  });

  it('keeps non-quota HTTP errors non-retryable for the Pool (401)', async () => {
    const provider = await openRouter(jest.fn().mockRejectedValue(httpError(401, 'No auth credentials found')));
    await expect(provider.generateText({ prompt: 'hi' })).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('HuggingFaceProvider (allow-listed small models)', () => {
  const originalEnv = process.env;
  afterEach(() => { process.env = originalEnv; });

  it('uses the default allow-listed model', async () => {
    const post = jest.fn().mockResolvedValue(chat('salam'));
    const provider = await huggingFace(post);
    const out = await provider.generateText({ prompt: 'hi' });
    expect(out.text).toBe('salam');
    expect(post.mock.calls[0][1].model).toBe(HUGGINGFACE_DEFAULT_MODEL);
    // No billing-redirect header is ever configured.
    const headers = (provider as any).client.defaults.headers;
    expect(JSON.stringify(headers)).not.toMatch(/bill-to/i);
  });

  it('blocks models outside the allow-list and honors HUGGINGFACE_FREE_MODELS', async () => {
    const provider = new HuggingFaceProvider();
    await expect(provider.initialize({ name: 'huggingface', apiKey: FAKE_KEY, timeout: 1000, models: { text: 'deepseek-ai/DeepSeek-R1' } }))
      .rejects.toMatchObject({ code: 'PAID_MODEL_BLOCKED' });
    process.env = { ...originalEnv, HUGGINGFACE_FREE_MODELS: 'Qwen/Qwen2.5-7B-Instruct' };
    expect(provider.isFreeModel('Qwen/Qwen2.5-7B-Instruct')).toBe(true);
    expect(provider.isFreeModel(HUGGINGFACE_DEFAULT_MODEL)).toBe(false);
  });

  it('maps 402 (monthly free credits used up) to quota exhaustion', async () => {
    const provider = await huggingFace(jest.fn().mockRejectedValue(httpError(402, 'You have exceeded your monthly included credits')));
    await expect(provider.generateText({ prompt: 'hi' })).rejects.toMatchObject({ statusCode: 429, code: 'QUOTA_EXCEEDED', upstreamStatus: 402 });
  });
});

describe('Gemini free-only guard and error normalization', () => {
  it('allows Flash / Flash-Lite / Gemma and blocks Pro, Ultra and media models', () => {
    expect(isFreeGeminiModel('gemini-2.5-flash')).toBe(true);
    expect(isFreeGeminiModel('gemini-2.5-flash-lite')).toBe(true);
    expect(isFreeGeminiModel('models/gemma-3-27b-it')).toBe(true);
    expect(isFreeGeminiModel('gemini-2.5-pro')).toBe(false);
    expect(isFreeGeminiModel('gemini-3-pro-preview')).toBe(false);
    expect(isFreeGeminiModel('gemini-2.5-flash-image')).toBe(false);
    expect(isFreeGeminiModel('imagen-4.0-generate-001')).toBe(false);
    expect(isFreeGeminiModel('gpt-4o')).toBe(false);
  });

  it('refuses a paid default model', async () => {
    await expect(new GeminiProvider().initialize({ name: 'gemini', apiKey: 'AIzaTEST', timeout: 1000, models: { text: 'gemini-2.5-pro' } }))
      .rejects.toMatchObject({ code: 'PAID_MODEL_BLOCKED' });
  });

  it('turns 429 RESOURCE_EXHAUSTED into a retryable quota error and redacts keys', () => {
    const key = 'AIzaFAKEFAKEFAKEFAKEFAKE';
    const error: any = normalizeGeminiError({
      response: { status: 429, data: { error: { status: 'RESOURCE_EXHAUSTED', message: `Quota exceeded for ${key}` } } },
      config: { headers: { 'x-goog-api-key': key } },
    });
    expect(error).toMatchObject({ statusCode: 429, code: 'RESOURCE_EXHAUSTED' });
    expect(JSON.stringify(error)).not.toContain(key);
    expect(error.message).not.toContain(key);
  });

  it('falls back to the free default when a paid model is requested per call', async () => {
    const provider = new GeminiProvider();
    await provider.initialize({ name: 'gemini', apiKey: 'AIzaTEST', timeout: 1000 });
    const post = jest.fn().mockResolvedValue({ data: { candidates: [{ content: { parts: [{ text: 'ok' }] } }] } });
    Object.assign((provider as any).client, { post });
    await provider.generateText({ prompt: 'hi', model: 'gemini-2.5-pro' });
    expect(post.mock.calls[0][0]).toBe('/models/gemini-3.5-flash-lite:generateContent');
  });
});

describe('ProviderPool fallback across the new free text routes', () => {
  const originalEnv = process.env;
  beforeEach(() => {
    process.env = { ...originalEnv, TEXT_PROVIDER_FALLBACK_ORDER: 'gemini,openrouter,huggingface' };
    delete process.env.PROVIDER_POOL_MAX_ATTEMPTS;
  });
  afterAll(() => { process.env = originalEnv; });

  it('Gemini 429 → OpenRouter 429 → Hugging Face answers', async () => {
    const gemini = new GeminiProvider();
    await gemini.initialize({ name: 'gemini', apiKey: 'AIzaTEST', timeout: 1000 });
    Object.assign((gemini as any).client, {
      post: jest.fn().mockRejectedValue({ response: { status: 429, data: { error: { status: 'RESOURCE_EXHAUSTED' } } } }),
    });
    const or = await openRouter(jest.fn().mockRejectedValue(httpError(429)));
    const hfPost = jest.fn().mockResolvedValue(chat('from hf'));
    const hf = await huggingFace(hfPost);

    const out = await new ProviderPool([hf, or, gemini]).generateText({ prompt: 'hello', model: 'openai/gpt-4o' });
    expect(out.text).toBe('from hf');
    expect(hfPost.mock.calls[0][1].model).toBe(HUGGINGFACE_DEFAULT_MODEL);
    expect(out.metadata?.providerPool).toMatchObject({
      selectedProvider: 'huggingface',
      attempts: [
        { provider: 'gemini', outcome: 'quota_exhausted', statusCode: 429 },
        { provider: 'openrouter', outcome: 'quota_exhausted', statusCode: 429 },
        { provider: 'huggingface', outcome: 'success' },
      ],
    });
  });

  it('reports PROVIDER_POOL_EXHAUSTED when every free route is out of quota', async () => {
    const or = await openRouter(jest.fn().mockRejectedValue(httpError(429)));
    const hf = await huggingFace(jest.fn().mockRejectedValue(httpError(402)));
    await expect(new ProviderPool([or, hf]).generateText({ prompt: 'hello' }))
      .rejects.toMatchObject({ code: 'PROVIDER_POOL_EXHAUSTED' });
  });
});
