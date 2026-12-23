/**
 * SINA AI STUDIO - hf_space_music (ACE-Step Space) adapter: mocked Gradio API, no network.
 */
import {
  HfSpaceMusicProvider, hfSpaceMusicConfigFromEnv, clampMusicSeconds, pickMusicFormat,
  DEFAULT_HF_MUSIC_SPACE, PERSIAN_LYRICS_CAVEAT,
} from '../src/providers/hfSpaces/HfSpaceMusicProvider';
import { SinaProceduralAudioProvider } from '../src/providers/sinaAudio/SinaProceduralAudioProvider';
import { ImageProviderPool } from '../src/providers/ImageProviderPool';

const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64, 3)]);
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(32, 1)]);

function response(body: Buffer | string | object, init: { status?: number; type?: string } = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const headers = new Map<string, string>([['content-type', init.type || 'application/json']]);
  return {
    ok: (init.status || 200) < 400,
    status: init.status || 200,
    headers: { get: (k: string) => headers.get(k.toLowerCase()) || null },
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
}
const sse = (event: string, data: unknown) => `event: heartbeat\ndata: null\n\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function fakeMusicSpace(opts: { error?: string; status?: number; file?: Buffer; fileType?: string } = {}) {
  const calls: Array<{ url: string; body?: any }> = [];
  const fetchImpl = jest.fn(async (url: string, init: any = {}) => {
    calls.push({ url, body: init.body ? JSON.parse(init.body) : undefined });
    expect(url.startsWith('https://sinasaket3535-sina-music.hf.space/')).toBe(true);
    const path = url.replace('https://sinasaket3535-sina-music.hf.space', '');
    if (opts.status) return response('down', { status: opts.status });
    if (path === '/gradio_api/call/generate_music') return response({ event_id: 'evt1' });
    if (path === '/gradio_api/call/generate_music/evt1') {
      return response(opts.error
        ? sse('error', opts.error)
        : sse('complete', [{ path: '/tmp/gradio/x/sina_music.mp3' }, { path: '/tmp/gradio/x/sina_music.mp3' }, 4242, '30s · mp3']), { type: 'text/event-stream' });
    }
    if (path.startsWith('/gradio_api/file=')) return response(opts.file || MP3, { type: opts.fileType || 'audio/mpeg' });
    return response('not found', { status: 404 });
  });
  return { fetchImpl, calls };
}

const config = { enabled: true, spaceId: DEFAULT_HF_MUSIC_SPACE, timeoutMs: 5000 };

describe('hf_space_music config', () => {
  it('is off unless MUSIC_PROVIDER=acestep and reads HF_MUSIC_SPACE', () => {
    expect(hfSpaceMusicConfigFromEnv({} as any).enabled).toBe(false);
    const on = hfSpaceMusicConfigFromEnv({ MUSIC_PROVIDER: 'AceStep', HF_MUSIC_SPACE: 'me/my-music', HF_MUSIC_TIMEOUT_MS: '9999999' } as any);
    expect(on).toMatchObject({ enabled: true, spaceId: 'me/my-music', timeoutMs: 600000 });
    expect(hfSpaceMusicConfigFromEnv({ MUSIC_PROVIDER: 'acestep' } as any).spaceId).toBe('sinasaket3535/sina-music');
  });

  it('clamps duration to 10-60 s and keeps WAV only for short songs', () => {
    expect(clampMusicSeconds(5)).toBe(10);
    expect(clampMusicSeconds(600)).toBe(60);
    expect(clampMusicSeconds(undefined)).toBe(30);
    expect(pickMusicFormat('wav', 30)).toBe('wav');
    expect(pickMusicFormat('audio/wav', 45)).toBe('mp3');
    expect(pickMusicFormat(undefined, 20)).toBe('mp3');
  });
});

describe('hf_space_music adapter', () => {
  it('sends prompt + lyrics + duration to /generate_music and returns an MP3 data url', async () => {
    const { fetchImpl, calls } = fakeMusicSpace();
    const provider = new HfSpaceMusicProvider(config, new SinaProceduralAudioProvider(), fetchImpl);
    const out = await provider.generateAudio({ prompt: 'epic synthwave', lyrics: '[verse]\nNeon lights', duration: 95, seed: 7 } as any);
    expect(calls[0].body.data).toEqual(['epic synthwave', '[verse]\nNeon lights', 60, 'mp3', 7, 'auto']);
    expect(out.format).toBe('audio/mpeg');
    expect(out.url.startsWith('data:audio/mpeg;base64,')).toBe(true);
    expect(out.duration).toBe(60);
    expect(out.metadata).toMatchObject({ provider: 'hf_space_music', seed: 4242, instrumental: false, kind: 'music' });
    expect(String(out.metadata?.license)).toMatch(/MIT/);
  });

  it('flags Persian lyrics with the quality caveat and delivers short WAV', async () => {
    const { fetchImpl, calls } = fakeMusicSpace({ file: WAV, fileType: 'audio/wav' });
    const provider = new HfSpaceMusicProvider(config, new SinaProceduralAudioProvider(), fetchImpl);
    const out = await provider.generateAudio({ prompt: 'پاپ شاد', lyrics: 'سلام ای شب', duration: 20, format: 'wav' } as any);
    expect(calls[0].body.data[3]).toBe('wav');
    expect(out.format).toBe('audio/wav');
    expect(out.metadata).toMatchObject({ language: 'fa', qualityCaveat: PERSIAN_LYRICS_CAVEAT });
  });

  it('falls back to procedural loops on quota / asleep Space, and says lyrics were ignored', async () => {
    for (const opts of [{ error: 'You have exceeded your GPU quota (60s requested vs. 0s left)' }, { status: 503 }]) {
      const { fetchImpl } = fakeMusicSpace(opts);
      const provider = new HfSpaceMusicProvider(config, new SinaProceduralAudioProvider(), fetchImpl);
      const out = await provider.generateAudio({ prompt: 'calm piano', lyrics: 'la la', duration: 12 } as any);
      expect(out.format).toBe('audio/wav');
      expect(out.metadata).toMatchObject({ provider: 'sina-procedural-audio', fallbackFrom: 'hf_space_music', lyricsIgnored: true });
      expect(['HF_SPACE_QUOTA', 'HF_SPACE_UNAVAILABLE']).toContain(out.metadata?.fallbackReason);
    }
  });

  it('never falls back on a safety refusal, and fails without a fallback', async () => {
    const refused = fakeMusicSpace({ error: 'This request is not allowed by the SINA safety policy.' });
    await expect(new HfSpaceMusicProvider(config, new SinaProceduralAudioProvider(), refused.fetchImpl)
      .generateAudio({ prompt: 'x' } as any)).rejects.toMatchObject({ code: 'HF_SPACE_REFUSED' });
    const down = fakeMusicSpace({ status: 503 });
    await expect(new HfSpaceMusicProvider(config, undefined, down.fetchImpl)
      .generateAudio({ prompt: 'x' } as any)).rejects.toMatchObject({ code: 'HF_SPACE_UNAVAILABLE' });
  });

  it('routes sound-effect prompts to the procedural provider without calling the Space', async () => {
    const { fetchImpl } = fakeMusicSpace();
    const provider = new HfSpaceMusicProvider(config, new SinaProceduralAudioProvider(), fetchImpl);
    const out = await provider.generateAudio({ prompt: 'explosion sound effect' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(out.metadata).toMatchObject({ kind: 'sfx', sfx: 'explosion' });
  });

  it('validates input', async () => {
    const provider = new HfSpaceMusicProvider(config, new SinaProceduralAudioProvider(), jest.fn());
    expect((await provider.validateInput('audio_generation', { prompt: '', lyrics: '' })).valid).toBe(false);
    expect((await provider.validateInput('audio_generation', { prompt: 'rock', lyrics: 'x'.repeat(3001) })).valid).toBe(false);
    expect((await provider.validateInput('audio_generation', { prompt: 'rock', language: 'en; rm -rf' })).valid).toBe(false);
    expect((await provider.validateInput('audio_generation', { lyrics: '[verse] hi', language: 'fa' })).valid).toBe(true);
    await expect(provider.generateAudio({ prompt: '' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(await provider.healthCheck()).toBe(true);
  });
});

describe('retired SINA Image Space', () => {
  const img = (name: string) => ({ name, capabilities: ['image_generation'] } as any);
  const prev = process.env.IMAGE_PROVIDER_FALLBACK_ORDER;
  afterEach(() => { if (prev === undefined) delete process.env.IMAGE_PROVIDER_FALLBACK_ORDER; else process.env.IMAGE_PROVIDER_FALLBACK_ORDER = prev; });

  it('is skipped by the Image Pool unless named in IMAGE_PROVIDER_FALLBACK_ORDER', () => {
    process.env.IMAGE_PROVIDER_FALLBACK_ORDER = 'cloudflare-workers-ai,pollinations';
    const pool = new ImageProviderPool([img('cloudflare-workers-ai'), img('hf_space_image'), img('pollinations')]);
    expect(pool.orderedProviders().map((p) => p.name)).toEqual(['cloudflare-workers-ai', 'pollinations']);
    process.env.IMAGE_PROVIDER_FALLBACK_ORDER = 'cloudflare-workers-ai,pollinations,hf_space_image';
    expect(pool.orderedProviders().map((p) => p.name)).toEqual(['cloudflare-workers-ai', 'pollinations', 'hf_space_image']);
  });
});
