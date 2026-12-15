/**
 * SINA AI STUDIO - generateAsset(prompt) -> GLB, provider-agnostic.
 *
 * Original SINA code. Routing:
 *  - mode "procedural": built-in CPU provider only.
 *  - mode "auto" (default): when a GPU worker is configured and healthy, chain
 *    text -> image (existing image provider pool) -> 3D (GPU worker); any
 *    failure falls back to the built-in provider, with every attempt recorded.
 *  - mode "gpu": GPU path only; fails instead of falling back.
 * A caller-supplied reference image skips the text -> image step.
 */
import { IProvider } from '../providers/interfaces/IProvider';
import logger from '../utils/logger';
import { Asset3DError, Asset3DProvider, Asset3DRequest, Asset3DResult, ReferenceImage } from './providers/Asset3DProvider';
import { ProceduralAsset3DProvider } from './providers/ProceduralAsset3DProvider';
import { GpuWorkerAsset3DProvider } from './providers/GpuWorkerAsset3DProvider';
import { HfSpace3DProvider } from './providers/HfSpace3DProvider';

/** A remote image -> 3D provider (self-hosted GPU worker or the SINA 3D Space). */
export type RemoteAsset3DProvider = Asset3DProvider & { lastHealthReason(): string | undefined };

/**
 * The self-hosted GPU worker wins when ASSET3D_GPU_WORKER_URL is set; otherwise
 * the SINA 3D Hugging Face Space when HF_SPACE_3D_ENABLED=true; otherwise the
 * (disabled) GPU worker, so the default stays procedural-only.
 */
export function defaultRemote3DProvider(env: NodeJS.ProcessEnv = process.env): RemoteAsset3DProvider {
  const worker = new GpuWorkerAsset3DProvider();
  if (worker.isEnabled()) return worker;
  if (env.HF_SPACE_3D_ENABLED === 'true') return new HfSpace3DProvider();
  return worker;
}

export type Asset3DRoutingMode = 'auto' | 'procedural' | 'gpu';

export interface Asset3DAttempt {
  provider: string;
  step: 'text_to_image' | 'image_to_3d' | 'procedural';
  outcome: 'success' | 'skipped' | 'failed';
  code?: string;
  message?: string;
}

export interface GenerateAssetOptions extends Omit<Asset3DRequest, 'prompt'> {
  mode?: Asset3DRoutingMode;
  /** Image provider (usually the Image Pool) used for the text -> image step. */
  imageProvider?: IProvider;
  onStage?: (stage: string, percentage: number) => Promise<void> | void;
}

export interface GenerateAssetResult extends Asset3DResult {
  attempts: Asset3DAttempt[];
  fallback: boolean;
  referenceImageSource?: 'user' | 'image_provider';
}

const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/** Detects PNG / JPEG / WebP by magic bytes; anything else is refused. */
export function sniffImageMime(bytes: Buffer): ReferenceImage['mime'] | null {
  if (bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Decodes a base64 string or data: URL into a checked reference image. */
export function decodeReferenceImage(input: string): ReferenceImage {
  const match = /^data:([a-z/+.-]+);base64,(.*)$/is.exec(input.trim());
  const b64 = (match ? match[2] : input).replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new Asset3DError('INVALID_REFERENCE_IMAGE', 'Reference image is not valid base64', 400);
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length > IMAGE_MAX_BYTES) throw new Asset3DError('INVALID_REFERENCE_IMAGE', 'Reference image is over 10 MB', 400);
  const mime = sniffImageMime(bytes);
  if (!mime) throw new Asset3DError('INVALID_REFERENCE_IMAGE', 'Reference image must be PNG, JPEG or WebP', 400);
  return { bytes, mime };
}

/** Prompt for the concept image that feeds image -> 3D: one centred object, plain background. */
export function referenceImagePrompt(prompt: string): string {
  return `${prompt.trim().slice(0, 600)}. Single isolated game asset, centered, full object in frame, three-quarter view, plain light grey studio background, soft even lighting, no text, no people, no ground shadow.`;
}

export class Asset3DService {
  constructor(
    private readonly procedural: Asset3DProvider = new ProceduralAsset3DProvider(),
    private readonly gpu: RemoteAsset3DProvider = defaultRemote3DProvider(),
  ) {}

  providers(): Asset3DProvider[] { return [this.procedural, this.gpu]; }

  async capabilities(): Promise<Record<string, unknown>> {
    const gpuHealthy = this.gpu.isEnabled() ? await this.gpu.healthCheck() : false;
    return {
      procedural: { enabled: true, provider: this.procedural.name, license: this.procedural.license },
      gpuWorker: {
        enabled: this.gpu.isEnabled(),
        healthy: gpuHealthy,
        ...(this.gpu.isEnabled() && !gpuHealthy ? { reason: this.gpu.lastHealthReason() } : {}),
        ...(gpuHealthy ? { license: this.gpu.license } : {}),
      },
      output: { format: 'glb', mime: 'model/gltf-binary', units: 'meters', upAxis: 'Y' },
    };
  }

  private async conceptImage(prompt: string, imageProvider: IProvider): Promise<ReferenceImage> {
    const out = await imageProvider.generateImage({ prompt: referenceImagePrompt(prompt), size: '1024x1024' });
    const url = String(out?.url || '');
    if (!url.startsWith('data:')) throw new Asset3DError('IMAGE_NOT_INLINE', 'Image provider did not return an inline image', 502);
    return decodeReferenceImage(url);
  }

  async generateAsset(prompt: string, options: GenerateAssetOptions = {}): Promise<GenerateAssetResult> {
    const text = String(prompt || '').trim();
    if (!text) throw new Asset3DError('INVALID_INPUT', 'A non-empty prompt is required', 400);
    const mode = options.mode || 'auto';
    const attempts: Asset3DAttempt[] = [];
    const stage = async (name: string, pct: number) => { if (options.onStage) await options.onStage(name, pct); };
    const base: Asset3DRequest = { prompt: text, seed: options.seed, heightM: options.heightM, lod: options.lod, signal: options.signal };

    const wantGpu = mode !== 'procedural' && (this.gpu.isEnabled() || mode === 'gpu' || Boolean(options.referenceImage));
    if (wantGpu) {
      try {
        if (!this.gpu.isEnabled()) throw new Asset3DError('GPU_WORKER_DISABLED', 'No GPU worker is configured (ASSET3D_GPU_WORKER_URL)', 503);
        if (!(await this.gpu.healthCheck())) throw new Asset3DError('GPU_WORKER_UNAVAILABLE', `GPU worker refused: ${this.gpu.lastHealthReason() || 'unhealthy'}`, 503);
        let reference = options.referenceImage;
        let source: GenerateAssetResult['referenceImageSource'] = reference ? 'user' : undefined;
        if (!reference) {
          if (!options.imageProvider) throw new Asset3DError('NO_IMAGE_PROVIDER', 'No image provider is available for the text -> image step', 503);
          await stage('generating_reference_image', 35);
          try {
            reference = await this.conceptImage(text, options.imageProvider);
            source = 'image_provider';
            attempts.push({ provider: options.imageProvider.name, step: 'text_to_image', outcome: 'success' });
          } catch (error: any) {
            attempts.push({ provider: options.imageProvider.name, step: 'text_to_image', outcome: 'failed', code: error?.code, message: error?.message });
            throw error;
          }
        }
        await stage('generating_3d_on_gpu_worker', 55);
        const result = await this.gpu.generate({ ...base, referenceImage: reference });
        attempts.push({ provider: this.gpu.name, step: 'image_to_3d', outcome: 'success' });
        return { ...result, mode: source === 'image_provider' ? 'text_image_3d' : 'image_to_3d', attempts, fallback: false, referenceImageSource: source };
      } catch (error: any) {
        if (error?.code === 'JOB_CANCELLED') throw error;
        if (!attempts.some((a) => a.step === 'text_to_image' && a.outcome === 'failed')) {
          attempts.push({ provider: this.gpu.name, step: 'image_to_3d', outcome: 'failed', code: error?.code, message: error?.message });
        }
        if (mode === 'gpu') throw error;
        logger.warn('[Asset3DService] GPU path failed, using the built-in procedural provider', { code: error?.code });
      }
    } else {
      attempts.push({ provider: this.gpu.name, step: 'image_to_3d', outcome: 'skipped', message: mode === 'procedural' ? 'procedural mode' : 'no GPU worker configured' });
    }

    await stage('building_procedural_glb', 60);
    const result = await this.procedural.generate(base);
    attempts.push({ provider: this.procedural.name, step: 'procedural', outcome: 'success' });
    return { ...result, attempts, fallback: wantGpu };
  }
}

let defaultService: Asset3DService | null = null;
export function getAsset3DService(): Asset3DService {
  if (!defaultService) defaultService = new Asset3DService();
  return defaultService;
}
export function resetAsset3DService(service: Asset3DService | null = null): void { defaultService = service; }

/** One call, one GLB: the convenience entry point. */
export async function generateAsset(prompt: string, options: GenerateAssetOptions = {}): Promise<GenerateAssetResult> {
  return getAsset3DService().generateAsset(prompt, options);
}
