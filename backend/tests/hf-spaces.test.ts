/**
 * SINA AI STUDIO - hf_space_image / hf_space_3d adapters (mocked Gradio API, no network).
 */
import { classifySpaceError, GradioSpaceClient, parseGradioEvents, spaceBaseUrl } from '../src/providers/hfSpaces/GradioSpaceClient';
import { HfSpaceImageProvider, hfSpaceImageConfigFromEnv, nearestImageSize } from '../src/providers/hfSpaces/HfSpaceImageProvider';
import { HfSpace3DProvider, hfSpace3DConfigFromEnv } from '../src/asset3d/providers/HfSpace3DProvider';
import { defaultRemote3DProvider } from '../src/asset3d/Asset3DService';
import { validateGlb } from '../src/asset3d/glb/GlbValidator';
import { writeGlb } from '../src/asset3d/glb/GlbWriter';
import { sphere } from '../src/asset3d/geometry/primitives';

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(16, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const GLB = writeGlb({ name: 'space', primitives: [{ mesh: sphere(0.5, 16, 8), material: { name: 'm', baseColor: '#808080', metallic: 0, roughness: 1 } }] });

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

/** A fake Gradio 5 Space: upload, call/{api}, the SSE result, and file downloads. */
function fakeSpace(host: string, handlers: { result: (api: string, data: any[]) => string; file?: (path: string) => any; info?: () => any }) {
  const calls: Array<{ url: string; init: any }> = [];
  const pending = new Map<string, { api: string; data: any[] }>();
  const fetchImpl = jest.fn(async (url: string, init: any = {}) => {
    calls.push({ url, init });
    expect(url.startsWith(`https://${host}/`)).toBe(true);
    const path = url.slice(`https://${host}`.length);
    if (path === '/gradio_api/info') return handlers.info ? handlers.info() : response({ named_endpoints: {} });
    if (path === '/gradio_api/upload') return response(['/tmp/gradio/abc/reference.png']);
    let m = /^\/gradio_api\/call\/(\w+)$/.exec(path);
    if (m) {
      const id = `evt${pending.size + 1}`;
      pending.set(id, { api: m[1], data: JSON.parse(init.body).data });
      return response({ event_id: id });
    }
    m = /^\/gradio_api\/call\/(\w+)\/(\w+)$/.exec(path);
    if (m) {
      const job = pending.get(m[2]);
      return response(handlers.result(job!.api, job!.data), { type: 'text/event-stream' });
    }
    m = /^\/gradio_api\/file=(.+)$/.exec(path);
    if (m && handlers.file) return handlers.file(decodeURI(m[1]));
    return response('not found', { status: 404 });
  });
  return { fetchImpl, calls };
}

describe('Gradio Space client', () => {
  it('maps a Space id to its public hf.space host and rejects bad ids', () => {
    expect(spaceBaseUrl('sinasaket3535/sina-image')).toBe('https://sinasaket3535-sina-image.hf.space');
    expect(spaceBaseUrl('Org_Name/My.Space')).toBe('https://org-name-my-space.hf.space');
    expect(() => spaceBaseUrl('https://evil.example/x')).toThrow();
    expect(() => spaceBaseUrl('no-slash')).toThrow();
  });

  it('parses the terminal SSE event and classifies quota / asleep errors', () => {
    expect(parseGradioEvents(sse('complete', [1, 'a']))).toEqual({ event: 'complete', data: [1, 'a'] });
    expect(parseGradioEvents('event: heartbeat\ndata: null\n')).toBeNull();
    expect(classifySpaceError('You have exceeded your GPU quota (60s requested vs. 0s left)').code).toBe('HF_SPACE_QUOTA');
    expect(classifySpaceError(undefined, 503).code).toBe('HF_SPACE_UNAVAILABLE');
    expect(classifySpaceError('This prompt is not allowed by the SINA safety policy').code).toBe('HF_SPACE_REFUSED');
  });

  it('only downloads output files from its own Space base, by path', async () => {
    const { fetchImpl, calls } = fakeSpace('owner-space.hf.space', { result: () => '', file: () => response(PNG, { type: 'image/png' }) });
    const client = new GradioSpaceClient({ spaceId: 'owner/space', timeoutMs: 5000, maxBytes: 1024, fetchImpl });
    const out = await client.download({ path: '/tmp/gradio/x.png', url: 'https://evil.example/steal' });
    expect(out.bytes.equals(PNG)).toBe(true);
    expect(calls[0].url).toBe('https://owner-space.hf.space/gradio_api/file=/tmp/gradio/x.png');
    await expect(client.download({ path: '../../etc/passwd' })).rejects.toMatchObject({ code: 'HF_SPACE_BAD_RESPONSE' });
    await expect(client.download({ path: 'https://evil.example/a' })).rejects.toMatchObject({ code: 'HF_SPACE_BAD_RESPONSE' });
  });

  it('enforces the size cap on downloads', async () => {
    const { fetchImpl } = fakeSpace('owner-space.hf.space', { result: () => '', file: () => response(Buffer.alloc(4096), { type: 'image/png' }) });
    const client = new GradioSpaceClient({ spaceId: 'owner/space', timeoutMs: 5000, maxBytes: 1024, fetchImpl });
    await expect(client.download({ path: '/tmp/big.png' })).rejects.toMatchObject({ code: 'HF_SPACE_TOO_LARGE' });
  });

  it('ignores a non-loopback local override', () => {
    const client = new GradioSpaceClient({ spaceId: 'a/b', timeoutMs: 1, maxBytes: 1, localBaseUrl: 'http://10.0.0.5:7860' });
    expect(client.base).toBe('https://a-b.hf.space');
  });
});

describe('hf_space_image adapter', () => {
  it('is off by default and never touches the network', async () => {
    const fetchImpl = jest.fn();
    const provider = new HfSpaceImageProvider(hfSpaceImageConfigFromEnv({}), fetchImpl as any);
    expect(provider.isEnabled()).toBe(false);
    expect(await provider.healthCheck()).toBe(false);
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'HF_SPACE_DISABLED' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reads the Space id and optional token from env', () => {
    const cfg = hfSpaceImageConfigFromEnv({ HF_SPACE_IMAGE_ENABLED: 'true', HF_SPACE_IMAGE_ID: 'me/img', HF_SPACE_TOKEN: ' t ' });
    expect(cfg).toMatchObject({ enabled: true, spaceId: 'me/img', token: 't' });
    expect(hfSpaceImageConfigFromEnv({ HF_SPACE_IMAGE_ENABLED: '1' }).enabled).toBe(false);
  });

  it('snaps requested sizes to the Space presets', () => {
    expect(nearestImageSize('1024x1024')).toBe('1024x1024');
    expect(nearestImageSize('1920x1080')).toBe('1280x720');
    expect(nearestImageSize('600x800')).toBe('864x1152');
    expect(nearestImageSize('weird')).toBe('1024x1024');
  });

  it('generates an inline image through /generate with clamped steps', async () => {
    const { fetchImpl, calls } = fakeSpace('me-img.hf.space', {
      result: (api, data) => {
        expect(api).toBe('generate');
        expect(data).toEqual(['a golden film reel', '768x768', 12, 42, true]);
        return sse('complete', [{ path: '/tmp/gradio/out/sina.webp', url: 'https://me-img.hf.space/gradio_api/file=/tmp/gradio/out/sina.webp' }, 42, '768x768 · 12 steps']);
      },
      file: () => response(WEBP, { type: 'image/webp' }),
    });
    const provider = new HfSpaceImageProvider({ enabled: true, spaceId: 'me/img', timeoutMs: 5000 }, fetchImpl);
    const out = await provider.generateImage({ prompt: 'a golden film reel', size: '768x768', steps: 40, seed: 42 });
    expect(out.url.startsWith('data:image/webp;base64,')).toBe(true);
    expect(out.metadata).toMatchObject({ provider: 'hf_space_image', model: 'Tongyi-MAI/Z-Image-Turbo', license: 'Apache-2.0', seed: 42 });
    expect(calls.every((c) => !c.init?.headers?.Authorization)).toBe(true);
  });

  it('sends the optional server token as a bearer header', async () => {
    const { fetchImpl, calls } = fakeSpace('me-img.hf.space', {
      result: () => sse('complete', [{ path: '/tmp/a.webp' }, 1, '']),
      file: () => response(WEBP, { type: 'image/webp' }),
    });
    const provider = new HfSpaceImageProvider({ enabled: true, spaceId: 'me/img', token: 'secret', timeoutMs: 5000 }, fetchImpl);
    await provider.generateImage({ prompt: 'x' });
    expect(calls.every((c) => c.init.headers.Authorization === 'Bearer secret')).toBe(true);
  });

  it('surfaces ZeroGPU quota as a retryable 429 so the image pool falls back', async () => {
    const { fetchImpl } = fakeSpace('me-img.hf.space', { result: () => sse('error', 'You have exceeded your free GPU quota') });
    const provider = new HfSpaceImageProvider({ enabled: true, spaceId: 'me/img', timeoutMs: 5000 }, fetchImpl);
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'HF_SPACE_QUOTA', statusCode: 429, retryable: true });
  });

  it('maps an asleep Space (HTTP 503) to HF_SPACE_UNAVAILABLE', async () => {
    const fetchImpl = jest.fn(async () => response('asleep', { status: 503 }));
    const provider = new HfSpaceImageProvider({ enabled: true, spaceId: 'me/img', timeoutMs: 5000 }, fetchImpl);
    await expect(provider.generateImage({ prompt: 'x' })).rejects.toMatchObject({ code: 'HF_SPACE_UNAVAILABLE' });
    expect(await provider.healthCheck()).toBe(false);
  });
});

describe('hf_space_3d adapter', () => {
  const enabled = { ...hfSpace3DConfigFromEnv({ HF_SPACE_3D_ENABLED: 'true', HF_SPACE_3D_ID: 'me/three' }) };

  it('is off by default and is not chosen over the procedural default', async () => {
    const fetchImpl = jest.fn();
    const provider = new HfSpace3DProvider(hfSpace3DConfigFromEnv({}), fetchImpl as any);
    expect(provider.isEnabled()).toBe(false);
    expect(await provider.healthCheck()).toBe(false);
    await expect(provider.generate({ prompt: 'x', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code: 'GPU_WORKER_DISABLED' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(defaultRemote3DProvider({}).name).toBe('gpu-worker');
    expect(defaultRemote3DProvider({}).isEnabled()).toBe(false);
  });

  it('is selected only by HF_SPACE_3D_ENABLED=true when no GPU worker url is set', () => {
    const prev = process.env.ASSET3D_GPU_WORKER_URL;
    delete process.env.ASSET3D_GPU_WORKER_URL;
    try {
      expect(defaultRemote3DProvider({ HF_SPACE_3D_ENABLED: 'true' }).name).toBe('hf_space_3d');
    } finally {
      if (prev !== undefined) process.env.ASSET3D_GPU_WORKER_URL = prev;
    }
  });

  it('uploads the image, calls /image_to_3d and returns a validated, re-rooted GLB', async () => {
    const { fetchImpl, calls } = fakeSpace('me-three.hf.space', {
      result: (api, data) => {
        expect(api).toBe('image_to_3d');
        expect(data[0]).toMatchObject({ path: '/tmp/gradio/abc/reference.png', meta: { _type: 'gradio.FileData' } });
        expect(data.slice(1)).toEqual([true, 0.85, 192]);
        return sse('complete', [{ path: '/tmp/gradio/out/sina3d.glb' }, { path: '/tmp/gradio/out/prep.png' }, '1 vertices']);
      },
      file: (p) => (p.endsWith('.glb') ? response(GLB, { type: 'model/gltf-binary' }) : response('no', { status: 404 })),
    });
    const provider = new HfSpace3DProvider(enabled, fetchImpl);
    const out = await provider.generate({ prompt: 'a chair', referenceImage: { bytes: PNG, mime: 'image/png' } });
    expect(out.provider).toBe('hf_space_3d');
    expect(validateGlb(out.glb).valid).toBe(true);
    expect(out.metadata).toMatchObject({ model: 'stabilityai/TripoSR', space: 'me/three' });
    expect(calls.map((c) => c.url.replace('https://me-three.hf.space', ''))).toEqual([
      '/gradio_api/upload', '/gradio_api/call/image_to_3d', '/gradio_api/call/image_to_3d/evt1', '/gradio_api/file=/tmp/gradio/out/sina3d.glb',
    ]);
  });

  it('rejects a non-GLB payload', async () => {
    const { fetchImpl } = fakeSpace('me-three.hf.space', {
      result: () => sse('complete', [{ path: '/tmp/x.glb' }, null, '']),
      file: () => response(Buffer.from('not a glb at all'), { type: 'model/gltf-binary' }),
    });
    const provider = new HfSpace3DProvider(enabled, fetchImpl);
    await expect(provider.generate({ prompt: 'x', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code: 'GPU_GLB_INVALID' });
  });

  it('needs a reference image', async () => {
    const provider = new HfSpace3DProvider(enabled, jest.fn() as any);
    await expect(provider.generate({ prompt: 'x' })).rejects.toMatchObject({ code: 'REFERENCE_IMAGE_REQUIRED' });
  });
});
