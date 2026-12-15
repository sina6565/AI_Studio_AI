import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import logger from '../../utils/logger';
import {
  IProvider,
  ProviderConfig,
  ImageGenParams,
  VideoGenParams,
  AudioGenParams,
  TTSParams,
  TextGenParams,
  GeneratedContent,
  RateLimitStatus,
  ValidationResult,
  ToolChatParams,
  ToolChatResult,
} from '../interfaces/IProvider';
import { assertToolSpecs, geminiContents, geminiTools, isToolsUnsupportedReply, parseGeminiToolReply, toolsUnsupported } from '../toolCalling';

const DEFAULT_API_URL = 'https://generativelanguage.googleapis.com/v1beta';
// gemini-2.5-flash answers 404 "no longer available to new users" (live smoke 2026-12-08).
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

/**
 * Free-only policy: Pro / Ultra and media (image, video, TTS, live) Gemini models
 * are not on the free tier for every project, so they are blocked. Flash,
 * Flash-Lite and Gemma text models are allowed.
 */
export function isFreeGeminiModel(model: string): boolean {
  const id = model.trim().toLowerCase().replace(/^models\//, '');
  if (!/^(gemini-|gemma-)/.test(id)) return false;
  return !/(^|-)(pro|ultra)(-|$)|imagen|veo|image|tts|audio|live|embedding/.test(id);
}

/**
 * Re-throw Gemini HTTP errors without the axios request config (which carries
 * the x-goog-api-key header). 429 / RESOURCE_EXHAUSTED stays a quota error so
 * the text Pool Provider falls back to the next provider.
 */
export function normalizeGeminiError(error: any): Error {
  const status = Number(error?.response?.status || error?.statusCode || 0);
  const apiStatus = String(error?.response?.data?.error?.status || '').toUpperCase();
  const apiMessage = String(error?.response?.data?.error?.message || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]').slice(0, 200);
  const message = `Gemini request failed${status ? ` (HTTP ${status})` : ''}${apiMessage ? `: ${apiMessage}` : ''}`;
  if (status === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    return Object.assign(new Error(message), { statusCode: 429, code: 'RESOURCE_EXHAUSTED' });
  }
  if (status) return Object.assign(new Error(message), { statusCode: status, code: apiStatus || 'GEMINI_HTTP_ERROR' });
  return Object.assign(new Error(message), { code: error?.code || 'ERR_NETWORK' });
}

export class GeminiProvider implements IProvider {
  name = 'gemini';
  capabilities = ['text_generation'];

  private apiKey = '';
  private apiUrl = DEFAULT_API_URL;
  private model = DEFAULT_MODEL;
  private timeout = 30000;
  private client!: AxiosInstance;

  async initialize(providerConfig: ProviderConfig): Promise<void> {
    this.apiKey = providerConfig.apiKey || '';
    this.apiUrl = (providerConfig.apiUrl || DEFAULT_API_URL).replace(/\/$/, '');
    this.model = providerConfig.models?.text || process.env.GEMINI_MODEL || DEFAULT_MODEL;
    this.timeout = providerConfig.timeout || 30000;

    if (!this.apiKey) {
      throw new Error('Google API key is required when GEMINI_ENABLED=true');
    }
    if (!isFreeGeminiModel(this.model)) {
      throw Object.assign(new Error(`Gemini model "${this.model}" is not on the free allow-list; paid models are blocked`), {
        code: 'PAID_MODEL_BLOCKED',
      });
    }

    this.client = axios.create({
      baseURL: this.apiUrl,
      timeout: this.timeout,
      headers: { 'x-goog-api-key': this.apiKey },
    });
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    const prompt = params.prompt?.trim();
    if (!prompt) throw new Error('A non-empty prompt is required');

    const model = params.model && isFreeGeminiModel(params.model) ? params.model : this.model;
    let response;
    try {
      response = await this.client.post(
        `/models/${model}:generateContent`,
        {
          ...(params.systemInstruction
            ? { systemInstruction: { parts: [{ text: params.systemInstruction }] } }
            : {}),
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
            ...(params.maxOutputTokens !== undefined ? { maxOutputTokens: params.maxOutputTokens } : {}),
          },
        },
      );
    } catch (error) {
      throw normalizeGeminiError(error);
    }

    const text = (response.data?.candidates?.[0]?.content?.parts || [])
      .map((part: { text?: string }) => part.text || '')
      .join('')
      .trim();

    if (!text) {
      const reason = response.data?.promptFeedback?.blockReason || 'EMPTY_RESPONSE';
      throw new Error(`Gemini returned no text (${reason})`);
    }

    return {
      id: randomUUID(),
      url: '',
      format: 'text/plain',
      size: Buffer.byteLength(text, 'utf8'),
      text,
      metadata: {
        provider: this.name,
        model,
        finishReason: response.data?.candidates?.[0]?.finishReason,
        usage: response.data?.usageMetadata,
      },
    };
  }

  /**
   * Native function calling (functionDeclarations). Free Flash / Flash-Lite
   * models only; Gemma models on the Gemini API have no function calling, so
   * they answer TOOLS_UNSUPPORTED and the caller falls back to JSON actions.
   */
  async chatWithTools(params: ToolChatParams): Promise<ToolChatResult> {
    assertToolSpecs(params.tools);
    const model = params.model && isFreeGeminiModel(params.model) ? params.model : this.model;
    if (/^(models\/)?gemma-/i.test(model)) throw toolsUnsupported('Gemini', `${model} has no function calling`);
    const { system, contents } = geminiContents(params.messages);
    if (!contents.length) throw Object.assign(new Error('At least one user message is required'), { statusCode: 400, code: 'INVALID_INPUT' });
    let response;
    try {
      response = await this.client.post(`/models/${model}:generateContent`, {
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        tools: geminiTools(params.tools),
        toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
        generationConfig: {
          ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
          maxOutputTokens: params.maxOutputTokens ?? 1024,
        },
      });
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      const message = String(error?.response?.data?.error?.message || '');
      if (isToolsUnsupportedReply(status, message)) throw toolsUnsupported('Gemini', message);
      throw normalizeGeminiError(error);
    }
    const result = parseGeminiToolReply(response.data, this.name, model);
    if (!result.text && !result.toolCalls.length) {
      const reason = response.data?.promptFeedback?.blockReason || response.data?.candidates?.[0]?.finishReason || 'EMPTY_RESPONSE';
      throw Object.assign(new Error(`Gemini returned neither text nor tool calls (${reason})`), { statusCode: 502, code: 'EMPTY_RESPONSE' });
    }
    return result;
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.client.get('/models');
      return response.status === 200 && Array.isArray(response.data?.models);
    } catch (error) {
      logger.warn('[GeminiProvider] Health check failed', {
        message: error instanceof Error ? error.message : 'Unknown error',
      });
      return false;
    }
  }

  async validateCredentials(): Promise<boolean> {
    if (!this.apiKey) return false;
    return this.healthCheck();
  }

  async getRateLimit(): Promise<RateLimitStatus> {
    // Gemini quota values are project/model-specific and are not exposed by this endpoint.
    return { remaining: 0, resetTime: 0, limit: 0 };
  }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    const errors: string[] = [];
    if (type !== 'text_generation') errors.push(`Gemini does not support ${type}`);
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) {
      errors.push('Prompt is required for text generation');
    }
    return { valid: errors.length === 0, errors: errors.length ? errors : undefined };
  }

  private unsupported(capability: string): never {
    throw new Error(`Gemini provider does not implement ${capability}`);
  }

  async generateImage(_params: ImageGenParams): Promise<GeneratedContent> {
    return this.unsupported('image generation');
  }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> {
    return this.unsupported('video generation');
  }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> {
    return this.unsupported('audio generation');
  }
  async synthesizeSpeech(_params: TTSParams): Promise<GeneratedContent> {
    return this.unsupported('text-to-speech');
  }
}
