import { PollinationsProvider } from './PollinationsProvider';

describe('PollinationsProvider', () => {
  it('registers keyless text and image generation capabilities', async () => {
    const provider = new PollinationsProvider();
    await provider.initialize({ name: 'pollinations', timeout: 1000 });
    expect(provider.capabilities).toEqual(['text_generation', 'image_generation']);
    expect(await provider.validateCredentials()).toBe(true);
    expect((await provider.validateInput('image_generation', { prompt: 'a golden portal' })).valid).toBe(true);
    expect((await provider.validateInput('text_generation', { prompt: 'describe a world' })).valid).toBe(true);
  });

  it('builds a keyless image URL and rejects empty prompts', async () => {
    const provider = new PollinationsProvider();
    await provider.initialize({ name: 'pollinations', timeout: 1000 });
    await expect(provider.generateImage({ prompt: '' })).rejects.toThrow('prompt');
    // No network request is made while constructing the image URL.
    const image = await provider.generateImage({ prompt: 'golden portal', seed: 7 });
    expect(image.url).toContain('image.pollinations.ai/prompt/');
    expect(image.url).toContain('seed=7');
    expect(image.metadata?.apiKeyRequired).toBe(false);
  });

  it('uses GET for short prompts and keyless POST chat messages for long prompts', async () => {
    const provider = new PollinationsProvider();
    await provider.initialize({ name: 'pollinations', timeout: 1000 });
    const client = (provider as any).textClient;
    client.get = jest.fn().mockResolvedValue({ data: 'short answer' });
    client.post = jest.fn().mockResolvedValue({ data: 'long answer' });

    expect((await provider.generateText({ prompt: 'hi' })).text).toBe('short answer');
    expect(client.post).not.toHaveBeenCalled();

    const long = 'x'.repeat(5000);
    expect((await provider.generateText({ prompt: long, systemInstruction: 'JSON only', temperature: 0.2 })).text).toBe('long answer');
    expect(client.post).toHaveBeenCalledWith('/', expect.objectContaining({
      messages: [{ role: 'system', content: 'JSON only' }, { role: 'user', content: long }],
      temperature: 0.2,
    }), expect.anything());
  });
});
