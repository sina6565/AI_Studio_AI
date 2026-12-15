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

/**
 * Native function calling (tool use). Tool names on the wire must match
 * ^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$ (the strictest rule among OpenAI-compatible
 * routes and Gemini); callers map their own names (e.g. engine.test_run) onto it.
 */
export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema (object) for the arguments. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Parsed arguments; a call whose arguments are not a JSON object arrives as {} with argumentsError set. */
  arguments: Record<string, unknown>;
  argumentsError?: string;
}

export type ToolChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface ToolChatParams {
  messages: ToolChatMessage[];
  tools: ToolSpec[];
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  /** Same meaning as TextGenParams.taskType (coding route for website_build / game_build). */
  taskType?: string;
}

export interface ToolChatResult {
  text: string;
  toolCalls: ToolCall[];
  provider: string;
  model: string;
  finishReason?: string;
  /** Provider-reported token usage when available. */
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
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

  /**
   * Optional native function calling. Throws an error with code
   * 'TOOLS_UNSUPPORTED' when the configured model/route cannot use tools, so
   * callers can fall back to a JSON-action protocol over generateText.
   */
  chatWithTools?(params: ToolChatParams): Promise<ToolChatResult>;

  healthCheck(): Promise<boolean>;
  getRateLimit(): Promise<RateLimitStatus>;

  validateInput(type: string, input: any): Promise<ValidationResult>;
  validateCredentials(): Promise<boolean>;
}
