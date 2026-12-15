import { CloudflareWorkersAIProvider, nextUtcMidnight, CLOUDFLARE_DEFAULT_MODELS } from './CloudflareWorkersAIProvider';
import { ImageProviderPool } from '../ImageProviderPool';
import { PollinationsProvider, resetPollinationsGates } from '../pollinations/PollinationsProvider';

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const TOKEN = 'test-token-not-real';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

async function makeProvider(fetchImpl: jest.Mock, extra: Record<string, unknown> = {}, now?: () => number) {
  const provider = new CloudflareWorkersAIProvider({
    accountId: ACCOUNT, apiToken: TOKEN, fetchImpl: fetchImpl as unknown as typeof fetch, now, ...extra,
  });
  await provider.initialize({ name: 'cloudflare-workers-ai', timeout: 1000 });
  return provider;
}

describe('CloudflareWorkersAIProvider', () => {
  const originalEnv = process.env;
  beforeEach(() => { process.env = { ...originalEnv }; });
  afterAll(() => { process.env = originalEnv; });

  it('is disabled cleanly when credentials are missing', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_API_TOKEN;
    expect(CloudflareWorkersAIProvider.isConfigured()).toBe(false);
    expect(CloudflareWorkersAIProvider.isConfigured({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_API_TOKEN: '' })).toBe(false);
    expect(CloudflareWorkersAIProvider.isConfigured({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_API_TOKEN: 'x' })).toBe(true);
    await expect(new CloudflareWorkersAIProvider().initialize({ name: 'cf', timeout: 1000 })).rejects.toThrow('CLOUDFLARE_ACCOUNT_ID');
    await expect(new CloudflareWorkersAIProvider({ accountId: 'not-an-id', apiToken: TOKEN })
      .initialize({ name: 'cf', timeout: 1000 })).rejects.toThrow('32-character');
  });

  it('enables image only by default and optional capabilities on request', async () => {
    const fetchImpl = jest.fn();
    expect((await makeProvider(fetchImpl)).capabilities).toEqual(['image_generation']);
    const all = await makeProvider(fetchImpl, { enableText: true, enableSpeechToText: true, enableTextToSpeech: true });
    expect(all.capabilities).toEqual(['image_generation', 'text_generation', 'speech_to_text', 'text_to_speech']);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses paid-only or malformed model overrides', async () => {
    const provider = new CloudflareWorkersAIProvider({ accountId: ACCOUNT, apiToken: TOKEN, fetchImpl: jest.fn() as any });
    await provider.initialize({
      name: 'cf', timeout: 1000,
      models: { text: '@cf/moonshotai/kimi-k2.6', image: '../../etc/passwd', stt: '@cf/zai-org/glm-5.2' },
    });
    expect(provider.getModels()).toMatchObject({
      text: CLOUDFLARE_DEFAULT_MODELS.text, image: CLOUDFLARE_DEFAULT_MODELS.image, stt: CLOUDFLARE_DEFAULT_MODELS.stt,
    });
  });

  it('generates a flux-1-schnell image as a base64 JPEG data URL', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, { success: true, errors: [], result: { image: jpeg } }));
    const provider = await makeProvider(fetchImpl);

    const image = await provider.generateImage({ prompt: '  a golden portal  ', steps: 20, seed: 3 });

    expect(image.url).toBe(`data:image/jpeg;base64,${jpeg}`);
    expect(image.format).toBe('image/jpeg');
    expect(image.size).toBe(7);
    expect(image.metadata).toMatchObject({ provider: 'cloudflare-workers-ai', model: CLOUDFLARE_DEFAULT_MODELS.image, steps: 8, ignoredParams: ['seed'] });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/black-forest-labs/flux-1-schnell`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body)).toEqual({ prompt: 'a golden portal', steps: 8 });
  });

  it('defaults to 4 steps and truncates prompts above 2048 characters', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, { success: true, result: { image: 'AAAA' } }));
    const provider = await makeProvider(fetchImpl);
    const image = await provider.generateImage({ prompt: 'x'.repeat(3000) });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.steps).toBe(4);
    expect(body.prompt).toHaveLength(2048);
    expect(image.metadata?.promptTruncated).toBe(true);
  });

  it('rejects empty prompts without calling the API', async () => {
    const fetchImpl = jest.fn();
    const provider = await makeProvider(fetchImpl);
    await expect(provider.generateImage({ prompt: '  ' })).rejects.toMatchObject({ code: 'INVALID_INPUT', statusCode: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps the daily neuron limit to a non-retryable quota error with a cooldown until 00:00 UTC', async () => {
    let now = Date.UTC(2026, 11, 6, 17, 30, 0);
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(429, {
      success: false, result: {},
      errors: [{ code: 3036, message: 'You have used up your daily free allocation of 10,000 neurons.' }],
    }));
    const provider = await makeProvider(fetchImpl, {}, () => now);

    await expect(provider.generateImage({ prompt: 'castle' })).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED', statusCode: 429, retryable: false, quotaExhausted: true, cloudflareCode: 3036,
      cooldownUntil: Date.UTC(2026, 11, 7, 0, 0, 0),
    });
    expect(await provider.healthCheck()).toBe(false);
    expect((await provider.getRateLimit()).resetTime).toBe(Date.UTC(2026, 11, 7));

    // Further calls fail fast without spending a request.
    await expect(provider.generateImage({ prompt: 'castle' })).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // After 00:00 UTC the provider is usable again.
    now = Date.UTC(2026, 11, 7, 0, 0, 1);
    expect(await provider.healthCheck()).toBe(true);
    fetchImpl.mockResolvedValueOnce(jsonResponse(200, { success: true, result: { image: 'AAAA' } }));
    await expect(provider.generateImage({ prompt: 'castle' })).resolves.toMatchObject({ format: 'image/jpeg' });
  });

  it('maps capacity errors to a non-retryable rate limit with a short configurable cooldown', async () => {
    let now = 1_000_000;
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(429, {
      success: false, errors: [{ code: 3040, message: 'Capacity temporarily exceeded, please try again.' }],
    }));
    const provider = await makeProvider(fetchImpl, { capacityCooldownMs: 30000 }, () => now);
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toMatchObject({
      code: 'MODEL_RATE_LIMITED', statusCode: 429, retryable: false, cloudflareCode: 3040,
    });
    expect(provider.getCooldownRemainingMs()).toBe(30000);
    now += 30001;
    expect(provider.isCoolingDown()).toBe(false);
  });

  it('maps timeouts, upstream errors and auth failures distinctly', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const provider = await makeProvider(jest.fn().mockRejectedValue(abort));
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'ETIMEDOUT', statusCode: 408, retryable: true });

    const upstream = await makeProvider(jest.fn().mockResolvedValue(jsonResponse(502, { success: false, errors: [] })));
    await expect(upstream.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'CLOUDFLARE_AI_UPSTREAM_ERROR', retryable: true });

    const auth = await makeProvider(jest.fn().mockResolvedValue(jsonResponse(401, { success: false, errors: [{ code: 10000, message: 'Authentication error' }] })));
    await expect(auth.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'CLOUDFLARE_AI_AUTH_FAILED', statusCode: 401, retryable: false });

    const deprecated = await makeProvider(jest.fn().mockResolvedValue(jsonResponse(410, { success: false, errors: [{ code: 5028, message: 'Model has been deprecated' }] })));
    await expect(deprecated.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'CLOUDFLARE_AI_MODEL_UNAVAILABLE', statusCode: 410 });
  });

  it('aborts a hung request after the configured timeout', async () => {
    const fetchImpl = jest.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }));
    const provider = new CloudflareWorkersAIProvider({ accountId: ACCOUNT, apiToken: TOKEN, fetchImpl: fetchImpl as any });
    await provider.initialize({ name: 'cf', timeout: 20 });
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'ETIMEDOUT' });
  });

  it('never includes the API token in error messages', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new Error(`socket closed for Bearer ${TOKEN}`));
    const provider = await makeProvider(fetchImpl);
    const error = await provider.generateImage({ prompt: 'x' }).catch((e) => e);
    expect(String(error.message)).not.toContain(TOKEN);
    expect(JSON.stringify(error)).not.toContain(TOKEN);
  });

  it('generates text through the messages API when enabled', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, {
      success: true, result: { response: 'Hello there', usage: { neurons: 0.34 } },
    }));
    const provider = await makeProvider(fetchImpl, { enableText: true });
    const out = await provider.generateText({ prompt: 'hi', systemInstruction: 'be brief', temperature: 0.2, maxOutputTokens: 50 });
    expect(out.text).toBe('Hello there');
    expect(out.metadata).toMatchObject({ model: CLOUDFLARE_DEFAULT_MODELS.text, neurons: 0.34 });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
      messages: [{ role: 'system', content: 'be brief' }, { role: 'user', content: 'hi' }], max_tokens: 50, temperature: 0.2,
    });

    const disabled = await makeProvider(jest.fn());
    await expect(disabled.generateText({ prompt: 'hi' })).rejects.toMatchObject({ code: 'CAPABILITY_NOT_SUPPORTED' });
  });

  it('reads OpenAI-style choices when result.response is absent', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, {
      success: true, result: { choices: [{ message: { content: 'From choices' } }] },
    }));
    const provider = await makeProvider(fetchImpl, { enableText: true });
    expect((await provider.generateText({ prompt: 'hi' })).text).toBe('From choices');
  });

  it('transcribes base64 audio with whisper when enabled', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, {
      success: true, result: { text: 'Hello from Sina Studio.', word_count: 4, transcription_info: { language: 'en', duration: 1.5 } },
    }));
    const provider = await makeProvider(fetchImpl, { enableSpeechToText: true });
    const out = await provider.transcribeSpeech({ audio: Buffer.from('fake-mp3'), language: 'en' });
    expect(out.text).toBe('Hello from Sina Studio.');
    expect(out.metadata).toMatchObject({ model: CLOUDFLARE_DEFAULT_MODELS.stt, language: 'en', wordCount: 4 });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ audio: Buffer.from('fake-mp3').toString('base64'), language: 'en' });

    const small = await makeProvider(jest.fn(), { enableSpeechToText: true, maxAudioBytes: 4 });
    await expect(small.transcribeSpeech({ audio: Buffer.from('too-large-audio') })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('synthesizes English speech from a binary MP3 response and rejects Persian honestly', async () => {
    const mp3 = Buffer.from([0x49, 0x44, 0x33, 4, 0]);
    const fetchImpl = jest.fn().mockResolvedValue(new Response(mp3, { status: 200, headers: { 'content-type': 'audio/mpeg' } }));
    const provider = await makeProvider(fetchImpl, { enableTextToSpeech: true });
    const out = await provider.synthesizeSpeech({ text: 'Hello', voice: 'luna', language: 'en-US' });
    expect(out.format).toBe('audio/mpeg');
    expect(out.url).toBe(`data:audio/mpeg;base64,${mp3.toString('base64')}`);
    expect(out.size).toBe(5);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ text: 'Hello', encoding: 'mp3', speaker: 'luna' });

    await expect(provider.synthesizeSpeech({ text: 'سلام', language: 'fa' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect((await provider.validateInput('text_to_speech', { text: 'سلام', language: 'fa' })).errors?.[0]).toContain('not supported');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('validates credentials against the model catalog without spending neurons', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, { success: true, result: [] }));
    const provider = await makeProvider(fetchImpl);
    expect(await provider.validateCredentials()).toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toContain('/ai/models/search?per_page=1');
    expect(fetchImpl.mock.calls[0][1].method).toBe('GET');
  });

  it('uses the global fetch when no fetch implementation is injected', async () => {
    const original = global.fetch;
    const mocked = jest.fn().mockResolvedValue(jsonResponse(200, { success: true, result: { image: 'AAAA' } }));
    global.fetch = mocked as unknown as typeof fetch;
    try {
      const provider = new CloudflareWorkersAIProvider({ accountId: ACCOUNT, apiToken: TOKEN });
      await provider.initialize({ name: 'cf', timeout: 1000 });
      await provider.generateImage({ prompt: 'x' });
      expect(mocked).toHaveBeenCalledTimes(1);
    } finally {
      global.fetch = original;
    }
  });

  it('computes the next UTC midnight', () => {
    expect(nextUtcMidnight(Date.UTC(2026, 11, 31, 23, 59))).toBe(Date.UTC(2027, 0, 1));
    expect(nextUtcMidnight(Date.UTC(2026, 11, 6, 0, 0))).toBe(Date.UTC(2026, 11, 7));
  });
});

describe('Cloudflare primary with Pollinations fallback', () => {
  const originalEnv = process.env;
  let pollinationsFetch: jest.SpyInstance;
  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.IMAGE_PROVIDER_FALLBACK_ORDER;
    // Pollinations' 45 s gate is covered in its own tests; disable it here.
    process.env.POLLINATIONS_MIN_INTERVAL_MS = '0';
    resetPollinationsGates();
    pollinationsFetch = jest.spyOn(global, 'fetch').mockImplementation(async () =>
      new Response(new Uint8Array([0xff, 0xd8]), { status: 200, headers: { 'content-type': 'image/jpeg' } }));
  });
  afterEach(() => { pollinationsFetch.mockRestore(); resetPollinationsGates(); });
  afterAll(() => { process.env = originalEnv; });

  it('uses Cloudflare first and Pollinations after the daily quota is exhausted', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(jsonResponse(200, { success: true, result: { image: 'AAAA' } }))
      .mockResolvedValueOnce(jsonResponse(429, { success: false, errors: [{ code: 3036, message: 'daily free allocation of 10,000 neurons' }] }));
    const cloudflare = await makeProvider(fetchImpl);
    const pollinations = new PollinationsProvider();
    await pollinations.initialize({ name: 'pollinations', timeout: 1000 });
    const pool = new ImageProviderPool([pollinations, cloudflare]);

    const first = await pool.generateImage({ prompt: 'castle' });
    expect(first.metadata?.imagePool).toMatchObject({ selectedProvider: 'cloudflare-workers-ai' });

    const second = await pool.generateImage({ prompt: 'castle' });
    expect(second.url).toBe('data:image/jpeg;base64,/9g=');
    expect(second.metadata?.sourceUrl).toContain('image.pollinations.ai/prompt/');
    expect(second.metadata?.imagePool).toMatchObject({
      selectedProvider: 'pollinations',
      attempts: [
        { provider: 'cloudflare-workers-ai', outcome: 'quota_exhausted', statusCode: 429, code: 'QUOTA_EXCEEDED' },
        { provider: 'pollinations', outcome: 'success' },
      ],
    });

    // During the cooldown Cloudflare is skipped without another network call.
    const third = await pool.generateImage({ prompt: 'castle' });
    expect(third.metadata?.imagePool).toMatchObject({ selectedProvider: 'pollinations' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(pollinationsFetch).toHaveBeenCalledTimes(2);
  });
});
