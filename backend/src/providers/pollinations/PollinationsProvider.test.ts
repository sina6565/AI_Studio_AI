import {
  PollinationsProvider, PollinationsGate, parseImageSize, parseRetryAfterMs, resetPollinationsGates,
  pollinationsImageGate, pollinationsTextGate,
} from './PollinationsProvider';

function imageResponse(status: number, headers: Record<string, string> = {}, body: Uint8Array = new Uint8Array([0xff, 0xd8, 0xff, 0xe0])): Response {
  return new Response(body, { status, headers: { 'content-type': 'image/jpeg', ...headers } });
}

async function makeProvider(): Promise<PollinationsProvider> {
  const provider = new PollinationsProvider();
  await provider.initialize({ name: 'pollinations', timeout: 1000 });
  return provider;
}

describe('PollinationsProvider', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    resetPollinationsGates();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    resetPollinationsGates();
  });

  it('registers keyless text and image generation capabilities', async () => {
    const provider = await makeProvider();
    expect(provider.capabilities).toEqual(['text_generation', 'image_generation']);
    expect(await provider.validateCredentials()).toBe(true);
    expect((await provider.validateInput('image_generation', { prompt: 'a golden portal' })).valid).toBe(true);
    expect((await provider.validateInput('text_generation', { prompt: 'describe a world' })).valid).toBe(true);
  });

  describe('image generation', () => {
    it('verifies the image with a real request and returns it as a data URL', async () => {
      const provider = await makeProvider();
      fetchSpy.mockResolvedValue(imageResponse(200));
      await expect(provider.generateImage({ prompt: '' })).rejects.toThrow('prompt');
      expect(fetchSpy).not.toHaveBeenCalled();

      const image = await provider.generateImage({ prompt: 'golden portal', seed: 7 });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(String(url)).toContain('image.pollinations.ai/prompt/golden%20portal?');
      expect(String(url)).toContain('seed=7');
      expect(init.method).toBe('GET');
      expect(init.signal).toBeDefined();
      expect(image.url).toBe('data:image/jpeg;base64,/9j/4A==');
      expect(image.format).toBe('image/jpeg');
      expect(image.size).toBe(4);
      expect(image.metadata?.sourceUrl).toBe(String(url));
      expect(image.metadata?.apiKeyRequired).toBe(false);
    });

    it('passes a 512x512 size through as width/height (size regex fix)', async () => {
      const provider = await makeProvider();
      fetchSpy.mockResolvedValue(imageResponse(200));
      const image = await provider.generateImage({ prompt: 'portal', size: '512x512' });
      const url = new URL(String(fetchSpy.mock.calls[0][0]));
      expect(url.searchParams.get('width')).toBe('512');
      expect(url.searchParams.get('height')).toBe('512');
      expect(image.metadata).toMatchObject({ width: 512, height: 512 });
    });

    it('parses sizes, clamps to the 768x768 area and ignores malformed values', () => {
      expect(parseImageSize('512x512')).toEqual({ width: 512, height: 512 });
      expect(parseImageSize('1024x1024')).toEqual({ width: 768, height: 768 });
      const wide = parseImageSize('1920x1080')!;
      expect(wide.width * wide.height).toBeLessThanOrEqual(768 * 768);
      expect(wide.width).toBeGreaterThan(wide.height);
      expect(parseImageSize('512')).toBeNull();
      expect(parseImageSize('\\d\\dx\\d\\d')).toBeNull();
      expect(parseImageSize(undefined)).toBeNull();
    });

    it.each([402, 429])('maps HTTP %i (the "Free limit reached" card) to a fallback-worthy, non-retryable rate limit honoring Retry-After', async (status) => {
      const provider = await makeProvider();
      fetchSpy.mockResolvedValue(imageResponse(status, { 'retry-after': '41' }));
      const error: any = await provider.generateImage({ prompt: 'portal' }).catch((e) => e);
      expect(error).toMatchObject({ statusCode: 429, code: 'MODEL_RATE_LIMITED', retryable: false, retryAfterMs: 41000 });

      // The gate stays closed for the Retry-After window: no second network call.
      fetchSpy.mockClear();
      const gated: any = await provider.generateImage({ prompt: 'portal' }).catch((e) => e);
      expect(gated.code).toBe('MODEL_RATE_LIMITED');
      expect(gated.retryAfterMs).toBeGreaterThan(40000);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('allows at most one image request per 45 s across provider instances', async () => {
      const a = await makeProvider();
      const b = await makeProvider();
      fetchSpy.mockResolvedValue(imageResponse(200));
      await a.generateImage({ prompt: 'one' });
      const error: any = await b.generateImage({ prompt: 'two' }).catch((e) => e);
      expect(error).toMatchObject({ code: 'MODEL_RATE_LIMITED', retryable: false });
      expect(error.retryAfterMs).toBeGreaterThan(44000);
      expect(error.retryAfterMs).toBeLessThanOrEqual(45000);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('treats timeouts, upstream errors and non-image bodies as failures, not success', async () => {
      const provider = await makeProvider();
      fetchSpy.mockRejectedValueOnce(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
      await expect(provider.generateImage({ prompt: 'p' })).rejects.toMatchObject({ code: 'ETIMEDOUT', statusCode: 408 });

      pollinationsImageGate.reset();
      fetchSpy.mockResolvedValueOnce(imageResponse(503));
      await expect(provider.generateImage({ prompt: 'p' })).rejects.toMatchObject({ statusCode: 503, code: 'POLLINATIONS_IMAGE_FAILED' });

      pollinationsImageGate.reset();
      fetchSpy.mockResolvedValueOnce(new Response('<html>busy</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
      await expect(provider.generateImage({ prompt: 'p' })).rejects.toMatchObject({ statusCode: 502, code: 'POLLINATIONS_IMAGE_FAILED' });
    });
  });

  describe('text generation', () => {
    it('uses GET for short prompts and keyless POST chat messages for long prompts', async () => {
      const provider = await makeProvider();
      const client = (provider as any).textClient;
      client.get = jest.fn().mockResolvedValue({ data: 'short answer' });
      client.post = jest.fn().mockResolvedValue({ data: 'long answer' });

      expect((await provider.generateText({ prompt: 'hi' })).text).toBe('short answer');
      expect(client.post).not.toHaveBeenCalled();

      pollinationsTextGate.reset();
      const long = 'x'.repeat(5000);
      expect((await provider.generateText({ prompt: long, systemInstruction: 'JSON only', temperature: 0.2 })).text).toBe('long answer');
      expect(client.post).toHaveBeenCalledWith('/', expect.objectContaining({
        messages: [{ role: 'system', content: 'JSON only' }, { role: 'user', content: long }],
        temperature: 0.2,
      }), expect.anything());
    });

    it.each([402, 429])('maps HTTP %i to MODEL_RATE_LIMITED with the Retry-After header and closes the gate', async (status) => {
      const provider = await makeProvider();
      const client = (provider as any).textClient;
      client.get = jest.fn().mockRejectedValue({
        response: { status, headers: { 'retry-after': '3895' }, data: 'Free limit reached: 100 replies a day per IP' },
      });
      const error: any = await provider.generateText({ prompt: 'hi' }).catch((e) => e);
      expect(error).toMatchObject({ statusCode: 429, code: 'MODEL_RATE_LIMITED', retryable: false, retryAfterMs: 3895000 });

      client.get.mockClear();
      const gated: any = await provider.generateText({ prompt: 'hi again' }).catch((e) => e);
      expect(gated.code).toBe('MODEL_RATE_LIMITED');
      expect(gated.retryAfterMs).toBeGreaterThan(3800000);
      expect(client.get).not.toHaveBeenCalled();
    });

    it('falls back to the body wait hint when Retry-After is absent', async () => {
      const provider = await makeProvider();
      const client = (provider as any).textClient;
      client.get = jest.fn().mockRejectedValue({
        response: { status: 402, headers: {}, data: 'Free limit reached: 1 reply every 45 seconds per IP. Please wait 12 seconds' },
      });
      await expect(provider.generateText({ prompt: 'hi' })).rejects.toMatchObject({ code: 'MODEL_RATE_LIMITED', retryAfterMs: 12000 });
    });

    it('gates text to one reply per 45 s without calling the network', async () => {
      const provider = await makeProvider();
      const client = (provider as any).textClient;
      client.get = jest.fn().mockResolvedValue({ data: 'ok' });
      await provider.generateText({ prompt: 'first' });
      const error: any = await provider.generateText({ prompt: 'second' }).catch((e) => e);
      expect(error).toMatchObject({ code: 'MODEL_RATE_LIMITED' });
      expect(error.retryAfterMs).toBeGreaterThan(44000);
      expect(client.get).toHaveBeenCalledTimes(1);
    });

    it('rejects prompts over 16,000 chars before spending quota, as a route-away error', async () => {
      const provider = await makeProvider();
      const client = (provider as any).textClient;
      client.post = jest.fn();
      const error: any = await provider.generateText({ prompt: 'x'.repeat(15990), systemInstruction: 'y'.repeat(20) }).catch((e) => e);
      expect(error).toMatchObject({ statusCode: 413, code: 'PROVIDER_INPUT_TOO_LARGE' });
      expect(client.post).not.toHaveBeenCalled();
      // The gate slot was not consumed.
      expect(pollinationsTextGate.tryAcquire().ok).toBe(true);
    });

    it('maps upstream 413/422 to PROVIDER_INPUT_TOO_LARGE', async () => {
      const provider = await makeProvider();
      const client = (provider as any).textClient;
      client.get = jest.fn().mockRejectedValue({ response: { status: 413, headers: {}, data: 'Payload too large' } });
      await expect(provider.generateText({ prompt: 'hi' })).rejects.toMatchObject({ code: 'PROVIDER_INPUT_TOO_LARGE' });
    });

    it('declares website-builder-sized requests a poor fit', async () => {
      const provider = await makeProvider();
      expect(provider.supportsTextRequest({ prompt: 'hi' })).toBe(true);
      expect(provider.supportsTextRequest({ prompt: 'hi', maxOutputTokens: 1500 })).toBe(true);
      expect(provider.supportsTextRequest({ prompt: 'hi', maxOutputTokens: 8192 })).toBe(false);
      expect(provider.supportsTextRequest({ prompt: 'x'.repeat(16001) })).toBe(false);
    });
  });

  describe('helpers', () => {
    it('parses Retry-After seconds, HTTP dates and body hints', () => {
      expect(parseRetryAfterMs('34')).toBe(34000);
      const now = Date.parse('2026-12-07T00:00:00Z');
      expect(parseRetryAfterMs('Mon, 07 Dec 2026 00:00:30 GMT', '', now)).toBe(30000);
      expect(parseRetryAfterMs(undefined, 'Please wait 9 seconds')).toBe(9000);
      expect(parseRetryAfterMs(undefined, '')).toBe(45000);
    });

    it('gate reserves a slot and honors penalties', () => {
      let now = 1000;
      const gate = new PollinationsGate(() => now);
      expect(gate.tryAcquire().ok).toBe(true);
      expect(gate.tryAcquire()).toEqual({ ok: false, retryAfterMs: 45000 });
      now += 45000;
      expect(gate.tryAcquire().ok).toBe(true);
      now += 45000;
      gate.penalize(60000);
      expect(gate.tryAcquire()).toEqual({ ok: false, retryAfterMs: 60000 });
    });
  });
});
