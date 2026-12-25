import { randomUUID } from 'crypto';
import logger from '../../utils/logger';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, SpeechToTextParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';

/**
 * Cloudflare Workers AI provider (REST API).
 *
 * Free tier: 10,000 neurons per day per account. Requests over the daily
 * allocation are rejected with error 3036 (HTTP 429) and are never billed on a
 * free account. This adapter treats that rejection as "quota exhausted": it
 * fails fast with a non-retryable error until the allocation resets at
 * 00:00 UTC so a pool can fall back to the next provider without spending
 * another round trip.
 *
 * Image generation is always enabled when credentials are configured. Text,
 * speech-to-text and text-to-speech are opt-in so they do not consume the
 * neuron budget that image generation relies on.
 */

export const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4/accounts';

export const CLOUDFLARE_DEFAULT_MODELS = {
  image: '@cf/black-forest-labs/flux-1-schnell',
  text: '@cf/meta/llama-3.1-8b-instruct-fp8-fast',
  stt: '@cf/openai/whisper-large-v3-turbo',
  // @cf/myshell-ai/melotts was deprecated by Cloudflare on 2026-11-20 and now
  // answers HTTP 410 (error 5028). Deepgram Aura 1 is the remaining hosted
  // TTS model; it is English only and costs far more neurons per request.
  tts: '@cf/deepgram/aura-1',
} as const;

/** Translation model for Persian image prompts (MIT, fairseq; ~1 neuron per short prompt on the free tier). */
export const CLOUDFLARE_TRANSLATION_MODEL = '@cf/meta/m2m100-1.2b';
/** Arabic-script letters (Persian, incl. presentation forms). */
const PERSIAN_SCRIPT = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const TRANSLATE_MAX_CHARS = 600;

/** True when a prompt is mostly Persian/Arabic script (more of those letters than Latin ones). */
export function isMostlyPersian(text: string): boolean {
  const persian = (text.match(PERSIAN_SCRIPT) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return persian >= 2 && persian > latin;
}

/** Models that need a Workers Paid plan or are explicitly excluded by project policy. */
const PAID_OR_EXCLUDED_MODEL = /(kimi-k2|glm-5|deepseek-v4|inkling)/i;
const MODEL_ID = /^@(cf|hf)\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)+$/;
const ACCOUNT_ID = /^[a-f0-9]{32}$/i;

const FLUX_MAX_STEPS = 8;
const FLUX_DEFAULT_STEPS = 4;
const FLUX_MAX_PROMPT_CHARS = 2048;
const DEFAULT_TIMEOUT_MS = 60000;
const DEFAULT_CAPACITY_COOLDOWN_MS = 60000;
const DEFAULT_MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const AURA_SPEAKERS = ['angus', 'asteria', 'arcas', 'orion', 'orpheus', 'athena', 'luna', 'zeus', 'perseus', 'helios', 'hera', 'stella'];

/** Cloudflare error codes documented at https://developers.cloudflare.com/workers-ai/platform/errors/ */
const CF_DAILY_LIMIT = 3036;
const CF_OUT_OF_CAPACITY = 3040;
const CF_TIMEOUT_CODES = [3007, 3008];
const CF_MODEL_UNAVAILABLE_CODES = [5007, 3042, 5028, 5035, 5016, 5018, 3041, 3023];

export interface CloudflareWorkersAIOptions {
  accountId?: string;
  apiToken?: string;
  enableText?: boolean;
  enableSpeechToText?: boolean;
  enableTextToSpeech?: boolean;
  /** Translate Persian image prompts to English with m2m100 before FLUX (registry default on; CLOUDFLARE_AI_TRANSLATE_PERSIAN_PROMPTS=false opts out). */
  translatePersianPrompts?: boolean;
  capacityCooldownMs?: number;
  maxAudioBytes?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class CloudflareError extends Error {
  statusCode: number;
  code: string;
  retryable: boolean;
  quotaExhausted: boolean;
  cloudflareCode?: number;
  cooldownUntil?: number;

  constructor(message: string, init: {
    statusCode: number; code: string; retryable: boolean; quotaExhausted?: boolean;
    cloudflareCode?: number; cooldownUntil?: number;
  }) {
    super(message);
    this.name = 'CloudflareError';
    this.statusCode = init.statusCode;
    this.code = init.code;
    this.retryable = init.retryable;
    this.quotaExhausted = Boolean(init.quotaExhausted);
    this.cloudflareCode = init.cloudflareCode;
    this.cooldownUntil = init.cooldownUntil;
  }
}

/** Next 00:00 UTC strictly after `now`. Cloudflare resets the free neuron allocation daily at 00:00 UTC. */
export function nextUtcMidnight(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 0, 0);
}

function sanitizeMessage(message: unknown): string {
  // Never echo credentials back: Cloudflare messages do not contain the token,
  // but strip anything token-shaped defensively and cap the length.
  return String(message ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}

function resolveModel(configured: string | undefined, fallback: string, kind: string): string {
  const candidate = (configured || '').trim();
  if (!candidate) return fallback;
  if (!MODEL_ID.test(candidate)) {
    logger.warn(`[CloudflareWorkersAI] Ignoring invalid ${kind} model id; using default`, { fallback });
    return fallback;
  }
  if (PAID_OR_EXCLUDED_MODEL.test(candidate)) {
    logger.warn(`[CloudflareWorkersAI] Ignoring ${kind} model that requires paid billing; using default`, { fallback });
    return fallback;
  }
  return candidate;
}

export class CloudflareWorkersAIProvider implements IProvider {
  readonly name = 'cloudflare-workers-ai';
  capabilities: string[] = [];

  private accountId = '';
  private apiToken = '';
  private timeout = DEFAULT_TIMEOUT_MS;
  private models: { image: string; text: string; stt: string; tts: string } = { ...CLOUDFLARE_DEFAULT_MODELS };
  private capacityCooldownMs = DEFAULT_CAPACITY_COOLDOWN_MS;
  private maxAudioBytes = DEFAULT_MAX_AUDIO_BYTES;
  private fetchImpl: typeof fetch;
  private now: () => number;
  private initialized = false;
  private cooldownUntil = 0;
  private cooldownReason: 'daily_quota' | 'capacity' | null = null;

  constructor(private readonly options: CloudflareWorkersAIOptions = {}) {
    this.fetchImpl = options.fetchImpl || ((...args: Parameters<typeof fetch>) => fetch(...args));
    this.now = options.now || Date.now;
  }

  /** True when both CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are present. */
  static isConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
    return Boolean((env.CLOUDFLARE_ACCOUNT_ID || '').trim() && (env.CLOUDFLARE_API_TOKEN || '').trim());
  }

  async initialize(config: ProviderConfig): Promise<void> {
    const accountId = (this.options.accountId ?? process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
    const apiToken = (config.apiKey ?? this.options.apiToken ?? process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
    if (!accountId || !apiToken) {
      throw new Error('Cloudflare Workers AI requires CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN');
    }
    if (!ACCOUNT_ID.test(accountId)) {
      throw new Error('CLOUDFLARE_ACCOUNT_ID must be a 32-character hexadecimal account id');
    }
    this.accountId = accountId.toLowerCase();
    this.apiToken = apiToken;
    this.timeout = config.timeout > 0 ? config.timeout : DEFAULT_TIMEOUT_MS;
    this.models = {
      image: resolveModel(config.models?.image, CLOUDFLARE_DEFAULT_MODELS.image, 'image'),
      text: resolveModel(config.models?.text, CLOUDFLARE_DEFAULT_MODELS.text, 'text'),
      stt: resolveModel(config.models?.stt, CLOUDFLARE_DEFAULT_MODELS.stt, 'speech-to-text'),
      tts: resolveModel(config.models?.tts, CLOUDFLARE_DEFAULT_MODELS.tts, 'text-to-speech'),
    };
    if (this.options.capacityCooldownMs !== undefined && this.options.capacityCooldownMs >= 0) {
      this.capacityCooldownMs = this.options.capacityCooldownMs;
    }
    if (this.options.maxAudioBytes && this.options.maxAudioBytes > 0) this.maxAudioBytes = this.options.maxAudioBytes;

    const capabilities = ['image_generation'];
    if (this.options.enableText) capabilities.push('text_generation');
    if (this.options.enableSpeechToText) capabilities.push('speech_to_text');
    if (this.options.enableTextToSpeech) capabilities.push('text_to_speech');
    this.capabilities = capabilities;
    this.initialized = true;
  }

  getModels(): Readonly<{ image: string; text: string; stt: string; tts: string }> {
    return { ...this.models };
  }

  /** Remaining cooldown in ms (0 when the provider can be called). */
  getCooldownRemainingMs(): number {
    return Math.max(0, this.cooldownUntil - this.now());
  }

  isCoolingDown(): boolean {
    return this.getCooldownRemainingMs() > 0;
  }

  // ---------------------------------------------------------------------------
  // Capabilities
  // ---------------------------------------------------------------------------

  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    const prompt = typeof params?.prompt === 'string' ? params.prompt.trim() : '';
    if (!prompt) throw this.invalid('A non-empty image prompt is required');
    const requestedSteps = Number(params.steps);
    const steps = Number.isFinite(requestedSteps) && requestedSteps > 0
      ? Math.min(FLUX_MAX_STEPS, Math.max(1, Math.floor(requestedSteps)))
      : FLUX_DEFAULT_STEPS;
    const translation = await this.translatePromptIfPersian(prompt);
    const finalPrompt = translation?.text || prompt;
    const truncated = finalPrompt.length > FLUX_MAX_PROMPT_CHARS;
    const model = this.models.image;

    const { json } = await this.run(model, { prompt: finalPrompt.slice(0, FLUX_MAX_PROMPT_CHARS), steps });
    const image = typeof json?.result?.image === 'string' ? json.result.image : '';
    if (!image) {
      throw new CloudflareError('Cloudflare Workers AI returned no image data', {
        statusCode: 502, code: 'CLOUDFLARE_AI_EMPTY_RESPONSE', retryable: true,
      });
    }
    const size = Buffer.from(image, 'base64').length;
    return {
      id: randomUUID(),
      url: `data:image/jpeg;base64,${image}`,
      format: 'image/jpeg',
      size,
      metadata: {
        provider: this.name,
        model,
        steps,
        encoding: 'base64-data-url',
        promptTruncated: truncated,
        ...(translation ? { promptTranslated: true, translatedPrompt: translation.text.slice(0, 600), translationModel: CLOUDFLARE_TRANSLATION_MODEL } : {}),
        // flux-1-schnell accepts only prompt + steps; size/seed/style are not forwarded.
        ignoredParams: ['size', 'seed', 'style', 'quality', 'negative_prompt', 'cfg_scale']
          .filter((key) => (params as unknown as Record<string, unknown>)[key] !== undefined),
        apiKeyRequired: true,
      },
    };
  }

  /**
   * FLUX models are English-first: a Persian prompt is translated to English
   * first (opt-in). A failed translation never fails the image, except when the
   * daily free quota is used up (then the image call would fail the same way and
   * the image pool should move on to its next provider).
   */
  private async translatePromptIfPersian(prompt: string): Promise<{ text: string } | null> {
    if (!this.options.translatePersianPrompts || !isMostlyPersian(prompt)) return null;
    try {
      const { json } = await this.run(CLOUDFLARE_TRANSLATION_MODEL, {
        text: prompt.slice(0, TRANSLATE_MAX_CHARS), source_lang: 'fa', target_lang: 'en',
      });
      const text = typeof json?.result?.translated_text === 'string' ? json.result.translated_text.replace(/\s+/g, ' ').trim() : '';
      if (!text || isMostlyPersian(text)) return null;
      return { text };
    } catch (error) {
      if (error instanceof CloudflareError && error.quotaExhausted) throw error;
      logger.warn('[CloudflareWorkersAI] Persian prompt translation failed; using the original prompt', {
        code: error instanceof CloudflareError ? error.code : 'ERROR',
      });
      return null;
    }
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    this.requireCapability('text_generation');
    const prompt = typeof params?.prompt === 'string' ? params.prompt.trim() : '';
    if (!prompt) throw this.invalid('A non-empty prompt is required');
    const model = params.model && MODEL_ID.test(params.model) && !PAID_OR_EXCLUDED_MODEL.test(params.model)
      ? params.model
      : this.models.text;
    const body: Record<string, unknown> = {
      messages: [
        ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
        { role: 'user', content: prompt },
      ],
      max_tokens: params.maxOutputTokens && params.maxOutputTokens > 0 ? Math.floor(params.maxOutputTokens) : 1024,
    };
    if (typeof params.temperature === 'number') body.temperature = params.temperature;

    const { json } = await this.run(model, body);
    const result = json?.result || {};
    const choiceContent = result?.choices?.[0]?.message?.content;
    const text = String(
      typeof result.response === 'string' && result.response
        ? result.response
        : typeof choiceContent === 'string' ? choiceContent : '',
    ).trim();
    if (!text) {
      throw new CloudflareError('Cloudflare Workers AI returned an empty text response', {
        statusCode: 502, code: 'CLOUDFLARE_AI_EMPTY_RESPONSE', retryable: true,
      });
    }
    const neurons = Number(result?.usage?.neurons);
    return {
      id: randomUUID(), url: '', format: 'text/plain', size: Buffer.byteLength(text, 'utf8'), text,
      metadata: {
        provider: this.name, model, apiKeyRequired: true,
        ...(Number.isFinite(neurons) ? { neurons } : {}),
      },
    };
  }

  async transcribeSpeech(params: SpeechToTextParams): Promise<GeneratedContent> {
    this.requireCapability('speech_to_text');
    const audio = Buffer.isBuffer(params?.audio)
      ? params.audio.toString('base64')
      : typeof params?.audio === 'string' ? params.audio.replace(/^data:[^;]+;base64,/, '').trim() : '';
    if (!audio) throw this.invalid('Audio (base64 string or Buffer) is required for speech-to-text');
    const approxBytes = Math.floor((audio.length * 3) / 4);
    if (approxBytes > this.maxAudioBytes) {
      throw this.invalid(`Audio exceeds the ${this.maxAudioBytes} byte limit for speech-to-text`);
    }
    const model = this.models.stt;
    const body: Record<string, unknown> = { audio };
    if (params.language) body.language = params.language;
    if (params.task === 'translate') body.task = 'translate';

    const { json } = await this.run(model, body);
    const result = json?.result || {};
    const text = String(result.text ?? '').trim();
    return {
      id: randomUUID(), url: '', format: 'text/plain', size: Buffer.byteLength(text, 'utf8'), text,
      duration: Number(result?.transcription_info?.duration) || undefined,
      metadata: {
        provider: this.name, model,
        language: result?.transcription_info?.language,
        wordCount: result.word_count,
        vtt: typeof result.vtt === 'string' ? result.vtt : undefined,
      },
    };
  }

  async synthesizeSpeech(params: TTSParams): Promise<GeneratedContent> {
    this.requireCapability('text_to_speech');
    const validation = await this.validateInput('text_to_speech', params);
    if (!validation.valid) throw this.invalid(validation.errors?.join('; ') || 'Invalid text-to-speech input');
    const model = this.models.tts;
    const body: Record<string, unknown> = { text: params.text.trim(), encoding: 'mp3' };
    if (params.voice && AURA_SPEAKERS.includes(params.voice.toLowerCase())) body.speaker = params.voice.toLowerCase();

    const { json, binary, contentType } = await this.run(model, body);
    let audio: Buffer | undefined = binary;
    if (!audio && typeof json?.result?.audio === 'string') audio = Buffer.from(json.result.audio, 'base64');
    if (!audio || !audio.length) {
      throw new CloudflareError('Cloudflare Workers AI returned no audio data', {
        statusCode: 502, code: 'CLOUDFLARE_AI_EMPTY_RESPONSE', retryable: true,
      });
    }
    const format = contentType && contentType.startsWith('audio/') ? contentType.split(';')[0] : 'audio/mpeg';
    return {
      id: randomUUID(),
      url: `data:${format};base64,${audio.toString('base64')}`,
      format,
      size: audio.length,
      metadata: { provider: this.name, model, language: this.ttsLanguage(), encoding: 'base64-data-url' },
    };
  }

  // ---------------------------------------------------------------------------
  // Health / validation
  // ---------------------------------------------------------------------------

  /** No network call: health checks run on every routing decision and must not spend neurons. */
  async healthCheck(): Promise<boolean> {
    return this.initialized && !this.isCoolingDown();
  }

  /** Verifies the token can reach the account's Workers AI catalog. Costs no neurons. */
  async validateCredentials(): Promise<boolean> {
    if (!this.initialized) return false;
    try {
      const response = await this.request(`${CLOUDFLARE_API_BASE}/${this.accountId}/ai/models/search?per_page=1`, { method: 'GET' });
      const json: any = await response.json().catch(() => ({}));
      return response.ok && json?.success !== false;
    } catch {
      return false;
    }
  }

  async getRateLimit(): Promise<RateLimitStatus> {
    // Cloudflare does not expose remaining neurons over this API; report the
    // cooldown reset when the daily allocation is known to be exhausted.
    return this.isCoolingDown()
      ? { remaining: 0, resetTime: this.cooldownUntil, limit: 10000 }
      : { remaining: 0, resetTime: 0, limit: 0 };
  }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (!this.capabilities.includes(type)) {
      return { valid: false, errors: [`Cloudflare Workers AI is not enabled for ${type}`] };
    }
    if (type === 'speech_to_text') {
      const ok = Buffer.isBuffer(input?.audio) || (typeof input?.audio === 'string' && input.audio.trim().length > 0);
      return ok ? { valid: true } : { valid: false, errors: ['Audio is required for speech-to-text'] };
    }
    if (type === 'text_to_speech') {
      if (!input || typeof input.text !== 'string' || !input.text.trim()) {
        return { valid: false, errors: ['Text is required for text-to-speech'] };
      }
      const supported = this.ttsLanguage();
      const requested = typeof input.language === 'string' ? input.language.trim().toLowerCase() : '';
      if (requested && !requested.startsWith(supported)) {
        return {
          valid: false,
          errors: [`Cloudflare text-to-speech model ${this.models.tts} supports "${supported}" only; "${requested}" (for example Persian/fa) is not supported`],
        };
      }
      return { valid: true };
    }
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) {
      return { valid: false, errors: ['A non-empty prompt is required'] };
    }
    return { valid: true };
  }

  private unsupported(capability: string): never {
    throw new Error(`Cloudflare Workers AI provider does not implement ${capability}`);
  }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }

  // ---------------------------------------------------------------------------
  // Transport
  // ---------------------------------------------------------------------------

  private ttsLanguage(): string {
    return /aura-2-es/i.test(this.models.tts) ? 'es' : 'en';
  }

  private requireCapability(capability: string): void {
    if (!this.capabilities.includes(capability)) {
      throw new CloudflareError(`Cloudflare Workers AI is not enabled for ${capability}`, {
        statusCode: 400, code: 'CAPABILITY_NOT_SUPPORTED', retryable: false,
      });
    }
  }

  private invalid(message: string): CloudflareError {
    return new CloudflareError(message, { statusCode: 400, code: 'INVALID_INPUT', retryable: false });
  }

  private quotaError(): CloudflareError {
    const daily = this.cooldownReason === 'daily_quota';
    return new CloudflareError(
      daily
        ? `Cloudflare Workers AI daily free neuron allocation is exhausted until ${new Date(this.cooldownUntil).toISOString()}`
        : 'Cloudflare Workers AI is temporarily out of capacity; cooling down',
      {
        statusCode: 429,
        code: daily ? 'QUOTA_EXCEEDED' : 'MODEL_RATE_LIMITED',
        retryable: false,
        quotaExhausted: daily,
        cooldownUntil: this.cooldownUntil,
      },
    );
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    try {
      return await this.fetchImpl(url, {
        ...init,
        headers: { Authorization: `Bearer ${this.apiToken}`, ...(init.headers as Record<string, string> || {}) },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async run(model: string, body: Record<string, unknown>): Promise<{ json?: any; binary?: Buffer; contentType: string }> {
    if (!this.initialized) {
      throw new CloudflareError('Cloudflare Workers AI provider is not configured', {
        statusCode: 503, code: 'PROVIDER_NOT_CONFIGURED', retryable: false,
      });
    }
    if (this.isCoolingDown()) throw this.quotaError();

    let response: Response;
    try {
      response = await this.request(`${CLOUDFLARE_API_BASE}/${this.accountId}/ai/run/${model}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (error: any) {
      const aborted = error?.name === 'AbortError' || error?.name === 'TimeoutError';
      throw new CloudflareError(
        aborted ? `Cloudflare Workers AI request timed out after ${this.timeout}ms` : `Cloudflare Workers AI network error: ${sanitizeMessage(error?.message)}`,
        { statusCode: aborted ? 408 : 503, code: aborted ? 'ETIMEDOUT' : 'ERR_NETWORK', retryable: true },
      );
    }

    const contentType = response.headers.get('content-type') || '';
    if (response.ok && !contentType.includes('application/json')) {
      return { binary: Buffer.from(await response.arrayBuffer()), contentType };
    }
    const json: any = await response.json().catch(() => undefined);
    if (response.ok && json && json.success !== false) return { json, contentType };
    throw this.classify(response.status, json);
  }

  private classify(status: number, json: any): CloudflareError {
    const first = Array.isArray(json?.errors) ? json.errors[0] : undefined;
    const cfCode = Number(first?.code) || undefined;
    const message = sanitizeMessage(first?.message || `HTTP ${status}`);

    if (cfCode === CF_DAILY_LIMIT || /daily free allocation|neurons/i.test(message)) {
      this.cooldownUntil = nextUtcMidnight(this.now());
      this.cooldownReason = 'daily_quota';
      logger.warn('[CloudflareWorkersAI] Daily free neuron allocation exhausted; cooling down until 00:00 UTC', {
        cooldownUntil: new Date(this.cooldownUntil).toISOString(),
      });
      return new CloudflareError(`Cloudflare Workers AI daily free allocation exhausted: ${message}`, {
        statusCode: 429, code: 'QUOTA_EXCEEDED', retryable: false, quotaExhausted: true,
        cloudflareCode: cfCode, cooldownUntil: this.cooldownUntil,
      });
    }
    if (cfCode === CF_OUT_OF_CAPACITY || status === 429) {
      if (this.capacityCooldownMs > 0) {
        this.cooldownUntil = this.now() + this.capacityCooldownMs;
        this.cooldownReason = 'capacity';
      }
      logger.warn('[CloudflareWorkersAI] Rate limited or out of capacity; falling back', { cloudflareCode: cfCode });
      return new CloudflareError(`Cloudflare Workers AI rate limited or out of capacity: ${message}`, {
        statusCode: 429, code: 'MODEL_RATE_LIMITED', retryable: false,
        cloudflareCode: cfCode, cooldownUntil: this.cooldownUntil || undefined,
      });
    }
    if ((cfCode && CF_TIMEOUT_CODES.includes(cfCode)) || status === 408) {
      return new CloudflareError(`Cloudflare Workers AI timeout: ${message}`, {
        statusCode: 408, code: 'ETIMEDOUT', retryable: true, cloudflareCode: cfCode,
      });
    }
    if (status === 401 || status === 403 || (cfCode && CF_MODEL_UNAVAILABLE_CODES.includes(cfCode)) || status === 410) {
      const auth = status === 401 || (status === 403 && !cfCode);
      return new CloudflareError(`Cloudflare Workers AI ${auth ? 'authentication failed' : 'model unavailable'}: ${message}`, {
        statusCode: status || 400,
        code: auth ? 'CLOUDFLARE_AI_AUTH_FAILED' : 'CLOUDFLARE_AI_MODEL_UNAVAILABLE',
        retryable: false, cloudflareCode: cfCode,
      });
    }
    if (status >= 500) {
      return new CloudflareError(`Cloudflare Workers AI upstream error: ${message}`, {
        statusCode: status, code: 'CLOUDFLARE_AI_UPSTREAM_ERROR', retryable: true, cloudflareCode: cfCode,
      });
    }
    return new CloudflareError(`Cloudflare Workers AI request failed: ${message}`, {
      statusCode: status || 502, code: 'CLOUDFLARE_AI_REQUEST_FAILED', retryable: false, cloudflareCode: cfCode,
    });
  }
}

export default CloudflareWorkersAIProvider;
