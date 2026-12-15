import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import logger from '../../utils/logger';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, GeneratedContent, RateLimitStatus, ValidationResult, ToolChatParams, ToolChatResult,
} from '../interfaces/IProvider';
import { assertToolSpecs, isToolsUnsupportedReply, openAiMessages, openAiTools, parseOpenAiToolReply, toolsUnsupported } from '../toolCalling';

/**
 * Shared adapter for hosted OpenAI-compatible `/chat/completions` text routes
 * (OpenRouter, Hugging Face Inference Providers router).
 *
 * Free-only policy: every subclass declares which model ids it may call
 * (`isFreeModel`). A paid id is refused at initialize time, and a paid id passed
 * per request is replaced by the configured free default, so a request can never
 * spend money. Quota / credit / rate-limit replies (402, 429) are normalized to
 * `statusCode: 429, code: 'QUOTA_EXCEEDED'` so the text Pool Provider advances to
 * the next provider, the same way PR #116 handles Pollinations' 402.
 */
export abstract class OpenAICompatibleTextProvider implements IProvider {
  abstract readonly name: string;
  readonly capabilities = ['text_generation'];

  protected client!: AxiosInstance;
  protected model = '';
  protected apiKey = '';

  /** Human label used in errors and logs. */
  protected abstract readonly label: string;
  protected abstract readonly defaultBaseUrl: string;
  protected abstract readonly defaultModel: string;
  /** True only for model ids that are free to call on this provider. */
  abstract isFreeModel(model: string): boolean;
  /** Extra non-secret headers the provider documents (e.g. OpenRouter attribution). */
  protected extraHeaders(): Record<string, string> { return {}; }
  /** Extra non-secret request-body fields (e.g. Qwen's `enable_thinking`). */
  protected extraBody(): Record<string, unknown> { return {}; }
  /** Hook run before each request; throw a Pool-retryable error to skip this provider. */
  protected beforeRequest(_params: TextGenParams, _model: string): void { /* default: no guard */ }
  /** Hook run after each successful reply with the provider-reported usage (if any). */
  protected afterResponse(_usage: any, _params: TextGenParams): void { /* default: no accounting */ }
  /**
   * Free model this provider prefers for website / game planning and code
   * generation, or undefined when it has no dedicated coding model.
   */
  codingModel(): string | undefined { return undefined; }

  async initialize(config: ProviderConfig): Promise<void> {
    this.apiKey = config.apiKey || '';
    if (!this.apiKey) throw new Error(`${this.label} API key is required`);
    const model = (config.models?.text || this.defaultModel).trim();
    if (!this.isFreeModel(model)) {
      throw Object.assign(new Error(`${this.label} model "${model}" is not on the free allow-list; paid models are blocked`), {
        code: 'PAID_MODEL_BLOCKED',
      });
    }
    this.model = model;
    this.client = axios.create({
      baseURL: (config.apiUrl || this.defaultBaseUrl).replace(/\/$/, ''),
      timeout: config.timeout || 60000,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        ...this.extraHeaders(),
      },
    });
  }

  getDefaultModel(): string { return this.model; }

  /** A per-request model is used only when it is free; otherwise the free default. */
  resolveModel(requested?: string): string {
    return requested && this.isFreeModel(requested) ? requested : this.model;
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    const prompt = params.prompt?.trim();
    if (!prompt) throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400, code: 'INVALID_INPUT' });
    const model = this.resolveModel(params.model);
    this.beforeRequest(params, model);

    let response;
    try {
      response = await this.client.post('/chat/completions', {
        model,
        messages: [
          ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
          { role: 'user', content: prompt },
        ],
        ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
        max_tokens: params.maxOutputTokens ?? 2048,
        stream: false,
        ...this.extraBody(),
      });
    } catch (error) {
      throw this.normalizeError(error);
    }

    // OpenRouter can answer 200 with an `error` object (e.g. upstream rate limit).
    const inlineError = response.data?.error;
    if (inlineError && !response.data?.choices?.length) {
      throw this.normalizeError({ response: { status: Number(inlineError.code) || 502, data: { error: inlineError } } });
    }

    const value = response.data?.choices?.[0]?.message?.content;
    const text = typeof value === 'string' ? value : Array.isArray(value)
      ? value.map((part: any) => part?.text || '').join('') : '';
    this.afterResponse(response.data?.usage, params);
    if (!text.trim()) {
      throw Object.assign(new Error(`${this.label} returned an empty text response`), { statusCode: 502, code: 'EMPTY_RESPONSE' });
    }
    return {
      id: randomUUID(), url: '', format: 'text/plain', size: Buffer.byteLength(text, 'utf8'), text: text.trim(),
      metadata: {
        provider: this.name,
        model: response.data?.model || model,
        finishReason: response.data?.choices?.[0]?.finish_reason,
        usage: response.data?.usage,
      },
    };
  }

  /**
   * Native function calling over `/chat/completions` (`tools` + `tool_calls`).
   * Same free-model allow-list, request guard (budgets) and error mapping as
   * generateText. A model/route without tool support answers TOOLS_UNSUPPORTED.
   */
  async chatWithTools(params: ToolChatParams): Promise<ToolChatResult> {
    assertToolSpecs(params.tools);
    if (!params.messages?.length) throw Object.assign(new Error('At least one message is required'), { statusCode: 400, code: 'INVALID_INPUT' });
    const model = this.resolveModel(params.model);
    const guardParams: TextGenParams = {
      prompt: params.messages.map((m) => m.content).join('\n') + JSON.stringify(params.tools),
      maxOutputTokens: params.maxOutputTokens ?? 1024,
      taskType: params.taskType,
    };
    this.beforeRequest(guardParams, model);
    let response;
    try {
      response = await this.client.post('/chat/completions', {
        model,
        messages: openAiMessages(params.messages),
        tools: openAiTools(params.tools),
        tool_choice: 'auto',
        ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
        max_tokens: params.maxOutputTokens ?? 1024,
        stream: false,
        ...this.extraBody(),
      });
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      const upstream = error?.response?.data?.error;
      const message = String((typeof upstream === 'string' ? upstream : upstream?.message) || error?.response?.data?.message || '');
      if (isToolsUnsupportedReply(status, message)) throw toolsUnsupported(this.label, message);
      throw this.normalizeError(error);
    }
    const inlineError = response.data?.error;
    if (inlineError && !response.data?.choices?.length) {
      const message = String(inlineError.message || '');
      if (isToolsUnsupportedReply(Number(inlineError.code) || 400, message)) throw toolsUnsupported(this.label, message);
      throw this.normalizeError({ response: { status: Number(inlineError.code) || 502, data: { error: inlineError } } });
    }
    this.afterResponse(response.data?.usage, guardParams);
    const result = parseOpenAiToolReply(response.data, this.name, model);
    if (!result.text && !result.toolCalls.length) {
      throw Object.assign(new Error(`${this.label} returned neither text nor tool calls`), { statusCode: 502, code: 'EMPTY_RESPONSE' });
    }
    return result;
  }

  /** Map provider errors onto the codes ProviderPool understands; never include the key. */
  protected normalizeError(error: any): Error {
    const status = Number(error?.response?.status || error?.statusCode || 0);
    const retryAfter = Number(error?.response?.headers?.['retry-after']);
    const upstream = error?.response?.data?.error;
    const upstreamMessage = typeof upstream === 'string' ? upstream : upstream?.message;
    const message = `${this.label} request failed${status ? ` (HTTP ${status})` : ''}${upstreamMessage ? `: ${String(upstreamMessage).slice(0, 200)}` : ''}`;
    if (status === 402 || status === 429) {
      return Object.assign(new Error(message), {
        statusCode: 429,
        code: 'QUOTA_EXCEEDED',
        upstreamStatus: status,
        ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterMs: retryAfter * 1000 } : {}),
      });
    }
    if (status) {
      return Object.assign(new Error(message), { statusCode: status, code: error?.code || 'PROVIDER_HTTP_ERROR' });
    }
    // Network errors keep their axios code (ETIMEDOUT, ECONNRESET, ...).
    return Object.assign(new Error(message), { code: error?.code || 'ERR_NETWORK' });
  }

  async healthCheck(): Promise<boolean> {
    try {
      const r = await this.client.get('/models');
      return r.status === 200;
    } catch (error) {
      logger.warn(`[${this.label}] Health check failed`, {
        status: (error as any)?.response?.status,
        message: error instanceof Error ? error.message : 'Unknown error',
      });
      return false;
    }
  }

  async validateCredentials(): Promise<boolean> { return Boolean(this.apiKey); }

  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    const errors: string[] = [];
    if (type !== 'text_generation') errors.push(`${this.label} does not support ${type}`);
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) errors.push('Prompt is required for text generation');
    return { valid: errors.length === 0, errors: errors.length ? errors : undefined };
  }

  private unsupported(capability: string): never { throw new Error(`${this.label} adapter does not implement ${capability}`); }
  async generateImage(_p: ImageGenParams): Promise<GeneratedContent> { return this.unsupported('image generation'); }
  async generateVideo(_p: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_p: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_p: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}

/** First non-empty value among the given env var names. */
export function firstEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value && value.trim()) return value.trim();
  }
  return '';
}
