import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';

const TEXT_API = 'https://text.pollinations.ai';
const IMAGE_API = 'https://image.pollinations.ai/prompt';
const POST_THRESHOLD_CHARS = 1500;

/** Documented anonymous (Classic API) limits, per IP. */
export const POLLINATIONS_MAX_PROMPT_CHARS = 16000;
export const POLLINATIONS_MAX_OUTPUT_TOKENS = 1500;
const DEFAULT_MIN_INTERVAL_MS = 45000;
const MAX_IMAGE_SIDE_AREA = 768 * 768;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

function minIntervalMs(): number {
  const configured = Number(process.env.POLLINATIONS_MIN_INTERVAL_MS);
  return Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_MIN_INTERVAL_MS;
}

/**
 * Process-wide request gate. The anonymous tier allows one request per 45 s
 * per IP, and every SINA user shares the server's IP, so all calls from this
 * process go through one gate per endpoint. A slot is reserved when it is
 * taken; a 402/429 answer pushes the next slot out to the server's Retry-After.
 */
export class PollinationsGate {
  private nextAllowedAt = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Takes the slot, or returns how long until the next one opens. */
  tryAcquire(): { ok: true } | { ok: false; retryAfterMs: number } {
    const now = this.now();
    if (now < this.nextAllowedAt) return { ok: false, retryAfterMs: this.nextAllowedAt - now };
    this.nextAllowedAt = now + minIntervalMs();
    return { ok: true };
  }

  /** Honors a server Retry-After: no request before now + retryAfterMs. */
  penalize(retryAfterMs: number): void {
    this.nextAllowedAt = Math.max(this.nextAllowedAt, this.now() + Math.max(0, retryAfterMs));
  }

  reset(): void { this.nextAllowedAt = 0; }
}

export const pollinationsImageGate = new PollinationsGate();
export const pollinationsTextGate = new PollinationsGate();

/** Test hook: clears both process-wide gates. */
export function resetPollinationsGates(): void {
  pollinationsImageGate.reset();
  pollinationsTextGate.reset();
}

/** Retry-After as seconds or an HTTP date, then a "wait N seconds" body hint, else 45 s. */
export function parseRetryAfterMs(header: unknown, body = '', now = Date.now()): number {
  const raw = Array.isArray(header) ? header[0] : header;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const text = String(raw).trim();
    if (/^\d+(\.\d+)?$/.test(text)) return Math.min(MAX_RETRY_AFTER_MS, Math.ceil(Number(text) * 1000));
    const date = Date.parse(text);
    if (Number.isFinite(date)) return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, date - now));
  }
  const wait = body.match(/wait\s+(\d+)\s*seconds?/i) || body.match(/every\s+(\d+)\s*seconds?/i);
  if (wait) return Math.min(MAX_RETRY_AFTER_MS, Number(wait[1]) * 1000);
  return DEFAULT_MIN_INTERVAL_MS;
}

/** Fallback-worthy, non-retryable (for this provider) rate-limit error. */
function rateLimitError(message: string, retryAfterMs: number): Error {
  return Object.assign(new Error(message), {
    statusCode: 429,
    code: 'MODEL_RATE_LIMITED',
    retryable: false,
    retryAfterMs,
  });
}

/** Parses "WxH" and scales it down to the anonymous tier's 768x768 area cap. */
export function parseImageSize(size?: string): { width: number; height: number } | null {
  if (!size) return null;
  const dimensions = /^(\d{2,5})x(\d{2,5})$/.exec(size.trim());
  if (!dimensions) return null;
  let width = Number(dimensions[1]);
  let height = Number(dimensions[2]);
  if (!width || !height) return null;
  if (width * height > MAX_IMAGE_SIDE_AREA) {
    const scale = Math.sqrt(MAX_IMAGE_SIDE_AREA / (width * height));
    width = Math.max(16, Math.floor(width * scale));
    height = Math.max(16, Math.floor(height * scale));
  }
  return { width, height };
}

export class PollinationsProvider implements IProvider {
  readonly name = 'pollinations';
  readonly capabilities = ['text_generation', 'image_generation'];
  private timeout = 90000;
  private imageTimeout = 30000;
  private textClient!: AxiosInstance;
  private initialized = false;

  async initialize(config: ProviderConfig): Promise<void> {
    this.timeout = config.timeout || 90000;
    const imageTimeout = Number(process.env.POLLINATIONS_IMAGE_TIMEOUT_MS);
    this.imageTimeout = Number.isFinite(imageTimeout) && imageTimeout > 0 ? imageTimeout : Math.min(this.timeout, 30000);
    this.textClient = axios.create({
      baseURL: config.apiUrl || TEXT_API,
      timeout: this.timeout,
      headers: { Accept: 'text/plain' },
      maxRedirects: 5,
    });
    this.initialized = true;
  }

  /**
   * False when the request exceeds what the anonymous tier serves well: a
   * prompt over 16,000 chars (rejected with 413) or a reply budget over 1,500
   * tokens (truncated). ProviderPool tries such providers last, so the website
   * builder prefers keyed providers and keyless-only setups still work.
   */
  supportsTextRequest(params: TextGenParams): boolean {
    const chars = (params.prompt?.length || 0) + (params.systemInstruction?.length || 0);
    if (chars > POLLINATIONS_MAX_PROMPT_CHARS) return false;
    if (typeof params.maxOutputTokens === 'number' && params.maxOutputTokens > POLLINATIONS_MAX_OUTPUT_TOKENS) return false;
    return true;
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    const prompt = params.prompt?.trim();
    if (!prompt) throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400 });
    const chars = prompt.length + (params.systemInstruction?.length || 0);
    if (chars > POLLINATIONS_MAX_PROMPT_CHARS) {
      // Route away instead of spending the shared per-IP quota on a 413.
      throw Object.assign(new Error(`Pollinations free tier accepts at most ${POLLINATIONS_MAX_PROMPT_CHARS} prompt characters (got ${chars})`), {
        statusCode: 413, code: 'PROVIDER_INPUT_TOO_LARGE', retryable: false,
      });
    }
    const slot = pollinationsTextGate.tryAcquire();
    if (!slot.ok) {
      throw rateLimitError(`Pollinations free tier allows one text reply per ${Math.round(minIntervalMs() / 1000)} s; next slot in ${Math.ceil(slot.retryAfterMs / 1000)} s`, slot.retryAfterMs);
    }
    // Short prompts use the simple GET endpoint; long prompts (e.g. website
    // generation and repair context) would exceed URL limits, so they use the
    // keyless POST endpoint with chat messages instead.
    try {
      return await this.requestText(prompt, params);
    } catch (error) {
      throw this.normalizeError(error);
    }
  }

  /**
   * The anonymous tier answers 402/429 with "Free limit reached: 1 reply every
   * 45 seconds per IP" (or 100 replies a day) plus Retry-After. Surface that as
   * a fallback-worthy rate limit with a retry hint and hold the gate closed.
   */
  private normalizeError(error: any): unknown {
    const status = Number(error?.response?.status || 0);
    const body = typeof error?.response?.data === 'string' ? error.response.data : '';
    if (status === 429 || status === 402) {
      const headers = error?.response?.headers || {};
      const retryAfterMs = parseRetryAfterMs(headers['retry-after'] ?? headers['Retry-After'], body);
      pollinationsTextGate.penalize(retryAfterMs);
      return rateLimitError('Pollinations free tier rate limit: ' + (body.split('\n')[0] || 'too many requests').slice(0, 200), retryAfterMs);
    }
    if (status === 413 || status === 422) {
      return Object.assign(new Error('Pollinations rejected the request size: ' + (body.split('\n')[0] || String(status)).slice(0, 200)), {
        statusCode: 413, code: 'PROVIDER_INPUT_TOO_LARGE', retryable: false,
      });
    }
    return error;
  }

  private async requestText(prompt: string, params: TextGenParams): Promise<GeneratedContent> {
    const usePost = prompt.length + (params.systemInstruction?.length || 0) > POST_THRESHOLD_CHARS;
    const response = usePost
      ? await this.textClient.post('/', {
        messages: [
          ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
          { role: 'user', content: prompt },
        ],
        ...(params.model ? { model: params.model } : {}),
        ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
      }, { responseType: 'text', headers: { 'Content-Type': 'application/json' } })
      : await this.textClient.get(`/${encodeURIComponent(prompt)}`, {
        params: {
          ...(params.model ? { model: params.model } : {}),
          ...(params.systemInstruction ? { system: params.systemInstruction } : {}),
        },
        responseType: 'text',
      });
    const text = String(response.data ?? '').trim();
    if (!text) throw new Error('Pollinations returned an empty text response');
    return {
      id: randomUUID(), url: '', format: 'text/plain',
      size: Buffer.byteLength(text, 'utf8'), text,
      metadata: { provider: this.name, model: params.model || 'default', apiKeyRequired: false },
    };
  }

  /**
   * Generates the image server-side and returns it as a data URL. The old
   * behaviour (return a URL without calling the network) always "succeeded",
   * so the image pool never fell back and browsers later received
   * Pollinations' "Free limit reached" placeholder JPEG (served with 402).
   */
  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    const prompt = params.prompt?.trim();
    if (!prompt) throw Object.assign(new Error('A non-empty image prompt is required'), { statusCode: 400 });
    const query = new URLSearchParams();
    const size = parseImageSize(params.size);
    if (size) {
      query.set('width', String(size.width));
      query.set('height', String(size.height));
    }
    if (params.seed !== undefined) query.set('seed', String(params.seed));
    if (params.model) query.set('model', params.model);
    query.set('nologo', 'true');
    const url = `${IMAGE_API}/${encodeURIComponent(prompt)}?${query.toString()}`;

    const slot = pollinationsImageGate.tryAcquire();
    if (!slot.ok) {
      throw rateLimitError(`Pollinations free tier allows one image per ${Math.round(minIntervalMs() / 1000)} s; next slot in ${Math.ceil(slot.retryAfterMs / 1000)} s`, slot.retryAfterMs);
    }

    let response: Response;
    try {
      response = await fetch(url, { method: 'GET', headers: { Accept: 'image/*' }, signal: AbortSignal.timeout(this.imageTimeout) });
    } catch (error: any) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw Object.assign(new Error(`Pollinations image request failed: ${error?.message || 'network error'}`), {
        statusCode: timedOut ? 408 : 503, code: timedOut ? 'ETIMEDOUT' : 'ERR_NETWORK', cause: error,
      });
    }

    if (response.status === 402 || response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      pollinationsImageGate.penalize(retryAfterMs);
      await response.body?.cancel().catch(() => undefined);
      throw rateLimitError(`Pollinations free tier image limit reached (HTTP ${response.status}); retry after ${Math.ceil(retryAfterMs / 1000)} s`, retryAfterMs);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw Object.assign(new Error(`Pollinations image request failed with HTTP ${response.status}`), {
        statusCode: response.status, code: 'POLLINATIONS_IMAGE_FAILED',
      });
    }
    const format = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!format.startsWith('image/')) {
      await response.body?.cancel().catch(() => undefined);
      throw Object.assign(new Error(`Pollinations returned ${format || 'no content type'} instead of an image`), {
        statusCode: 502, code: 'POLLINATIONS_IMAGE_FAILED',
      });
    }
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > MAX_IMAGE_BYTES) {
      await response.body?.cancel().catch(() => undefined);
      throw Object.assign(new Error('Pollinations image is larger than the allowed size'), { statusCode: 502, code: 'POLLINATIONS_IMAGE_FAILED' });
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) {
      throw Object.assign(new Error('Pollinations returned an empty or oversized image'), { statusCode: 502, code: 'POLLINATIONS_IMAGE_FAILED' });
    }
    return {
      id: randomUUID(),
      url: `data:${format};base64,${bytes.toString('base64')}`,
      format,
      size: bytes.length,
      metadata: {
        provider: this.name,
        model: params.model || 'default',
        apiKeyRequired: false,
        sourceUrl: url,
        ...(size ? { width: size.width, height: size.height } : {}),
      },
    };
  }

  async healthCheck(): Promise<boolean> {
    if (!this.initialized) return false;
    try { const response = await this.textClient.get('/models'); return response.status === 200; }
    catch { return false; }
  }
  async validateCredentials(): Promise<boolean> { return this.initialized; }
  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (!['text_generation', 'image_generation'].includes(type)) {
      return { valid: false, errors: [`Pollinations does not support ${type}`] };
    }
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) {
      return { valid: false, errors: ['A non-empty prompt is required'] };
    }
    return { valid: true };
  }

  private unsupported(capability: string): never {
    throw new Error(`Pollinations provider does not implement ${capability}`);
  }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_params: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}
