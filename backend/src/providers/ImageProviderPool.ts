import logger from '../utils/logger';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from './interfaces/IProvider';

export interface ImagePoolAttempt {
  provider: string;
  outcome: 'success' | 'quota_exhausted' | 'rate_limited' | 'transient_error' | 'unavailable';
  statusCode?: number;
  code?: string;
}

export const DEFAULT_IMAGE_ORDER = ['cloudflare-workers-ai', 'pollinations', 'agnes'];

function details(error: any): { statusCode: number; code: string } {
  return {
    statusCode: Number(error?.statusCode || error?.response?.status || error?.status || 0),
    code: String(error?.code || '').toUpperCase(),
  };
}

function classify(error: any): ImagePoolAttempt['outcome'] {
  const { statusCode, code } = details(error);
  if (code === 'QUOTA_EXCEEDED' || code === 'RESOURCE_EXHAUSTED' || error?.quotaExhausted) return 'quota_exhausted';
  if (statusCode === 429 || code === 'MODEL_RATE_LIMITED') return 'rate_limited';
  if (statusCode === 408 || statusCode >= 500 || ['ETIMEDOUT', 'ECONNABORTED', 'ECONNRESET', 'ERR_NETWORK'].includes(code)) {
    return 'transient_error';
  }
  return 'unavailable';
}

/** Image routes kept in code but switched off (hf_space_image: its ZeroGPU slot went to music, 2026-12-21). */
export const RETIRED_IMAGE_PROVIDERS = new Set(['hf_space_image']);

/**
 * Image Pool Provider: tries image providers in IMAGE_PROVIDER_FALLBACK_ORDER
 * (Cloudflare Workers AI first, keyless Pollinations next) and falls back on
 * quota exhaustion, rate limits, timeouts, upstream errors and provider
 * misconfiguration. Only invalid input and job cancellation stop the chain,
 * because every later provider would reject them too.
 */
export class ImageProviderPool implements IProvider {
  readonly name = 'image-pool';
  readonly capabilities = ['image_generation'];

  constructor(private readonly providers: readonly IProvider[] = []) {}

  async initialize(_config: ProviderConfig): Promise<void> {
    // Concrete adapters are initialized by ProviderRegistry.
  }

  orderedProviders(): IProvider[] {
    const configured = (process.env.IMAGE_PROVIDER_FALLBACK_ORDER || DEFAULT_IMAGE_ORDER.join(','))
      .split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const rank = new Map<string, number>(configured.map((name, index) => [name, index] as const));
    return this.providers
      .filter((provider) => provider.capabilities.includes('image_generation'))
      // Retired routes join only when named in IMAGE_PROVIDER_FALLBACK_ORDER.
      .filter((provider) => !RETIRED_IMAGE_PROVIDERS.has(provider.name.toLowerCase()) || rank.has(provider.name.toLowerCase()))
      .map((provider, index) => ({ provider, index }))
      .sort((a, b) => (rank.get(a.provider.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.provider.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
      .map(({ provider }) => provider);
  }

  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    const validation = await this.validateInput('image_generation', params);
    if (!validation.valid) {
      throw Object.assign(new Error(validation.errors?.join('; ') || 'Invalid image input'), {
        statusCode: 400, code: 'INVALID_INPUT', retryable: false,
      });
    }
    const candidates = this.orderedProviders();
    if (!candidates.length) {
      throw Object.assign(new Error('No configured image provider is available'), { statusCode: 503, code: 'NO_IMAGE_PROVIDERS' });
    }

    const attempts: ImagePoolAttempt[] = [];
    let lastError: unknown;
    for (const provider of candidates) {
      try {
        const providerValidation = await provider.validateInput('image_generation', params);
        if (!providerValidation.valid) {
          throw Object.assign(new Error(providerValidation.errors?.join('; ') || 'Invalid image input'), {
            statusCode: 400, code: 'INVALID_INPUT',
          });
        }
        const output = await provider.generateImage(params);
        attempts.push({ provider: provider.name, outcome: 'success' });
        output.metadata = {
          ...(output.metadata || {}),
          imagePool: { selectedProvider: provider.name, attempts: [...attempts] },
        };
        return output;
      } catch (error: any) {
        lastError = error;
        const { statusCode, code } = details(error);
        if (code === 'JOB_CANCELLED') throw error;
        if (code === 'INVALID_INPUT' && provider === candidates[candidates.length - 1]) throw error;
        attempts.push({
          provider: provider.name,
          outcome: code === 'INVALID_INPUT' ? 'unavailable' : classify(error),
          ...(statusCode ? { statusCode } : {}),
          ...(code ? { code } : {}),
        });
        logger.warn('[ImageProviderPool] Advancing to next image provider', {
          failedProvider: provider.name,
          outcome: attempts[attempts.length - 1].outcome,
          code: code || undefined,
        });
      }
    }

    const failure = new Error('All image providers are exhausted or unavailable');
    Object.assign(failure, { code: 'IMAGE_PROVIDER_POOL_EXHAUSTED', statusCode: 503, attempts, cause: lastError });
    throw failure;
  }

  async healthCheck(): Promise<boolean> {
    const checks = await Promise.all(this.orderedProviders().map(async (provider) => {
      try { return await provider.healthCheck(); } catch { return false; }
    }));
    return checks.some(Boolean);
  }

  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }

  async getRateLimit(): Promise<RateLimitStatus> {
    return { remaining: 0, resetTime: 0, limit: 0 };
  }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'image_generation') return { valid: false, errors: ['Image Pool supports image generation only'] };
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) {
      return { valid: false, errors: ['A non-empty image prompt is required'] };
    }
    return { valid: true };
  }

  private unsupported(capability: string): never {
    throw new Error(`Image Pool does not implement ${capability}; route to a capability-specific provider`);
  }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_params: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}

export default ImageProviderPool;
