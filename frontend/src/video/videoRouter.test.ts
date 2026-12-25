// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  buildArgs, classifyBrowserError, clampSeconds, pickVideoUrl, routeVideo, sizeFor, VideoRouterFailure,
  type Connect, type RouterEngine,
} from './videoRouter';

const limits = { maxSeconds: 8, defaultSeconds: 4, maxSide: 1280, defaultWidth: 704, defaultHeight: 480, multipleOf: 32, fps: 30 };
const engine = (id: string, extra: Partial<RouterEngine> = {}): RouterEngine => ({
  id, name: id.toUpperCase(), family: 'x', model: 'm', licence: { id: 'Apache-2.0', url: 'https://example.org', commercialUse: 'yes', note: '' },
  spaceId: `owner/${id}`, api: '/generate', args: ['$prompt', '$negative', '$seconds', '$width', '$height', '$seed', 'constructor'], output: 0,
  limits, queueNote: '', enabled: true, browser: true, disabledReason: null, ...extra,
});

type Behaviour = 'ok' | 'quota' | 'queue' | 'refused' | 'empty' | 'boom';
function fakeConnect(behaviours: Record<string, Behaviour>, calls: string[]): Connect {
  return async (spaceId) => ({
    predict: async (_api, data) => {
      calls.push(spaceId);
      expect(data[0]).toBe('a fox in snow');
      switch (behaviours[spaceId]) {
        case 'ok': return { data: [{ video: { url: `https://${spaceId.replace('/', '-')}.hf.space/gradio_api/file=/tmp/out.mp4` }, subtitles: null }] };
        case 'quota': throw new Error('You have exceeded your ZeroGPU quota (120s requested vs. 30s left).');
        case 'queue': throw new Error('Queue is full');
        case 'refused': throw new Error('not allowed by the safety filter');
        case 'empty': return { data: [null] };
        default: throw new Error('kaboom');
      }
    },
  });
}

describe('video router (browser)', () => {
  it('builds engine args within limits and never treats plain strings as placeholders', () => {
    const args = buildArgs(engine('a'), { prompt: ' a fox in snow ', seconds: 30, aspect: '9:16', seed: 3 });
    expect(args).toEqual(['a fox in snow', expect.any(String), 8, 480, 704, 3, 'constructor']);
    expect(sizeFor(limits, '1:1')).toEqual({ width: 480, height: 480 });
    expect(clampSeconds({ ...limits, fixedSeconds: 6 }, 2)).toBe(6);
  });

  it('finds the video url in Gradio outputs and classifies errors', () => {
    expect(pickVideoUrl({ video: { url: 'https://x.hf.space/f.mp4' } })).toBe('https://x.hf.space/f.mp4');
    expect(pickVideoUrl({ url: 'http://insecure' })).toBeNull();
    expect(classifyBrowserError(new Error('You have exceeded your ZeroGPU runs limit'))).toBe('quota');
    expect(classifyBrowserError(new Error('Queue is full'))).toBe('queue_full');
    expect(classifyBrowserError(new Error('generate timed out'))).toBe('timeout');
    expect(classifyBrowserError(new Error('Space is sleeping'))).toBe('unavailable');
  });

  it('falls back across browser engines on quota, queue-full and empty output, then spends the ticket', async () => {
    const calls: string[] = [];
    const complete = vi.fn(async () => undefined);
    const route = vi.fn();
    const progress: string[] = [];
    const out = await routeVideo({ prompt: 'a fox in snow' }, {
      engines: [engine('a'), engine('b'), engine('c'), engine('d')],
      ticket: 'T',
      connect: fakeConnect({ 'owner/a': 'quota', 'owner/b': 'queue', 'owner/c': 'empty', 'owner/d': 'ok' }, calls),
      api: { complete, route },
      onProgress: (p) => progress.push(`${p.phase}:${p.engine?.id}:${p.lastFailure?.code ?? '-'}`),
    });
    expect(out).toMatchObject({ where: 'browser', engine: { id: 'd', name: 'D' } });
    expect(out.attempts.map((a) => a.code)).toEqual(['quota', 'queue_full', 'bad_output', 'ok']);
    expect(progress).toEqual(['browser:a:-', 'browser:b:quota', 'browser:c:queue_full', 'browser:d:bad_output']);
    expect(complete).toHaveBeenCalledWith('T', 'd');
    expect(route).not.toHaveBeenCalled();
  });

  it('puts the picked engine first and skips disabled or server-only engines in the browser', async () => {
    const calls: string[] = [];
    await routeVideo({ prompt: 'a fox in snow' }, {
      engines: [engine('a'), engine('off', { enabled: false }), engine('srv', { browser: false, spaceId: null }), engine('b')],
      ticket: 'T', preferred: 'b',
      connect: fakeConnect({ 'owner/b': 'quota', 'owner/a': 'ok' }, calls),
      api: { complete: vi.fn(async () => undefined), route: vi.fn() },
    });
    expect(calls).toEqual(['owner/b', 'owner/a']);
  });

  it('stops at a safety refusal (no other engine, no server call)', async () => {
    const route = vi.fn();
    await expect(routeVideo({ prompt: 'a fox in snow' }, {
      engines: [engine('a'), engine('b')], ticket: 'T',
      connect: fakeConnect({ 'owner/a': 'refused', 'owner/b': 'ok' }, []),
      api: { complete: vi.fn(), route },
    })).rejects.toMatchObject({ code: 'VIDEO_REFUSED' });
    expect(route).not.toHaveBeenCalled();
  });

  it('after every browser engine fails, asks the server once with the same ticket', async () => {
    const route = vi.fn(async () => ({ engine: { id: 'srv', name: 'Server engine' }, attempts: [{ engineId: 'srv', engineName: 'Server engine', code: 'ok' as const }], video: 'data:video/mp4;base64,AAAA' }));
    const out = await routeVideo({ prompt: 'a fox in snow', aspect: '16:9' }, {
      engines: [engine('a'), engine('srv', { browser: false, spaceId: null })], ticket: 'T',
      connect: fakeConnect({ 'owner/a': 'quota' }, []),
      api: { complete: vi.fn(), route },
    });
    expect(route).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'a fox in snow', ticket: 'T' }));
    expect(out).toMatchObject({ where: 'server', url: 'data:video/mp4;base64,AAAA' });
    expect(out.attempts.map((a) => `${a.where}:${a.code}`)).toEqual(['browser:quota', 'server:ok']);
  });

  it('reports the server error code with every attempt when the fallback fails too', async () => {
    const route = vi.fn(async () => {
      throw Object.assign(new Error('429'), { response: { data: { error: { code: 'VIDEO_QUOTA', details: { attempts: [{ engineId: 'a', engineName: 'A', code: 'quota' }] } } } } });
    });
    const err = await routeVideo({ prompt: 'a fox in snow' }, {
      engines: [engine('a')], ticket: 'T', connect: fakeConnect({ 'owner/a': 'quota' }, []), api: { complete: vi.fn(), route },
    }).catch((e) => e);
    expect(err).toBeInstanceOf(VideoRouterFailure);
    expect(err.code).toBe('VIDEO_QUOTA');
    expect(err.attempts.map((a: { where: string }) => a.where)).toEqual(['browser', 'server']);
  });

  it('no enabled engine', async () => {
    await expect(routeVideo({ prompt: 'a fox in snow' }, { engines: [engine('a', { enabled: false })], ticket: 'T' })).rejects.toMatchObject({ code: 'VIDEO_NO_ENGINE' });
  });
});
