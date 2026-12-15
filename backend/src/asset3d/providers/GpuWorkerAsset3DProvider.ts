/**
 * SINA AI STUDIO - adapter for a self-hosted GPU image->3D worker over HTTP.
 *
 * Original SINA code. Fail-closed by design:
 *  - disabled unless ASSET3D_GPU_WORKER_URL is set (no default host, nothing paid is enabled);
 *  - the worker must declare its model's code, weights and dependency licenses on
 *    GET /v1/health, and every one must be on ASSET3D_GPU_ALLOWED_LICENSES;
 *  - responses are size-capped while streaming, time-limited, and must be a GLB
 *    that passes validateGlb() (no external URIs, bounded triangles);
 *  - the result is re-rooted to the bottom centre and scaled to metres.
 *
 * Worker contract (SINA spec, docs/ASSET_3D_PIPELINE.md):
 *   GET  /v1/health       -> { status: "ok", model: { id, codeLicense, weightsLicense, dependencies: [{ name, license }] } }
 *   POST /v1/image-to-3d  { image: { data: <base64>, mime }, prompt, seed, targetTriangles }
 *                         -> 200 model/gltf-binary
 */
import { DEFAULT_MAX_GLB_BYTES, validateGlb } from '../glb/GlbValidator';
import { normalizeGlbPlacement } from '../glb/GlbTransform';
import { planAsset } from '../planner';
import { Asset3DError, Asset3DProvider, Asset3DRequest, Asset3DResult } from './Asset3DProvider';

export const GPU_PROVIDER_NAME = 'gpu-worker';
export const DEFAULT_ALLOWED_LICENSES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'MPL-2.0'];

export interface GpuWorkerConfig {
  url?: string;
  token?: string;
  timeoutMs: number;
  maxBytes: number;
  maxTriangles: number;
  allowedLicenses: string[];
  healthTtlMs: number;
}

type FetchLike = (input: string, init?: any) => Promise<any>;

export function gpuWorkerConfigFromEnv(env: NodeJS.ProcessEnv = process.env): GpuWorkerConfig {
  const num = (value: string | undefined, fallback: number, max: number) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
  };
  return {
    url: (env.ASSET3D_GPU_WORKER_URL || '').trim() || undefined,
    token: (env.ASSET3D_GPU_WORKER_TOKEN || '').trim() || undefined,
    timeoutMs: num(env.ASSET3D_GPU_TIMEOUT_MS, 180000, 600000),
    maxBytes: num(env.ASSET3D_GPU_MAX_BYTES, DEFAULT_MAX_GLB_BYTES, 64 * 1024 * 1024),
    maxTriangles: num(env.ASSET3D_GPU_MAX_TRIANGLES, 300000, 2000000),
    allowedLicenses: (env.ASSET3D_GPU_ALLOWED_LICENSES || DEFAULT_ALLOWED_LICENSES.join(','))
      .split(',').map((s) => s.trim()).filter(Boolean),
    healthTtlMs: 60000,
  };
}

function safeBaseUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** Reads a fetch Response body, aborting once it exceeds maxBytes. */
export async function readCapped(response: any, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers?.get?.('content-length') || 0);
  if (declared && declared > maxBytes) throw new Asset3DError('GPU_RESPONSE_TOO_LARGE', `GPU worker response is ${declared} bytes, over the ${maxBytes} byte cap`);
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new Asset3DError('GPU_RESPONSE_TOO_LARGE', 'GPU worker response is over the size cap');
    return buf;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Asset3DError('GPU_RESPONSE_TOO_LARGE', 'GPU worker response is over the size cap');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export class GpuWorkerAsset3DProvider implements Asset3DProvider {
  readonly name = GPU_PROVIDER_NAME;
  readonly inputKind = 'image' as const;
  license: { code: string; weights?: string; notes?: string } = { code: 'unknown', notes: 'Declared by the worker on /v1/health' };
  private health: { ok: boolean; at: number; reason?: string; model?: string } | null = null;
  private readonly base: URL | null;

  constructor(private readonly config: GpuWorkerConfig = gpuWorkerConfigFromEnv(), private readonly fetchImpl: FetchLike = (globalThis as any).fetch) {
    this.base = safeBaseUrl(config.url);
  }

  isEnabled(): boolean { return Boolean(this.base); }

  lastHealthReason(): string | undefined { return this.health?.reason; }

  private endpoint(pathname: string): string {
    if (!this.base) throw new Asset3DError('GPU_WORKER_DISABLED', 'ASSET3D_GPU_WORKER_URL is not set', 503);
    return new URL(pathname.replace(/^\//, ''), this.base.href.endsWith('/') ? this.base.href : `${this.base.href}/`).toString();
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { ...(this.config.token ? { Authorization: `Bearer ${this.config.token}` } : {}), ...extra };
  }

  async healthCheck(): Promise<boolean> {
    if (!this.base) return false;
    if (this.health && Date.now() - this.health.at < this.config.healthTtlMs) return this.health.ok;
    const fail = (reason: string) => { this.health = { ok: false, at: Date.now(), reason }; return false; };
    try {
      const res = await this.fetchImpl(this.endpoint('/v1/health'), { headers: this.headers({ Accept: 'application/json' }), signal: AbortSignal.timeout(10000) });
      if (!res.ok) return fail(`health returned HTTP ${res.status}`);
      const body = JSON.parse((await readCapped(res, 64 * 1024)).toString('utf8'));
      const model = body?.model;
      if (body?.status !== 'ok' || !model || typeof model.id !== 'string') return fail('health response is missing status or model');
      const declared: Array<[string, unknown]> = [['code', model.codeLicense], ['weights', model.weightsLicense]];
      for (const dep of Array.isArray(model.dependencies) ? model.dependencies : []) declared.push([`dependency ${String(dep?.name)}`, dep?.license]);
      if (!Array.isArray(model.dependencies)) return fail('worker must list its dependencies and their licenses');
      for (const [what, lic] of declared) {
        if (typeof lic !== 'string' || !this.config.allowedLicenses.includes(lic)) return fail(`${what} license ${String(lic)} is not on the allowlist`);
      }
      this.license = { code: model.codeLicense, weights: model.weightsLicense, notes: `model ${model.id}` };
      this.health = { ok: true, at: Date.now(), model: model.id };
      return true;
    } catch (error) {
      return fail(error instanceof Error ? error.message : 'health check failed');
    }
  }

  async generate(request: Asset3DRequest): Promise<Asset3DResult> {
    if (!this.base) throw new Asset3DError('GPU_WORKER_DISABLED', 'ASSET3D_GPU_WORKER_URL is not set', 503);
    if (!request.referenceImage) throw new Asset3DError('REFERENCE_IMAGE_REQUIRED', 'The GPU worker needs a reference image', 400);
    if (!(await this.healthCheck())) {
      throw new Asset3DError('GPU_WORKER_UNAVAILABLE', `GPU worker refused: ${this.health?.reason || 'unhealthy'}`, 503, true);
    }
    const plan = planAsset(request.prompt, { seed: request.seed, heightM: request.heightM });
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    const signal = request.signal ? (AbortSignal as any).any([request.signal, timeout]) : timeout;
    let res: any;
    try {
      res = await this.fetchImpl(this.endpoint('/v1/image-to-3d'), {
        method: 'POST',
        headers: this.headers({ 'Content-Type': 'application/json', Accept: 'model/gltf-binary' }),
        body: JSON.stringify({
          image: { data: request.referenceImage.bytes.toString('base64'), mime: request.referenceImage.mime },
          prompt: request.prompt.slice(0, 1000),
          seed: plan.seed,
          targetTriangles: Math.min(this.config.maxTriangles, 100000),
        }),
        signal,
        redirect: 'error',
      });
    } catch (error: any) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new Asset3DError(timedOut ? 'GPU_WORKER_TIMEOUT' : 'GPU_WORKER_UNREACHABLE', timedOut ? 'GPU worker timed out' : 'GPU worker is unreachable', 504, true);
    }
    if (!res.ok) throw new Asset3DError('GPU_WORKER_HTTP_ERROR', `GPU worker returned HTTP ${res.status}`, 502, res.status >= 500);
    const type = String(res.headers?.get?.('content-type') || '');
    if (!/model\/gltf-binary|application\/octet-stream/.test(type)) throw new Asset3DError('GPU_WORKER_BAD_TYPE', `GPU worker returned ${type || 'no content type'}, not a GLB`);
    const raw = await readCapped(res, this.config.maxBytes);
    const first = validateGlb(raw, { maxBytes: this.config.maxBytes, maxTriangles: this.config.maxTriangles });
    if (!first.valid) throw new Asset3DError('GPU_GLB_INVALID', `GPU worker GLB failed validation: ${first.errors.slice(0, 5).join('; ')}`);
    const placed = normalizeGlbPlacement(raw, first.stats, plan.heightM, `SINA_${plan.kind}`, {
      sina: { prompt: request.prompt.slice(0, 500), provider: this.name, model: this.health?.model, units: 'meters', upAxis: 'Y', origin: 'bottom-center' },
    });
    const final = validateGlb(placed, { maxBytes: this.config.maxBytes + 64 * 1024, maxTriangles: this.config.maxTriangles });
    if (!final.valid) throw new Asset3DError('GPU_GLB_INVALID', `Re-rooted GLB failed validation: ${final.errors.slice(0, 5).join('; ')}`);
    return {
      glb: placed,
      provider: this.name,
      mode: 'image_to_3d',
      stats: final.stats,
      plan,
      metadata: { model: this.health?.model, license: this.license, warnings: final.warnings },
    };
  }
}
