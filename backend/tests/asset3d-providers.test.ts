/**
 * SINA AI STUDIO - GPU worker adapter (fail-closed) and generateAsset() routing.
 */
import { GpuWorkerAsset3DProvider, gpuWorkerConfigFromEnv, GpuWorkerConfig } from '../src/asset3d/providers/GpuWorkerAsset3DProvider';
import { Asset3DService, decodeReferenceImage, sniffImageMime, referenceImagePrompt } from '../src/asset3d/Asset3DService';
import { ProceduralAsset3DProvider } from '../src/asset3d/providers/ProceduralAsset3DProvider';
import { buildProceduralGlb } from '../src/asset3d/proceduralBuilder';
import { validateGlb } from '../src/asset3d/glb/GlbValidator';
import { writeGlb } from '../src/asset3d/glb/GlbWriter';
import { sphere } from '../src/asset3d/geometry/primitives';
import { mat4, transformMesh } from '../src/asset3d/geometry/mesh';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const PNG_DATA_URL = `data:image/png;base64,${PNG.toString('base64')}`;

const HEALTHY = { status: 'ok', model: { id: 'triposr', codeLicense: 'MIT', weightsLicense: 'MIT', dependencies: [{ name: 'torchmcubes', license: 'MPL-2.0' }, { name: 'rembg', license: 'MIT' }] } };

/** A unit-ish GLB in arbitrary placement, like a model would return. */
const workerGlb = writeGlb({ name: 'worker', primitives: [{ mesh: transformMesh(sphere(0.5, 16, 8), mat4.translation([0.2, 0.1, 0])), material: { name: 'm', baseColor: '#808080', metallic: 0, roughness: 1 } }] });

function response(body: Buffer | string | object, init: { status?: number; type?: string; length?: number } = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const headers = new Map<string, string>([['content-type', init.type || 'application/json']]);
  if (init.length !== undefined) headers.set('content-length', String(init.length));
  return {
    ok: (init.status || 200) < 400,
    status: init.status || 200,
    headers: { get: (k: string) => headers.get(k.toLowerCase()) || null },
    body: {
      getReader: () => {
        let sent = false;
        return { read: async () => (sent ? { done: true, value: undefined } : ((sent = true), { done: false, value: new Uint8Array(buf) })), cancel: async () => undefined };
      },
    },
  };
}

function cfg(over: Partial<GpuWorkerConfig> = {}): GpuWorkerConfig {
  return { ...gpuWorkerConfigFromEnv({}), url: 'http://gpu.internal:8000', ...over };
}

function fakeWorker(handlers: { health?: () => any; generate?: (init: any) => any }) {
  const calls: Array<{ url: string; init: any }> = [];
  const fetchImpl = jest.fn(async (url: string, init: any = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/v1/health')) return handlers.health ? handlers.health() : response(HEALTHY);
    if (url.endsWith('/v1/image-to-3d')) return handlers.generate ? handlers.generate(init) : response(workerGlb, { type: 'model/gltf-binary' });
    return response('not found', { status: 404 });
  });
  return { fetchImpl, calls };
}

describe('GPU worker adapter is fail-closed', () => {
  it('is disabled without ASSET3D_GPU_WORKER_URL and never calls the network', async () => {
    const { fetchImpl } = fakeWorker({});
    const gpu = new GpuWorkerAsset3DProvider(gpuWorkerConfigFromEnv({}), fetchImpl);
    expect(gpu.isEnabled()).toBe(false);
    expect(await gpu.healthCheck()).toBe(false);
    await expect(gpu.generate({ prompt: 'x', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code: 'GPU_WORKER_DISABLED' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects non-http(s) URLs and URLs with credentials', () => {
    expect(new GpuWorkerAsset3DProvider(cfg({ url: 'file:///etc/passwd' })).isEnabled()).toBe(false);
    expect(new GpuWorkerAsset3DProvider(cfg({ url: 'http://user:pw@gpu.internal' })).isEnabled()).toBe(false);
    expect(new GpuWorkerAsset3DProvider(cfg({ url: 'not a url' })).isEnabled()).toBe(false);
  });

  it.each([
    ['non-commercial weights', { ...HEALTHY, model: { ...HEALTHY.model, weightsLicense: 'CC-BY-NC-4.0' } }],
    ['nvdiffrast dependency', { ...HEALTHY, model: { ...HEALTHY.model, dependencies: [{ name: 'nvdiffrast', license: 'NVIDIA-Source-Code-NC' }] } }],
    ['undeclared dependencies', { ...HEALTHY, model: { ...HEALTHY.model, dependencies: undefined } }],
    ['bad status', { status: 'starting', model: HEALTHY.model }],
  ])('refuses a worker that declares %s', async (_label, health) => {
    const { fetchImpl, calls } = fakeWorker({ health: () => response(health) });
    const gpu = new GpuWorkerAsset3DProvider(cfg(), fetchImpl);
    expect(await gpu.healthCheck()).toBe(false);
    await expect(gpu.generate({ prompt: 'rock', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code: 'GPU_WORKER_UNAVAILABLE' });
    expect(calls.some((c) => c.url.endsWith('/v1/image-to-3d'))).toBe(false);
  });

  it('requires a reference image', async () => {
    const gpu = new GpuWorkerAsset3DProvider(cfg(), fakeWorker({}).fetchImpl);
    await expect(gpu.generate({ prompt: 'rock' })).rejects.toMatchObject({ code: 'REFERENCE_IMAGE_REQUIRED' });
  });

  it('accepts a valid worker GLB, sends the image + token, and re-roots it in metres', async () => {
    const { fetchImpl, calls } = fakeWorker({});
    const gpu = new GpuWorkerAsset3DProvider(cfg({ token: 'secret-token' }), fetchImpl);
    const result = await gpu.generate({ prompt: 'a mossy rock', heightM: 1.5, referenceImage: { bytes: PNG, mime: 'image/png' } });
    const post = calls.find((c) => c.url === 'http://gpu.internal:8000/v1/image-to-3d')!;
    expect(post.init.headers.Authorization).toBe('Bearer secret-token');
    expect(post.init.redirect).toBe('error');
    expect(JSON.parse(post.init.body).image).toEqual({ data: PNG.toString('base64'), mime: 'image/png' });
    expect(result.mode).toBe('image_to_3d');
    const check = validateGlb(result.glb);
    expect(check.valid).toBe(true);
    expect(check.stats.bounds!.min[1]).toBeCloseTo(0, 3);
    expect(check.stats.sizeM![1]).toBeCloseTo(1.5, 3);
    expect(result.metadata.license).toMatchObject({ code: 'MIT', weights: 'MIT' });
  });

  it.each([
    ['an HTML error page', () => response('<html>oops</html>', { type: 'text/html' }), 'GPU_WORKER_BAD_TYPE'],
    ['an HTTP 500', () => response('fail', { status: 500, type: 'text/plain' }), 'GPU_WORKER_HTTP_ERROR'],
    ['a declared oversize body', () => response(workerGlb, { type: 'model/gltf-binary', length: 999_999_999 }), 'GPU_RESPONSE_TOO_LARGE'],
    ['a streamed oversize body', () => response(Buffer.alloc(5000), { type: 'model/gltf-binary' }), 'GPU_RESPONSE_TOO_LARGE'],
    ['bytes that are not a GLB', () => response(Buffer.alloc(64, 7), { type: 'model/gltf-binary' }), 'GPU_GLB_INVALID'],
  ])('rejects %s', async (_label, generate, code) => {
    const gpu = new GpuWorkerAsset3DProvider(cfg({ maxBytes: code === 'GPU_RESPONSE_TOO_LARGE' && _label.includes('streamed') ? 1000 : 25 * 1024 * 1024 }), fakeWorker({ generate }).fetchImpl);
    await expect(gpu.generate({ prompt: 'rock', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code });
  });

  it('rejects a GLB over the triangle cap', async () => {
    const gpu = new GpuWorkerAsset3DProvider(cfg({ maxTriangles: 10 }), fakeWorker({}).fetchImpl);
    await expect(gpu.generate({ prompt: 'rock', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code: 'GPU_GLB_INVALID' });
  });

  it('maps a timeout to GPU_WORKER_TIMEOUT', async () => {
    const generate = () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); };
    const gpu = new GpuWorkerAsset3DProvider(cfg(), fakeWorker({ generate }).fetchImpl);
    await expect(gpu.generate({ prompt: 'rock', referenceImage: { bytes: PNG, mime: 'image/png' } })).rejects.toMatchObject({ code: 'GPU_WORKER_TIMEOUT' });
  });
});

describe('reference images', () => {
  it('sniffs PNG / JPEG / WebP and refuses anything else', () => {
    expect(sniffImageMime(PNG)).toBe('image/png');
    expect(sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageMime(Buffer.from('RIFF0000WEBPVP8 '))).toBe('image/webp');
    expect(sniffImageMime(Buffer.from('<svg></svg>'))).toBeNull();
    expect(decodeReferenceImage(PNG_DATA_URL).mime).toBe('image/png');
    expect(() => decodeReferenceImage(Buffer.from('<svg/>').toString('base64'))).toThrow(/PNG, JPEG or WebP/);
    expect(() => decodeReferenceImage('###')).toThrow(/base64/);
  });

  it('builds a single-object, plain-background concept prompt', () => {
    expect(referenceImagePrompt('a red mushroom')).toMatch(/^a red mushroom\. Single isolated game asset/);
  });
});

describe('generateAsset routing', () => {
  const imageProvider = (url = PNG_DATA_URL) => ({
    name: 'image-pool',
    capabilities: ['image_generation'],
    generateImage: jest.fn(async () => ({ id: 'i', url, format: 'image/png', size: 10 })),
  }) as any;

  it('uses the free procedural provider when no GPU worker is configured', async () => {
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(gpuWorkerConfigFromEnv({})));
    const img = imageProvider();
    const result = await service.generateAsset('wooden crate', { lod: true, imageProvider: img });
    expect(result.provider).toBe('sina-procedural');
    expect(result.fallback).toBe(false);
    expect(result.lodGlb).toBeDefined();
    expect(img.generateImage).not.toHaveBeenCalled();
    expect(result.attempts.map((a) => `${a.step}:${a.outcome}`)).toEqual(['image_to_3d:skipped', 'procedural:success']);
    expect(result.glb.equals(buildProceduralGlb('wooden crate').glb)).toBe(true);
  });

  it('chains text -> image -> 3D when a healthy GPU worker exists', async () => {
    const { fetchImpl, calls } = fakeWorker({});
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(cfg(), fetchImpl));
    const img = imageProvider();
    const stages: string[] = [];
    const result = await service.generateAsset('a mossy rock', { imageProvider: img, onStage: (s) => { stages.push(s); } });
    expect(result.mode).toBe('text_image_3d');
    expect(result.provider).toBe('gpu-worker');
    expect(result.referenceImageSource).toBe('image_provider');
    expect(img.generateImage.mock.calls[0][0].prompt).toMatch(/Single isolated game asset/);
    expect(JSON.parse(calls.find((c) => c.url.endsWith('/v1/image-to-3d'))!.init.body).image.data).toBe(PNG.toString('base64'));
    expect(stages).toEqual(['generating_reference_image', 'generating_3d_on_gpu_worker']);
  });

  it('falls back to procedural in auto mode when the GPU path fails, and records why', async () => {
    const generate = () => response('<html/>', { type: 'text/html' });
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(cfg(), fakeWorker({ generate }).fetchImpl));
    const result = await service.generateAsset('a mossy rock', { imageProvider: imageProvider() });
    expect(result.provider).toBe('sina-procedural');
    expect(result.fallback).toBe(true);
    expect(result.attempts.find((a) => a.step === 'image_to_3d')).toMatchObject({ outcome: 'failed', code: 'GPU_WORKER_BAD_TYPE' });
  });

  it('falls back when the image step returns a remote URL instead of inline bytes', async () => {
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(cfg(), fakeWorker({}).fetchImpl));
    const result = await service.generateAsset('a mossy rock', { imageProvider: imageProvider('https://example.com/a.png') });
    expect(result.fallback).toBe(true);
    expect(result.attempts[0]).toMatchObject({ step: 'text_to_image', outcome: 'failed', code: 'IMAGE_NOT_INLINE' });
  });

  it('gpu mode fails instead of falling back', async () => {
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(gpuWorkerConfigFromEnv({})));
    await expect(service.generateAsset('rock', { mode: 'gpu' })).rejects.toMatchObject({ code: 'GPU_WORKER_DISABLED' });
  });

  it('procedural mode never touches the GPU worker', async () => {
    const { fetchImpl } = fakeWorker({});
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(cfg(), fetchImpl));
    const result = await service.generateAsset('rock', { mode: 'procedural' });
    expect(result.provider).toBe('sina-procedural');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a user reference image goes straight to image -> 3D', async () => {
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(cfg(), fakeWorker({}).fetchImpl));
    const img = imageProvider();
    const result = await service.generateAsset('rock', { referenceImage: decodeReferenceImage(PNG_DATA_URL), imageProvider: img });
    expect(result.mode).toBe('image_to_3d');
    expect(result.referenceImageSource).toBe('user');
    expect(img.generateImage).not.toHaveBeenCalled();
  });

  it('reports capabilities without enabling anything paid', async () => {
    const service = new Asset3DService(new ProceduralAsset3DProvider(), new GpuWorkerAsset3DProvider(gpuWorkerConfigFromEnv({})));
    expect(await service.capabilities()).toMatchObject({ procedural: { enabled: true }, gpuWorker: { enabled: false, healthy: false }, output: { format: 'glb' } });
  });
});
