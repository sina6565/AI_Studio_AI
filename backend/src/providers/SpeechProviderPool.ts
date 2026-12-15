import logger from '../utils/logger';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from './interfaces/IProvider';
import { detectSpeechLanguage } from './piper/language';

/** Persian goes to self-hosted Piper first; en/es to Cloudflare Deepgram Aura (opt-in). */
export const DEFAULT_TTS_ORDER_FA = ['piper'];
export const DEFAULT_TTS_ORDER = ['cloudflare-workers-ai', 'agnes', 'piper'];

function retryable(error: any): boolean {
  const status = Number(error?.statusCode || error?.response?.status || error?.status || 0);
  const code = String(error?.code || '').toUpperCase();
  if (code === 'INVALID_INPUT' || code === 'TTS_VOICE_NOT_ALLOWED' || code === 'JOB_CANCELLED') return false;
  return status === 0 || status === 408 || status === 429 || status >= 500 || error?.retryable === true;
}

/**
 * Speech Pool Provider: picks a text-to-speech provider by language. Persian
 * (explicit `language: "fa"` or mostly Persian-script text) is routed to
 * Piper; other languages to the providers in TTS_PROVIDER_FALLBACK_ORDER.
 * A provider is only tried when its own validateInput accepts the request.
 */
export class SpeechProviderPool implements IProvider {
  readonly name = 'speech-pool';
  readonly capabilities = ['text_to_speech'];

  constructor(private readonly providers: readonly IProvider[] = []) {}

  async initialize(_config: ProviderConfig): Promise<void> { /* adapters are initialized by ProviderRegistry */ }

  orderedFor(language: string): IProvider[] {
    const raw = language === 'fa' ? process.env.TTS_PROVIDER_ORDER_FA : process.env.TTS_PROVIDER_FALLBACK_ORDER;
    const configured = (raw || (language === 'fa' ? DEFAULT_TTS_ORDER_FA : DEFAULT_TTS_ORDER).join(','))
      .split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const rank = new Map<string, number>(configured.map((name, index) => [name, index] as const));
    return this.providers
      .filter((provider) => provider.capabilities.includes('text_to_speech'))
      .map((provider, index) => ({ provider, index }))
      .sort((a, b) => (rank.get(a.provider.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.provider.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
      .map(({ provider }) => provider);
  }

  /** Providers that accept this request, best first. */
  async candidates(params: TTSParams): Promise<IProvider[]> {
    const language = detectSpeechLanguage(params?.text || '', params?.language);
    const request = { ...params, language };
    const accepted: IProvider[] = [];
    for (const provider of this.orderedFor(language)) {
      try {
        if ((await provider.validateInput('text_to_speech', request)).valid) accepted.push(provider);
      } catch { /* treat as not accepting */ }
    }
    return accepted;
  }

  async synthesizeSpeech(params: TTSParams): Promise<GeneratedContent> {
    const text = typeof params?.text === 'string' ? params.text.trim() : '';
    if (!text) throw Object.assign(new Error('Text is required for text-to-speech'), { statusCode: 400, code: 'INVALID_INPUT', retryable: false });
    const language = detectSpeechLanguage(text, params.language);
    const candidates = await this.candidates(params);
    if (!candidates.length) {
      throw Object.assign(new Error(`No enabled text-to-speech provider supports language "${language}"`), {
        statusCode: 422, code: 'TTS_LANGUAGE_UNSUPPORTED', retryable: false,
      });
    }
    let lastError: unknown;
    for (const provider of candidates) {
      try {
        const output = await provider.synthesizeSpeech({ ...params, language });
        output.metadata = { ...(output.metadata || {}), pool: this.name, provider: output.metadata?.provider || provider.name, language };
        return output;
      } catch (error) {
        lastError = error;
        if (!retryable(error)) throw error;
        logger.warn('[SpeechPool] Provider failed; trying next', { provider: provider.name, message: (error as Error)?.message });
      }
    }
    throw lastError;
  }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'text_to_speech') return { valid: false, errors: [`Speech pool does not support ${type}`] };
    if (!(typeof input?.text === 'string' && input.text.trim())) return { valid: false, errors: ['Text is required for text-to-speech'] };
    return (await this.candidates(input)).length
      ? { valid: true }
      : { valid: false, errors: [`No enabled text-to-speech provider supports language "${detectSpeechLanguage(input.text, input.language)}"`] };
  }

  async healthCheck(): Promise<boolean> {
    for (const provider of this.providers) {
      try { if (await provider.healthCheck()) return true; } catch { /* next */ }
    }
    return false;
  }

  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }
  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: Number.MAX_SAFE_INTEGER, resetTime: 0, limit: Number.MAX_SAFE_INTEGER }; }

  private unsupported(capability: string): never { throw new Error(`Speech pool does not implement ${capability}`); }
  async generateImage(_params: ImageGenParams): Promise<GeneratedContent> { return this.unsupported('image generation'); }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
}
