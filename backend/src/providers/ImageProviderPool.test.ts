import { ImageProviderPool } from './ImageProviderPool';
import { IProvider, GeneratedContent } from './interfaces/IProvider';
import { PollinationsProvider, resetPollinationsGates } from './pollinations/PollinationsProvider';

const image = (id: string): GeneratedContent => ({ id, url: `https://img/${id}`, format: 'image/jpeg', size: 1 });

function mockImageProvider(name: string, generateImage: jest.Mock, healthy = true): IProvider {
  return {
    name,
    capabilities: ['image_generation'],
    initialize: jest.fn(),
    generateImage,
    generateVideo: jest.fn(),
    generateAudio: jest.fn(),
    synthesizeSpeech: jest.fn(),
    healthCheck: jest.fn().mockResolvedValue(healthy),
    getRateLimit: jest.fn().mockResolvedValue({ remaining: 0, resetTime: 0, limit: 0 }),
    validateInput: jest.fn().mockResolvedValue({ valid: true }),
    validateCredentials: jest.fn().mockResolvedValue(true),
  };
}

describe('ImageProviderPool', () => {
  const originalEnv = process.env;
  beforeEach(() => { process.env = { ...originalEnv }; delete process.env.IMAGE_PROVIDER_FALLBACK_ORDER; });
  afterAll(() => { process.env = originalEnv; });

  it('orders Cloudflare Workers AI ahead of Pollinations by default', async () => {
    const pollinations = mockImageProvider('pollinations', jest.fn().mockResolvedValue(image('p')));
    const cloudflare = mockImageProvider('cloudflare-workers-ai', jest.fn().mockResolvedValue(image('c')));
    const pool = new ImageProviderPool([pollinations, cloudflare]);
    expect(pool.orderedProviders().map((p) => p.name)).toEqual(['cloudflare-workers-ai', 'pollinations']);
    const out = await pool.generateImage({ prompt: 'castle' });
    expect(out.id).toBe('c');
    expect(pollinations.generateImage).not.toHaveBeenCalled();
  });

  it('honours IMAGE_PROVIDER_FALLBACK_ORDER', () => {
    process.env.IMAGE_PROVIDER_FALLBACK_ORDER = 'pollinations,cloudflare-workers-ai';
    const pool = new ImageProviderPool([
      mockImageProvider('cloudflare-workers-ai', jest.fn()),
      mockImageProvider('pollinations', jest.fn()),
    ]);
    expect(pool.orderedProviders().map((p) => p.name)).toEqual(['pollinations', 'cloudflare-workers-ai']);
  });

  it.each([
    ['quota', { statusCode: 429, code: 'QUOTA_EXCEEDED', quotaExhausted: true }, 'quota_exhausted'],
    ['capacity', { statusCode: 429, code: 'MODEL_RATE_LIMITED' }, 'rate_limited'],
    ['timeout', { statusCode: 408, code: 'ETIMEDOUT' }, 'transient_error'],
    ['auth', { statusCode: 401, code: 'CLOUDFLARE_AI_AUTH_FAILED' }, 'unavailable'],
  ])('falls back to Pollinations on Cloudflare %s errors', async (_label, error, outcome) => {
    const cloudflare = mockImageProvider('cloudflare-workers-ai', jest.fn().mockRejectedValue(Object.assign(new Error('x'), error)));
    const pollinations = mockImageProvider('pollinations', jest.fn().mockResolvedValue(image('p')));
    const out = await new ImageProviderPool([cloudflare, pollinations]).generateImage({ prompt: 'castle' });
    expect(out.id).toBe('p');
    expect(out.metadata?.imagePool?.attempts[0]).toMatchObject({ provider: 'cloudflare-workers-ai', outcome });
  });

  it('rejects empty prompts without calling any provider', async () => {
    const cloudflare = mockImageProvider('cloudflare-workers-ai', jest.fn());
    await expect(new ImageProviderPool([cloudflare]).generateImage({ prompt: ' ' }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT', statusCode: 400 });
    expect(cloudflare.generateImage).not.toHaveBeenCalled();
  });

  it('does not continue after a job cancellation', async () => {
    const cloudflare = mockImageProvider('cloudflare-workers-ai', jest.fn().mockRejectedValue({ code: 'JOB_CANCELLED' }));
    const pollinations = mockImageProvider('pollinations', jest.fn());
    await expect(new ImageProviderPool([cloudflare, pollinations]).generateImage({ prompt: 'x' }))
      .rejects.toMatchObject({ code: 'JOB_CANCELLED' });
    expect(pollinations.generateImage).not.toHaveBeenCalled();
  });

  it('reports exhaustion with every attempt when all providers fail', async () => {
    const pool = new ImageProviderPool([
      mockImageProvider('cloudflare-workers-ai', jest.fn().mockRejectedValue({ statusCode: 429, code: 'QUOTA_EXCEEDED' })),
      mockImageProvider('pollinations', jest.fn().mockRejectedValue({ statusCode: 503 })),
    ]);
    await expect(pool.generateImage({ prompt: 'x' })).rejects.toMatchObject({
      code: 'IMAGE_PROVIDER_POOL_EXHAUSTED',
      statusCode: 503,
      attempts: [
        { provider: 'cloudflare-workers-ai', outcome: 'quota_exhausted' },
        { provider: 'pollinations', outcome: 'transient_error' },
      ],
    });
  });

  it('is healthy when any image provider is healthy and supports image generation only', async () => {
    const pool = new ImageProviderPool([
      mockImageProvider('cloudflare-workers-ai', jest.fn(), false),
      mockImageProvider('pollinations', jest.fn(), true),
    ]);
    expect(await pool.healthCheck()).toBe(true);
    expect((await pool.validateInput('text_generation', { prompt: 'x' })).valid).toBe(false);
    await expect(pool.synthesizeSpeech({ text: 'x' })).rejects.toThrow('Image Pool');
  });

  describe('with the real Pollinations adapter (mocked fetch)', () => {
    let fetchSpy: jest.SpyInstance;
    beforeEach(() => { resetPollinationsGates(); fetchSpy = jest.spyOn(global, 'fetch'); });
    afterEach(() => { fetchSpy.mockRestore(); resetPollinationsGates(); });

    async function realPollinations(): Promise<PollinationsProvider> {
      const provider = new PollinationsProvider();
      await provider.initialize({ name: 'pollinations', timeout: 1000 });
      return provider;
    }

    it('falls back to Agnes when Pollinations answers 402 "Free limit reached"', async () => {
      process.env.IMAGE_PROVIDER_FALLBACK_ORDER = 'pollinations,agnes';
      fetchSpy.mockResolvedValue(new Response(new Uint8Array([0xff, 0xd8]), {
        status: 402, headers: { 'content-type': 'image/jpeg', 'retry-after': '41' },
      }));
      const agnes = mockImageProvider('agnes', jest.fn().mockResolvedValue(image('a')));
      const pool = new ImageProviderPool([await realPollinations(), agnes]);
      const out = await pool.generateImage({ prompt: 'castle', size: '512x512' });
      expect(out.id).toBe('a');
      expect(out.metadata?.imagePool.attempts[0]).toMatchObject({ provider: 'pollinations', outcome: 'rate_limited', statusCode: 429, code: 'MODEL_RATE_LIMITED' });
    });

    it('serves the second image within 45 s from the next provider without calling Pollinations again', async () => {
      process.env.IMAGE_PROVIDER_FALLBACK_ORDER = 'pollinations,agnes';
      fetchSpy.mockResolvedValue(new Response(new Uint8Array([0xff, 0xd8]), { status: 200, headers: { 'content-type': 'image/jpeg' } }));
      const agnes = mockImageProvider('agnes', jest.fn().mockResolvedValue(image('a')));
      const pool = new ImageProviderPool([await realPollinations(), agnes]);
      const first = await pool.generateImage({ prompt: 'one' });
      expect(first.url.startsWith('data:image/jpeg;base64,')).toBe(true);
      const second = await pool.generateImage({ prompt: 'two' });
      expect(second.id).toBe('a');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });
});
