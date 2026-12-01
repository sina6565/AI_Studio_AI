import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

/** OpenAI adapter. Text and image generation are implemented; unsupported media fail explicitly. */
export class OpenAIProvider implements IProvider {
  readonly name = 'openai';
  readonly capabilities = ['text_generation', 'image_generation'];
  private client!: AxiosInstance;
  private textModel = 'gpt-4.1-mini';
  private imageModel = 'gpt-image-1';

  async initialize(config: ProviderConfig): Promise<void> {
    if (!config.apiKey) throw new Error('OPENAI_API_KEY is required when OPENAI_ENABLED=true');
    this.textModel = config.models?.text || process.env.OPENAI_MODEL || this.textModel;
    this.imageModel = config.models?.image || process.env.OPENAI_IMAGE_MODEL || this.imageModel;
    this.client = axios.create({
      baseURL: (config.apiUrl || DEFAULT_BASE_URL).replace(/\/$/, ''),
      timeout: config.timeout || 120000,
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    });
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400 });
    const response = await this.client.post('/responses', {
      model: params.model || this.textModel,
      input: [
        ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
        { role: 'user', content: params.prompt },
      ],
      ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
      ...(params.maxOutputTokens !== undefined ? { max_output_tokens: params.maxOutputTokens } : {}),
    });
    const text = String(response.data?.output_text || '').trim();
    if (!text) throw new Error('OpenAI returned an empty text response');
    return { id: response.data.id || randomUUID(), url: '', format: 'text/plain',
      size: Buffer.byteLength(text, 'utf8'), text,
      metadata: { provider: this.name, model: params.model || this.textModel, usage: response.data.usage } };
  }

  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty image prompt is required'), { statusCode: 400 });
    const response = await this.client.post('/images/generations', {
      model: params.model || this.imageModel, prompt: params.prompt,
      ...(params.size ? { size: params.size } : {}),
      ...(params.quality ? { quality: params.quality } : {}),
      ...(params.style ? { style: params.style } : {}),
      n: 1,
    });
    const item = response.data?.data?.[0];
    if (!item?.b64_json && !item?.url) throw new Error('OpenAI image response did not contain image data or a URL');
    const url = item.url || `data:image/png;base64,${item.b64_json}`;
    return { id: response.data.id || randomUUID(), url, format: 'image/png',
      size: item.b64_json ? Buffer.from(item.b64_json, 'base64').length : 0,
      metadata: { provider: this.name, model: params.model || this.imageModel, revisedPrompt: item.revised_prompt } };
  }

  async healthCheck(): Promise<boolean> {
    try { const r = await this.client.get('/models'); return r.status === 200; } catch { return false; }
  }
  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }
  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }
  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (!['text_generation', 'image_generation'].includes(type)) return { valid: false, errors: [`OpenAI does not support ${type}`] };
    const field = type === 'text_generation' || type === 'image_generation' ? 'prompt' : 'prompt';
    return input && typeof input[field] === 'string' && input[field].trim()
      ? { valid: true } : { valid: false, errors: ['A non-empty prompt is required'] };
  }
  private unsupported(capability: string): never { throw new Error(`OpenAI adapter does not implement ${capability} yet`); }
  async generateVideo(_p: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_p: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_p: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}
