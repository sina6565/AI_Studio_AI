/**
 * SINA AI STUDIO - hf_space_image: text -> image through the public SINA Image
 * Space (Z-Image-Turbo, Apache-2.0) on Hugging Face ZeroGPU.
 *
 * Original SINA code. OFF BY DEFAULT: registered only when
 * HF_SPACE_IMAGE_ENABLED=true. The Space id comes from HF_SPACE_IMAGE_ID.
 * HF_SPACE_TOKEN (or the shared HF_TOKEN) is optional (server-side only; it makes calls count against
 * that account's ZeroGPU quota instead of the server IP's anonymous quota).
 */
import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, ImageGenParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';
import { FetchLike, GradioSpaceClient, HfSpaceError } from './GradioSpaceClient';

export const HF_SPACE_IMAGE_NAME = 'hf_space_image';
export const DEFAULT_HF_IMAGE_SPACE = 'sinasaket3535/sina-image';
/** Presets the Space accepts (see hf-spaces/sina-image/app.py SIZES). */
export const HF_IMAGE_SIZES = ['1024x1024', '768x768', '512x512', '1152x864', '864x1152', '1280x720', '720x1280'];
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

export interface HfSpaceImageConfig {
  enabled: boolean;
  spaceId: string;
  token?: string;
  timeoutMs: number;
}

export function hfSpaceImageConfigFromEnv(env: NodeJS.ProcessEnv = process.env): HfSpaceImageConfig {
  const timeout = Number(env.HF_SPACE_IMAGE_TIMEOUT_MS);
  return {
    enabled: env.HF_SPACE_IMAGE_ENABLED === 'true',
    spaceId: (env.HF_SPACE_IMAGE_ID || DEFAULT_HF_IMAGE_SPACE).trim(),
    token: (env.HF_SPACE_TOKEN || env.HF_TOKEN || '').trim() || undefined,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 600000) : 180000,
  };
}

/** Closest Space preset by aspect ratio, then area. */
export function nearestImageSize(size?: string): string {
  const m = /^(\d{2,5})\s*[x×*]\s*(\d{2,5})$/.exec(String(size || '').trim());
  if (!m) return '1024x1024';
  const w = Number(m[1]);
  const h = Number(m[2]);
  let best = HF_IMAGE_SIZES[0];
  let bestScore = Infinity;
  for (const preset of HF_IMAGE_SIZES) {
    const [pw, ph] = preset.split('x').map(Number);
    const score = Math.abs(Math.log((pw / ph) / (w / h))) * 4 + Math.abs(Math.log((pw * ph) / (w * h)));
    if (score < bestScore) { best = preset; bestScore = score; }
  }
  return best;
}

function sniffMime(bytes: Buffer, fallback: string): string {
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return fallback;
}

export class HfSpaceImageProvider implements IProvider {
  readonly name = HF_SPACE_IMAGE_NAME;
  readonly capabilities = ['image_generation'];
  private client: GradioSpaceClient | null = null;

  constructor(
    private readonly config: HfSpaceImageConfig = hfSpaceImageConfigFromEnv(),
    private readonly fetchImpl?: FetchLike,
    private readonly localBaseUrl?: string,
  ) {}

  isEnabled(): boolean { return this.config.enabled; }

  private api(): GradioSpaceClient {
    if (!this.config.enabled) throw new HfSpaceError('HF_SPACE_DISABLED', 'hf_space_image is off (set HF_SPACE_IMAGE_ENABLED=true)', 503);
    if (!this.client) {
      this.client = new GradioSpaceClient({
        spaceId: this.config.spaceId, token: this.config.token, timeoutMs: this.config.timeoutMs,
        maxBytes: MAX_IMAGE_BYTES, fetchImpl: this.fetchImpl, localBaseUrl: this.localBaseUrl,
      });
    }
    return this.client;
  }

  async initialize(_config?: ProviderConfig): Promise<void> {
    this.api();
  }

  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    const prompt = String(params?.prompt || '').trim().slice(0, 600);
    if (!prompt) throw new HfSpaceError('INVALID_INPUT', 'A non-empty prompt is required', 400);
    const size = nearestImageSize(params.size);
    const steps = Math.min(12, Math.max(4, Math.round(Number(params.steps) || 9)));
    const seed = Number.isInteger(params.seed) && (params.seed as number) > 0 ? (params.seed as number) : 0;
    const client = this.api();
    const started = Date.now();
    const out = await client.predict('generate', [prompt, size, steps, seed, true]);
    const { bytes, contentType } = await client.download(out[0]);
    if (!bytes.length) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'Space returned an empty image');
    const format = sniffMime(bytes, contentType.startsWith('image/') ? contentType : 'image/webp');
    return {
      id: randomUUID(),
      url: `data:${format};base64,${bytes.toString('base64')}`,
      format,
      size: bytes.length,
      metadata: {
        provider: this.name,
        space: this.config.spaceId,
        model: 'Tongyi-MAI/Z-Image-Turbo',
        license: 'Apache-2.0',
        imageSize: size,
        steps,
        seed: typeof out[1] === 'number' ? out[1] : undefined,
        note: typeof out[2] === 'string' ? out[2].slice(0, 300) : undefined,
        elapsedMs: Date.now() - started,
        apiKeyRequired: false,
      },
    };
  }

  async generateVideo(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_image only generates images', 400); }
  async generateAudio(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_image only generates images', 400); }
  async synthesizeSpeech(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_image only generates images', 400); }

  async healthCheck(): Promise<boolean> {
    if (!this.config.enabled) return false;
    return this.api().isReachable();
  }

  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'image') return { valid: false, errors: [`hf_space_image does not support ${type}`] };
    return String(input?.prompt || '').trim() ? { valid: true } : { valid: false, errors: ['prompt is required'] };
  }

  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }
}
