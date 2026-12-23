import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';

const DEFAULT_BASE_URL = 'https://api.stability.ai';

/** Stability AI Stable Image Core adapter; image bytes are returned as a data URL. */
export class StabilityProvider implements IProvider {
  readonly name = 'stability';
  readonly capabilities = ['image_generation'];
  private client!: AxiosInstance;
  private model = 'core';

  async initialize(config: ProviderConfig): Promise<void> {
    if (!config.apiKey) throw new Error('STABILITY_API_KEY is required when STABILITY_ENABLED=true');
    this.model = config.models?.image || process.env.STABILITY_IMAGE_MODEL || 'core';
    this.client = axios.create({
      baseURL: (config.apiUrl || DEFAULT_BASE_URL).replace(/\/$/, ''),
      timeout: config.timeout || 120000,
      headers: { Authorization: `Bearer ${config.apiKey}`, Accept: 'image/*' },
      responseType: 'arraybuffer',
    });
  }

  async generateImage(params: ImageGenParams): Promise<GeneratedContent> {
    if (!params.prompt?.trim()) throw Object.assign(new Error('A non-empty image prompt is required'), { statusCode: 400 });
    const form = new FormData();
    form.set('prompt', params.prompt);
    form.set('output_format', 'png');
    if (params.negative_prompt) form.set('negative_prompt', params.negative_prompt);
    if (params.seed !== undefined) form.set('seed', String(params.seed));
    const aspect = params.size?.match(/^(\d{2,5})x(\d{2,5})$/);
    if (aspect) {
      const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
      const w = Number(aspect[1]), h = Number(aspect[2]), d = gcd(w, h);
      form.set('aspect_ratio', `${w / d}:${h / d}`);
    }
    const endpoint = this.model === 'ultra' ? '/v2beta/stable-image/generate/ultra' : '/v2beta/stable-image/generate/core';
    const response = await this.client.post(endpoint, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    const bytes = Buffer.from(response.data);
    if (!bytes.length) throw new Error('Stability AI returned an empty image');
    return { id: randomUUID(), url: `data:image/png;base64,${bytes.toString('base64')}`,
      format: 'image/png', size: bytes.length, metadata: { provider: this.name, model: this.model } };
  }

  async healthCheck(): Promise<boolean> { return Boolean(this.client); }
  async validateCredentials(): Promise<boolean> { return Boolean(this.client); }
  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }
  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'image_generation') return { valid: false, errors: [`Stability AI does not support ${type}`] };
    return input && typeof input.prompt === 'string' && input.prompt.trim()
      ? { valid: true } : { valid: false, errors: ['A non-empty prompt is required'] };
  }
  private unsupported(capability: string): never { throw new Error(`Stability AI adapter does not implement ${capability}`); }
  async generateVideo(_p: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_p: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_p: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}
