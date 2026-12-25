/**
 * SINA AI STUDIO - hf_space_3d: image -> GLB through the public SINA 3D Space
 * (TripoSR, MIT) on Hugging Face ZeroGPU.
 *
 * Original SINA code. OFF BY DEFAULT: used only when HF_SPACE_3D_ENABLED=true
 * and no self-hosted ASSET3D_GPU_WORKER_URL is configured. The Space id comes
 * from HF_SPACE_3D_ID; HF_SPACE_TOKEN (or the shared HF_TOKEN) is optional and server-side only.
 * The returned GLB gets the same checks as the GPU worker's: size cap,
 * validateGlb() (no external URIs, bounded triangles), then re-rooted to the
 * bottom centre and scaled to metres.
 */
import { DEFAULT_MAX_GLB_BYTES, validateGlb } from '../glb/GlbValidator';
import { normalizeGlbPlacement } from '../glb/GlbTransform';
import { planAsset } from '../planner';
import { Asset3DError, Asset3DProvider, Asset3DRequest, Asset3DResult } from './Asset3DProvider';
import { FetchLike, GradioSpaceClient } from '../../providers/hfSpaces/GradioSpaceClient';

export const HF_SPACE_3D_NAME = 'hf_space_3d';
export const DEFAULT_HF_3D_SPACE = 'sinasaket3535/sina-3d';

export interface HfSpace3DConfig {
  enabled: boolean;
  spaceId: string;
  token?: string;
  timeoutMs: number;
  meshResolution: 128 | 192 | 256;
  maxBytes: number;
  maxTriangles: number;
  healthTtlMs: number;
}

export function hfSpace3DConfigFromEnv(env: NodeJS.ProcessEnv = process.env): HfSpace3DConfig {
  const timeout = Number(env.HF_SPACE_3D_TIMEOUT_MS);
  const res = Number(env.HF_SPACE_3D_MESH_RESOLUTION);
  return {
    enabled: env.HF_SPACE_3D_ENABLED === 'true',
    spaceId: (env.HF_SPACE_3D_ID || DEFAULT_HF_3D_SPACE).trim(),
    token: (env.HF_SPACE_TOKEN || env.HF_TOKEN || '').trim() || undefined,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 600000) : 240000,
    meshResolution: res === 128 || res === 256 ? res : 192,
    maxBytes: DEFAULT_MAX_GLB_BYTES,
    maxTriangles: 300000,
    healthTtlMs: 60000,
  };
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export class HfSpace3DProvider implements Asset3DProvider {
  readonly name = HF_SPACE_3D_NAME;
  readonly inputKind = 'image' as const;
  readonly license = { code: 'MIT', weights: 'MIT', notes: 'TripoSR via the SINA 3D Hugging Face Space; rembg (MIT) + U2-Net (Apache-2.0)' };
  private health: { ok: boolean; at: number; reason?: string } | null = null;
  private client: GradioSpaceClient | null = null;

  constructor(
    private readonly config: HfSpace3DConfig = hfSpace3DConfigFromEnv(),
    private readonly fetchImpl?: FetchLike,
    private readonly localBaseUrl?: string,
  ) {}

  isEnabled(): boolean { return this.config.enabled; }

  lastHealthReason(): string | undefined { return this.health?.reason; }

  private api(): GradioSpaceClient {
    if (!this.config.enabled) throw new Asset3DError('GPU_WORKER_DISABLED', 'hf_space_3d is off (set HF_SPACE_3D_ENABLED=true)', 503);
    if (!this.client) {
      try {
        this.client = new GradioSpaceClient({
          spaceId: this.config.spaceId, token: this.config.token, timeoutMs: this.config.timeoutMs,
          maxBytes: this.config.maxBytes, fetchImpl: this.fetchImpl, localBaseUrl: this.localBaseUrl,
        });
      } catch (error: any) {
        throw new Asset3DError('GPU_WORKER_DISABLED', error?.message || 'Invalid HF_SPACE_3D_ID', 503);
      }
    }
    return this.client;
  }

  async healthCheck(): Promise<boolean> {
    if (!this.config.enabled) return false;
    if (this.health && Date.now() - this.health.at < this.config.healthTtlMs) return this.health.ok;
    let ok = false;
    try { ok = await this.api().isReachable(); } catch { ok = false; }
    this.health = { ok, at: Date.now(), reason: ok ? undefined : 'Space is unreachable, asleep or building' };
    return ok;
  }

  async generate(request: Asset3DRequest): Promise<Asset3DResult> {
    const client = this.api();
    if (!request.referenceImage) throw new Asset3DError('REFERENCE_IMAGE_REQUIRED', 'hf_space_3d needs a reference image', 400);
    const plan = planAsset(request.prompt, { seed: request.seed, heightM: request.heightM });
    let raw: Buffer;
    let info: unknown;
    try {
      const { mime, bytes } = request.referenceImage;
      const file = await client.upload(bytes, `reference.${EXT[mime] || 'png'}`, mime, request.signal);
      const out = await client.predict('image_to_3d', [file, true, 0.85, this.config.meshResolution], request.signal);
      info = out[2];
      raw = (await client.download(out[0], this.config.maxBytes, request.signal)).bytes;
    } catch (error: any) {
      if (error instanceof Asset3DError) throw error;
      const code = String(error?.code || 'HF_SPACE_ERROR');
      throw new Asset3DError(code, error?.message || 'SINA 3D Space failed', error?.statusCode || 502, Boolean(error?.retryable));
    }
    const first = validateGlb(raw, { maxBytes: this.config.maxBytes, maxTriangles: this.config.maxTriangles });
    if (!first.valid) throw new Asset3DError('GPU_GLB_INVALID', `Space GLB failed validation: ${first.errors.slice(0, 5).join('; ')}`);
    const placed = normalizeGlbPlacement(raw, first.stats, plan.heightM, `SINA_${plan.kind}`, {
      sina: { prompt: request.prompt.slice(0, 500), provider: this.name, model: 'stabilityai/TripoSR', units: 'meters', upAxis: 'Y', origin: 'bottom-center' },
    });
    const final = validateGlb(placed, { maxBytes: this.config.maxBytes + 64 * 1024, maxTriangles: this.config.maxTriangles });
    if (!final.valid) throw new Asset3DError('GPU_GLB_INVALID', `Re-rooted GLB failed validation: ${final.errors.slice(0, 5).join('; ')}`);
    return {
      glb: placed,
      provider: this.name,
      mode: 'image_to_3d',
      stats: final.stats,
      plan,
      metadata: {
        model: 'stabilityai/TripoSR', space: this.config.spaceId, license: this.license,
        info: typeof info === 'string' ? info.slice(0, 200) : undefined, warnings: final.warnings,
      },
    };
  }
}
