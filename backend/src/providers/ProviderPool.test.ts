import { ProviderPool } from './ProviderPool';
import { IProvider, GeneratedContent } from './interfaces/IProvider';
import { PollinationsProvider, resetPollinationsGates } from './pollinations/PollinationsProvider';

const output = (text: string): GeneratedContent => ({
  id: text, url: '', format: 'text/plain', size: text.length, text,
});

function mockProvider(name: string, generateText: jest.Mock): IProvider {
  return {
    name,
    capabilities: ['text_generation'],
    initialize: jest.fn(),
    generateImage: jest.fn(),
    generateVideo: jest.fn(),
    generateAudio: jest.fn(),
    synthesizeSpeech: jest.fn(),
    generateText,
    healthCheck: jest.fn().mockResolvedValue(true),
    getRateLimit: jest.fn().mockResolvedValue({ remaining: 0, resetTime: 0, limit: 0 }),
    validateInput: jest.fn().mockResolvedValue({ valid: true }),
    validateCredentials: jest.fn().mockResolvedValue(true),
  };
}

describe('ProviderPool', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, TEXT_PROVIDER_FALLBACK_ORDER: 'gemini,nvidia-nim', PROVIDER_POOL_MAX_ATTEMPTS: '3' };
  });

  afterAll(() => { process.env = originalEnv; });

  it('falls back from Gemini quota exhaustion to NVIDIA NIM', async () => {
    const gemini = mockProvider('gemini', jest.fn().mockRejectedValue({
      response: { status: 429 }, code: 'ERR_BAD_REQUEST',
    }));
    const nvidia = mockProvider('nvidia-nim', jest.fn().mockResolvedValue(output('NIM answer')));
    const pool = new ProviderPool([nvidia, gemini]);

    const result = await pool.generateText({ prompt: 'hello' });

    expect(gemini.generateText).toHaveBeenCalledTimes(1);
    expect(nvidia.generateText).toHaveBeenCalledTimes(1);
    expect(result.text).toBe('NIM answer');
    expect(result.metadata?.providerPool).toMatchObject({ selectedProvider: 'nvidia-nim' });
  });

  it('does not fallback on authentication failures', async () => {
    const gemini = mockProvider('gemini', jest.fn().mockRejectedValue({
      response: { status: 401 }, code: 'ERR_BAD_REQUEST',
    }));
    const nvidia = mockProvider('nvidia-nim', jest.fn().mockResolvedValue(output('must not run')));
    const pool = new ProviderPool([gemini, nvidia]);

    await expect(pool.generateText({ prompt: 'hello' })).rejects.toMatchObject({ response: { status: 401 } });
    expect(nvidia.generateText).not.toHaveBeenCalled();
  });

  it('does not fallback for invalid prompts', async () => {
    const gemini = mockProvider('gemini', jest.fn());
    const nvidia = mockProvider('nvidia-nim', jest.fn());
    const pool = new ProviderPool([gemini, nvidia]);

    await expect(pool.generateText({ prompt: '   ' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(gemini.generateText).not.toHaveBeenCalled();
    expect(nvidia.generateText).not.toHaveBeenCalled();
  });

  it('respects the configured provider order regardless of registration order', async () => {
    const gemini = mockProvider('gemini', jest.fn().mockResolvedValue(output('Gemini answer')));
    const nvidia = mockProvider('nvidia-nim', jest.fn().mockResolvedValue(output('NIM answer')));
    const pool = new ProviderPool([nvidia, gemini]);

    const result = await pool.generateText({ prompt: 'hello' });

    expect(gemini.generateText).toHaveBeenCalledTimes(1);
    expect(nvidia.generateText).not.toHaveBeenCalled();
    expect(result.text).toBe('Gemini answer');
  });

  describe('Pollinations limits', () => {
    beforeEach(() => {
      resetPollinationsGates();
      process.env.TEXT_PROVIDER_FALLBACK_ORDER = 'pollinations,gemini';
      delete process.env.PROVIDER_POOL_MAX_ATTEMPTS;
    });
    afterEach(() => resetPollinationsGates());

    async function pollinations(get: jest.Mock, post: jest.Mock = jest.fn()): Promise<PollinationsProvider> {
      const provider = new PollinationsProvider();
      await provider.initialize({ name: 'pollinations', timeout: 1000 });
      Object.assign((provider as any).textClient, { get, post });
      return provider;
    }

    it('puts Pollinations last for website-builder requests (>1,500 reply tokens) when other providers exist', async () => {
      const get = jest.fn().mockResolvedValue({ data: 'pollinations' });
      const poll = await pollinations(get);
      const gemini = mockProvider('gemini', jest.fn().mockResolvedValue(output('gemini site')));
      const pool = new ProviderPool([poll, gemini]);

      const site = await pool.generateText({ prompt: 'build a site', maxOutputTokens: 8192 });
      expect(site.text).toBe('gemini site');
      expect(get).not.toHaveBeenCalled();

      // Short chat requests keep the configured order (Pollinations first).
      const chat = await pool.generateText({ prompt: 'hi' });
      expect(chat.text).toBe('pollinations');
    });

    it('still uses Pollinations for website-builder requests in a keyless-only setup', async () => {
      const get = jest.fn().mockResolvedValue({ data: 'keyless html' });
      const pool = new ProviderPool([await pollinations(get)]);
      const out = await pool.generateText({ prompt: 'build a site', maxOutputTokens: 8192 });
      expect(out.text).toBe('keyless html');
    });

    it('advances past Pollinations on a 402 free-limit reply and on an oversized prompt', async () => {
      process.env.TEXT_PROVIDER_FALLBACK_ORDER = 'pollinations,gemini';
      const get = jest.fn().mockRejectedValue({ response: { status: 402, headers: { 'retry-after': '40' }, data: 'Free limit reached' } });
      const gemini = mockProvider('gemini', jest.fn().mockResolvedValue(output('gemini')));
      const pool = new ProviderPool([await pollinations(get), gemini]);
      const limited = await pool.generateText({ prompt: 'hi' });
      expect(limited.text).toBe('gemini');
      expect(limited.metadata?.providerPool.attempts[0]).toMatchObject({ provider: 'pollinations', outcome: 'quota_exhausted', statusCode: 429 });

      resetPollinationsGates();
      const post = jest.fn();
      const pool2 = new ProviderPool([await pollinations(jest.fn(), post), gemini]);
      // A long prompt is a poor fit, so it is ordered last; force it first via
      // a provider whose supportsTextRequest is absent to prove the error routes away.
      Object.defineProperty((pool2 as any).providers[0], 'supportsTextRequest', { value: undefined });
      const big = await pool2.generateText({ prompt: 'x'.repeat(17000) });
      expect(big.text).toBe('gemini');
      expect(big.metadata?.providerPool.attempts[0]).toMatchObject({ provider: 'pollinations', outcome: 'input_too_large', statusCode: 413 });
      expect(post).not.toHaveBeenCalled();
    });

    it('exposes the Pollinations wait hint on pool exhaustion so the website builder can wait', async () => {
      const get = jest.fn().mockResolvedValue({ data: 'first' });
      const pool = new ProviderPool([await pollinations(get)]);
      await pool.generateText({ prompt: 'one' });
      const error: any = await pool.generateText({ prompt: 'two' }).catch((e) => e);
      expect(error.code).toBe('PROVIDER_POOL_EXHAUSTED');
      expect(error.cause).toMatchObject({ code: 'MODEL_RATE_LIMITED' });
      expect(error.cause.retryAfterMs).toBeGreaterThan(44000);
      expect(get).toHaveBeenCalledTimes(1);
    });
  });
});
