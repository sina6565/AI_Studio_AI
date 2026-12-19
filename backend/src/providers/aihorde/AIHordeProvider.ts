import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';

/**
 * AI Horde (https://aihorde.net): a free, crowdsourced cluster of volunteer
 * GPU workers for images (Stable Diffusion family) and text (KoboldAI).
 *
 * Low-priority fallback only: queues can take minutes, and anonymous requests
 * (the shared key 0000000000) get the lowest priority. A free registered key
 * (AI_HORDE_API_KEY) earns kudos priority and keeps text-to-image prompts out
 * of the LAION dataset share, which the Horde's terms apply to anonymous use.
 *
 * Off unless AI_HORDE_ENABLED=true; text additionally needs AI_HORDE_TEXT_ENABLED=true. Every request carries the Client-Agent
 * header the Horde asks integrators to send. Concurrency is capped per process
 * (AI_HORDE_MAX_CONCURRENT); an over-cap call, an HTTP 429, a queue that is not
 * possible or a timeout throws a Pool-retryable error so the image/text pools
 * move on.
 */
export const AI_HORDE_BASE_URL = 'https://aihorde.net/api';
export const AI_HORDE_ANON_KEY = '0000000000';
export const AI_HORDE_CLIENT_AGENT = 'sina-ai-studio:1.0:https://github.com/sina6565/AI_Studio_AI';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_TOKENS = 512;

type FetchLike = typeof fetch;

export interface AIHordeOptions {
  apiKey?: string;
  baseUrl?: string;
  imageTimeoutMs?: number;
  textTimeoutMs?: number;
  pollIntervalMs?: number;
  maxConcurrent?: number;
  imageModels?: string[];
  textModels?: string[];
  imageSteps?: number;
  enableText?: boolean;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

const retryable = (message: string, code: string, statusCode: number, extra: Record<string, unknown> = {}): Error =>
  Object.assign(new Error(message), { code, statusCode, ...extra });

function parseSize(size: string | undefined): { width: number; height: number } {
  const m = /^(\d{2,4})x(\d{2,4})$/.exec(String(size || '').trim());
  const clamp = (n: number) => Math.max(256, Math.min(1024, Math.round(n / 64) * 64));
  return m ? { width: clamp(Number(m[1])), height: clamp(Number(m[2])) } : { width: 512, height: 512 };
}

const list = (value: string | undefined): string[] => String(value || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);

export function aiHordeOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): AIHordeOptions {
  const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return {
    apiKey: env.AI_HORDE_API_KEY || AI_HORDE_ANON_KEY,
    baseUrl: env.AI_HORDE_BASE_URL || AI_HORDE_BASE_URL,
    imageTimeoutMs: num(env.AI_HORDE_IMAGE_TIMEOUT_MS, 240000),
    textTimeoutMs: num(env.AI_HORDE_TEXT_TIMEOUT_MS, 180000),
    pollIntervalMs: num(env.AI_HORDE_POLL_MS, 5000),
    maxConcurrent: num(env.AI_HORDE_MAX_CONCURRENT, 2),
    imageModels: list(env.AI_HORDE_IMAGE_MODELS),
    textModels: list(env.AI_HORDE_TEXT_MODELS),
    imageSteps: Math.min(40, num(env.AI_HORDE_IMAGE_STEPS, 20)),
    // Text is opt-in: volunteer workers serve arbitrary community models (some uncensored);
    // pin AI_HORDE_TEXT_MODELS to models you have reviewed before turning it on.
    enableText: env.AI_HORDE_TEXT_ENABLED === 'true',
  };
}

export class AIHordeProvider implements IProvider {
  readonly name = 'ai-horde';
  readonly capabilities: string[];
  private readonly opts: Required<Omit<AIHordeOptions, 'fetchImpl' | 'sleep'>>;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private inFlight = 0;

  constructor(options: AIHordeOptions = {}) {
    this.opts = {
      apiKey: options.apiKey || AI_HORDE_ANON_KEY,
      baseUrl: (options.baseUrl || AI_HORDE_BASE_URL).replace(/\/$/, ''),
      imageTimeoutMs: options.imageTimeoutMs ?? 240000,
      textTimeoutMs: options.textTimeoutMs ?? 180000,
      pollIntervalMs: options.pollIntervalMs ?? 5000,
      maxConcurrent: options.maxConcurrent ?? 2,
      imageModels: options.imageModels || [],
      textModels: options.textModels || [],
      imageSteps: options.imageSteps ?? 20,
      enableText: options.enableText !== false,
    };
    this.fetchImpl = options.fetchImpl || fetch;
    this.sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.capabilities = this.opts.enableText ? ['image_generation', 'text_generation'] : ['image_generation'];
  }

  get anonymous(): boolean { return this.opts.apiKey === AI_HORDE_ANON_KEY; }

  async initialize(_config: ProviderConfig): Promise<void> { /* options come from the constructor */ }

  private headers(): Record<string, string> {
    return { apikey: this.opts.apiKey, 'Client-Agent': AI_HORDE_CLIENT_AGENT, 'Content-Type': 'application/json', Accept: 'application/json' };
  }

  private async request(method: string, path: string, body?: unknown): Promise<any> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.opts.baseUrl}${path}`, {
        method, headers: this.headers(), ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000),
      });
    } catch (error: any) {
      throw retryable(`AI Horde request failed: ${String(error?.message || 'network error').slice(0, 120)}`, 'ERR_NETWORK', 503);
    }
    const text = await response.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'));
      throw retryable('AI Horde rate limit reached', 'MODEL_RATE_LIMITED', 429, Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterMs: retryAfter * 1000 } : {});
    }
    if (!response.ok) {
      const message = String(data?.message || `HTTP ${response.status}`).slice(0, 200);
      // 400 = bad request (e.g. prompt rejected by the Horde filter); 401/403 = key problem; 5xx = upstream.
      throw retryable(`AI Horde ${method} ${path.split('/').slice(0, 4).join('/')} failed: ${message}`, response.status >= 500 ? 'AI_HORDE_UPSTREAM' : 'AI_HORDE_REJECTED', response.status);
    }
    return data;
  }

  private acquire(): void {
    if (this.inFlight >= this.opts.maxConcurrent) {
      throw retryable(`AI Horde is busy (${this.inFlight} requests in flight)`, 'MODEL_RATE_LIMITED', 429);
    }
    this.inFlight += 1;
  }

  /** Submit, poll until done or timeout (cancelling on timeout), return the final status. */
  private async run(kind: 'image' | 'text', payload: unknown, timeoutMs: number): Promise<any> {
    const base = kind === 'image' ? '/v2/generate' : '/v2/generate/text';
    const submit = await this.request('POST', `${base}/async`, payload);
    const id = String(submit?.id || '');
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw retryable('AI Horde returned no request id', 'AI_HORDE_UPSTREAM', 502);
    const started = Date.now();
    const checkPath = kind === 'image' ? `${base}/check/${id}` : `${base}/status/${id}`;
    for (;;) {
      if (Date.now() - started > timeoutMs) {
        await this.request('DELETE', `${base}/status/${id}`).catch(() => undefined);
        throw retryable(`AI Horde ${kind} request timed out after ${Math.round(timeoutMs / 1000)} s`, 'ETIMEDOUT', 408);
      }
      const check = await this.request('GET', checkPath);
      if (check?.faulted) throw retryable(`AI Horde ${kind} request faulted`, 'AI_HORDE_UPSTREAM', 502);
      if (check?.is_possible === false) {
        await this.request('DELETE', `${base}/status/${id}`).catch(() => undefined);
        throw retryable(`AI Horde has no worker for this ${kind} request right now`, 'MODEL_RATE_LIMITED', 503);
      }
      if (check?.done) return kind === 'image' ? this.request('GET', `${base}/status/${id}`) : check;
      const hint = Number(check?.wait_time);
      await this.sleep(Math.max(this.opts.pollIntervalMs, Math.min(15000, Number.isFinite(hint) ? hint * 250 : 0)));
    }
  }

  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    const prompt = String(params.prompt || '').trim();
    if (!prompt) throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400, code: 'INVALID_INPUT' });
    const { width, height } = parseSize(params.size);
    this.acquire();
    try {
      const status = await this.run('image', {
        prompt: (params.negative_prompt ? `${prompt} ### ${params.negative_prompt}` : prompt).slice(0, 1000),
        params: { width, height, steps: Math.min(this.opts.imageSteps, params.steps || this.opts.imageSteps), n: 1, sampler_name: 'k_euler_a', cfg_scale: params.cfg_scale || 6, ...(params.seed !== undefined ? { seed: String(params.seed) } : {}) },
        nsfw: false, censor_nsfw: true, r2: true, shared: false, trusted_workers: false, slow_workers: true,
        ...(this.opts.imageModels.length ? { models: this.opts.imageModels } : {}),
      }, this.opts.imageTimeoutMs);
      const gen = status?.generations?.[0];
      if (!gen?.img) throw retryable('AI Horde finished without an image', 'AI_HORDE_UPSTREAM', 502);
      if (gen.censored) throw retryable('AI Horde worker censored the image', 'AI_HORDE_REJECTED', 422);
      const { bytes, format } = await this.imageBytes(String(gen.img));
      return {
        id: randomUUID(), url: `data:${format};base64,${bytes.toString('base64')}`, format, size: bytes.length,
        metadata: { provider: this.name, model: gen.model || 'any', width, height, seed: gen.seed, worker: gen.worker_name, anonymous: this.anonymous },
      };
    } finally {
      this.inFlight -= 1;
    }
  }

  private async imageBytes(img: string): Promise<{ bytes: Buffer; format: string }> {
    if (!/^https:\/\//i.test(img)) {
      const bytes = Buffer.from(img, 'base64');
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw retryable('AI Horde image is empty or too large', 'AI_HORDE_UPSTREAM', 502);
      return { bytes, format: 'image/webp' };
    }
    let response: Response;
    try { response = await this.fetchImpl(img, { signal: AbortSignal.timeout(60000) }); }
    catch { throw retryable('AI Horde image download failed', 'ERR_NETWORK', 503); }
    const format = (response.headers.get('content-type') || 'image/webp').split(';')[0].trim().toLowerCase();
    if (!response.ok || !format.startsWith('image/')) throw retryable(`AI Horde image download failed (HTTP ${response.status})`, 'AI_HORDE_UPSTREAM', 502);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw retryable('AI Horde image is empty or too large', 'AI_HORDE_UPSTREAM', 502);
    return { bytes, format };
  }

  /** Short replies only: long or coding requests go to better routes first. */
  supportsTextRequest(params: TextGenParams): boolean {
    if (params.taskType === 'website_build' || params.taskType === 'game_build') return false;
    if ((params.maxOutputTokens || 0) > MAX_TEXT_TOKENS) return false;
    return (params.prompt || '').length + (params.systemInstruction || '').length <= 12000;
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    if (!this.opts.enableText) throw retryable('AI Horde text is disabled', 'PROVIDER_DISABLED', 503);
    const prompt = String(params.prompt || '').trim();
    if (!prompt) throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400, code: 'INVALID_INPUT' });
    const maxLength = Math.max(16, Math.min(MAX_TEXT_TOKENS, params.maxOutputTokens || 300));
    const full = `${params.systemInstruction ? `${params.systemInstruction.trim()}\n\n` : ''}### User:\n${prompt}\n\n### Assistant:\n`;
    this.acquire();
    try {
      const status = await this.run('text', {
        prompt: full.slice(-12000),
        params: { n: 1, max_length: maxLength, max_context_length: 4096, ...(params.temperature !== undefined ? { temperature: params.temperature } : {}) },
        trusted_workers: false, slow_workers: true,
        ...(this.opts.textModels.length ? { models: this.opts.textModels } : {}),
      }, this.opts.textTimeoutMs);
      const gen = status?.generations?.[0];
      const text = String(gen?.text || '').split(/\n?### User:/)[0].trim();
      if (!text) throw retryable('AI Horde returned an empty completion', 'AI_HORDE_UPSTREAM', 502);
      return {
        id: randomUUID(), url: '', format: 'text/plain', size: Buffer.byteLength(text, 'utf8'), text,
        metadata: { provider: this.name, model: gen?.model || 'any', worker: gen?.worker_name, anonymous: this.anonymous },
      };
    } finally {
      this.inFlight -= 1;
    }
  }

  async healthCheck(): Promise<boolean> {
    try { const r = await this.request('GET', '/v2/status/heartbeat'); return r?.message === 'OK'; }
    catch { return false; }
  }
  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }
  async getRateLimit(): Promise<RateLimitStatus> {
    return { remaining: Math.max(0, this.opts.maxConcurrent - this.inFlight), resetTime: 0, limit: this.opts.maxConcurrent };
  }
  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'image_generation' && !(type === 'text_generation' && this.opts.enableText)) return { valid: false, errors: [`AI Horde does not support ${type}`] };
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) return { valid: false, errors: ['A non-empty prompt is required'] };
    return { valid: true };
  }
  private unsupported(capability: string): never { throw new Error(`AI Horde provider does not implement ${capability}`); }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_params: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}

export default AIHordeProvider;
