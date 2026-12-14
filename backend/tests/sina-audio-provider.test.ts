import { SinaProceduralAudioProvider, detectSfxKind, clampSeconds, SINA_AUDIO_MAX_SECONDS } from '../src/providers/sinaAudio/SinaProceduralAudioProvider';
import { wavSampleCount } from '../src/game/media/encoders';

const decode = (url: string): Buffer => Buffer.from(url.split(',')[1], 'base64');

describe('SinaProceduralAudioProvider', () => {
  const provider = new SinaProceduralAudioProvider();

  it('is a keyless audio_generation provider', async () => {
    expect(provider.capabilities).toEqual(['audio_generation']);
    expect(await provider.healthCheck()).toBe(true);
    expect(await provider.validateCredentials()).toBe(true);
  });

  it('detects explicit sound-effect requests in English and Persian, but treats mood prompts as music', () => {
    expect(detectSfxKind('explosion sound effect')).toBe('explosion');
    expect(detectSfxKind('coin')).toBe('pickup');
    expect(detectSfxKind('جلوه صوتی انفجار')).toBe('explosion');
    expect(detectSfxKind('epic orchestral battle theme with explosions and war drums')).toBeNull();
    expect(detectSfxKind('calm ocean music')).toBeNull();
  });

  it('clamps durations', () => {
    expect(clampSeconds(undefined)).toBe(30);
    expect(clampSeconds(-5)).toBe(30);
    expect(clampSeconds(9999)).toBe(SINA_AUDIO_MAX_SECONDS);
    expect(clampSeconds(12.4)).toBe(12);
  });

  it('renders a deterministic music WAV with mood from the prompt', async () => {
    const a = await provider.generateAudio({ prompt: 'a spooky haunted night theme', duration: 20 });
    const b = await provider.generateAudio({ prompt: 'a spooky haunted night theme', duration: 20 });
    const wavA = decode(a.url);
    expect(wavA.subarray(0, 4).toString()).toBe('RIFF');
    expect(wavA.equals(decode(b.url))).toBe(true);
    expect(a.format).toBe('audio/wav');
    expect(a.metadata).toMatchObject({ kind: 'music', mood: 'spooky', provider: 'sina-procedural-audio', apiKeyRequired: false });
    expect(a.size).toBe(wavA.length);
    expect(wavSampleCount(wavA)).toBeGreaterThan(0);
    expect(a.duration).toBeGreaterThan(10);
    expect(a.duration).toBeLessThan(40);
  });

  it('understands Persian mood words', async () => {
    const out = await provider.generateAudio({ prompt: 'موسیقی آرام دریا' });
    expect(out.metadata).toMatchObject({ kind: 'music', mood: 'calm' });
  });

  it('renders one sound effect for an explicit effect prompt', async () => {
    const out = await provider.generateAudio({ prompt: 'explosion sound effect' });
    expect(out.metadata).toMatchObject({ kind: 'sfx', sfx: 'explosion' });
    expect(out.duration).toBeGreaterThan(0);
    expect(out.duration).toBeLessThan(5);
  });

  it('different prompts give different music', async () => {
    const a = await provider.generateAudio({ prompt: 'happy sunny party', duration: 10 });
    const b = await provider.generateAudio({ prompt: 'dark horror ghost', duration: 10 });
    expect(a.url).not.toBe(b.url);
  });

  it('rejects empty, oversized and wrong-type input', async () => {
    await expect(provider.generateAudio({ prompt: '   ' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(provider.generateAudio({ prompt: 'x'.repeat(2001) })).rejects.toThrow('2000');
    expect((await provider.validateInput('image_generation', { prompt: 'x' })).valid).toBe(false);
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toThrow('does not implement');
  });
});
