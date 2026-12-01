import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';

type MediaKind = 'image' | 'video' | 'audio' | 'text';
const DEFAULT_BASE_URL = 'https://api.replicate.com/v1';

/**
 * Configurable Replicate adapter. Set a model slug for each capability, for example
 * REPLICATE_IMAGE_MODEL=black-forest-labs/flux-schnell. Predictions are polled
 * server-side and never expose the API token to clients.
 */
export class ReplicateProvider implements IProvider {
  readonly name = 'replicate';
  readonly capabilities = ['text_generation', 'image_generation', 'video_generation', 'audio_generation'];
  private client!: AxiosInstance;
  private models: Partial<Record<MediaKind, string>> = {};
  private timeout = 180000;

  async initialize(config: ProviderConfig): Promise<void> {
    if (!config.apiKey) throw new Error('REPLICATE_API_TOKEN is required when REPLICATE_ENABLED=true');
    this.timeout = config.timeout || 180000;
    this.models = {
      text: config.models?.text || process.env.REPLICATE_TEXT_MODEL,
      image: config.models?.image || process.env.REPLICATE_IMAGE_MODEL,
      video: config.models?.video || process.env.REPLICATE_VIDEO_MODEL,
      audio: config.models?.audio || process.env.REPLICATE_AUDIO_MODEL,
    };
    this.client = axios.create({
      baseURL: (config.apiUrl || DEFAULT_BASE_URL).replace(/\/$/, ''),
      timeout: this.timeout,
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    });
  }

  private async predict(kind: MediaKind, input: Record<string, unknown>): Promise<GeneratedContent> {
    const slug = this.models[kind];
    if (!slug || !/^[^/]+\/[^/]+$/.test(slug)) {
      throw Object.assign(new Error(`Configure REPLICATE_${kind.toUpperCase()}_MODEL as owner/model before using this capability`), { statusCode: 503 });
    }
    const [owner, model] = slug.split('/');
    const created = await this.client.post(`/models/${owner}/${model}/predictions`, { input }, {
      headers: { Prefer: 'wait=20' },
    });
    let prediction = created.data;
    const deadline = Date.now() + this.timeout;
    while (['starting', 'processing'].includes(prediction.status) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      prediction = (await this.client.get(`/predictions/${prediction.id}`)).data;
    }
    if (prediction.status !== 'succeeded') {
      throw Object.assign(new Error(prediction.error || `Replicate prediction ended with status ${prediction.status}`), {
        statusCode: prediction.status === 'failed' ? 502 : 504, code: 'REPLICATE_PREDICTION_FAILED',
      });
    }
    const output = prediction.output;
    const first = Array.isArray(output) ? output[0] : output;
    const text = typeof first === 'string' && kind === 'text' && !/^https?:\/\//i.test(first) ? first : undefined;
    const url = text ? '' : typeof first === 'string' ? first : '';
    if (!text && !url) throw new Error('Replicate prediction returned no usable output');
    return { id: prediction.id || randomUUID(), url, format: kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : kind === 'audio' ? 'audio/*' : 'text/plain',
      size: text ? Buffer.byteLength(text, 'utf8') : 0, ...(text ? { text } : {}),
      metadata: { provider: this.name, model: slug, predictionStatus: prediction.status, output: prediction.output } };
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400 });
    return this.predict('text', { prompt: params.prompt, ...(params.systemInstruction ? { system_prompt: params.systemInstruction } : {}) });
  }
  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty image prompt is required'), { statusCode: 400 });
    return this.predict('image', { prompt: params.prompt, ...(params.size ? { aspect_ratio: params.size } : {}) });
  }
  async generateVideo(params: VideoGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty video prompt is required'), { statusCode: 400 });
    return this.predict('video', { prompt: params.prompt, ...(params.duration ? { duration: params.duration } : {}) });
  }
  async generateAudio(params: AudioGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty audio prompt is required'), { statusCode: 400 });
    return this.predict('audio', { prompt: params.prompt, ...(params.duration ? { duration: params.duration } : {}) });
  }
  async healthCheck(): Promise<boolean> { return Boolean(this.client); }
  async validateCredentials(): Promise<boolean> { return Boolean(this.client); }
  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }
  async validateInput(type: string, input: any): Promise<ValidationResult> {
    const allowed = ['text_generation', 'image_generation', 'video_generation', 'audio_generation'];
    if (!allowed.includes(type)) return { valid: false, errors: [`Replicate does not support ${type}`] };
    return input && typeof input.prompt === 'string' && input.prompt.trim()
      ? { valid: true } : { valid: false, errors: ['A non-empty prompt is required'] };
  }
  async synthesizeSpeech(_p: TTSParams): Promise<GeneratedContent> {
    throw new Error('Replicate TTS is model-specific; use a configured audio model with its documented input schema');
  }
}
