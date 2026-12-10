export interface ProviderConfig {
  name: string;
  apiKey?: string;
  apiUrl?: string;
  timeout: number;
  models?: Record<string, string>;
}

export interface ImageGenParams {
  prompt: string;
  model?: string;
  size?: string;
  quality?: string;
  style?: string;
  seed?: number;
  steps?: number;
  cfg_scale?: number;
  negative_prompt?: string;
}

export interface VideoGenParams {
  prompt: string;
  model?: string;
  duration?: number;
  fps?: number;
  resolution?: string;
}

export interface AudioGenParams {
  prompt: string;
  model?: string;
  duration?: number;
  format?: string;
}

export interface TTSParams {
  text: string;
  voice?: string;
  language?: string;
  speed?: number;
  model?: string;
}

export interface SpeechToTextParams {
  /** Base64-encoded audio (a data: URL prefix is accepted) or a raw Buffer. */
  audio: string | Buffer;
  /** Optional ISO language hint, e.g. "en" or "fa". */
  language?: string;
  task?: 'transcribe' | 'translate';
  model?: string;
}

export interface TextGenParams {
  prompt: string;
  model?: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  /**
   * What the text is for. 'website_build' and 'game_build' (planning and code
   * generation) use the Pool's coding route order; anything else, including
   * chat, keeps the default order.
   */
  taskType?: string;
}

export interface GeneratedContent {
  id: string;
  url: string;
  format: string;
  duration?: number;
  size: number;
  text?: string;
  metadata?: Record<string, any>;
}

export interface RateLimitStatus {
  remaining: number;
  resetTime: number;
  limit: number;
}

export interface ValidationResult {
  valid: boolean;
  errors?: string[];
}

export interface IProvider {
  name: string;
  capabilities: string[];

  initialize(config: ProviderConfig): Promise<void>;

  generateImage(params: ImageGenParams): Promise<GeneratedContent>;
  generateVideo(params: VideoGenParams): Promise<GeneratedContent>;
  generateAudio(params: AudioGenParams): Promise<GeneratedContent>;
  synthesizeSpeech(params: TTSParams): Promise<GeneratedContent>;
  generateText?(params: TextGenParams): Promise<GeneratedContent>;
  /** Optional speech-to-text capability ("speech_to_text"). */
  transcribeSpeech?(params: SpeechToTextParams): Promise<GeneratedContent>;
  /**
   * Optional: false when this provider can technically answer the text request
   * but serves it poorly (e.g. free-tier prompt or reply-length caps). The text
   * Pool Provider then tries it after every provider that returns true/undefined.
   */
  supportsTextRequest?(params: TextGenParams): boolean;

  healthCheck(): Promise<boolean>;
  getRateLimit(): Promise<RateLimitStatus>;

  validateInput(type: string, input: any): Promise<ValidationResult>;
  validateCredentials(): Promise<boolean>;
}
