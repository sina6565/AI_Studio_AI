/**
 * SINA AI STUDIO - hf_space_music: prompt + lyrics -> song through the SINA Music
 * Space (ACE-Step 1.5 XL Turbo, MIT; commercial use of output allowed per its
 * model card) on free Hugging Face ZeroGPU.
 *
 * Original SINA code. OFF BY DEFAULT: used only when MUSIC_PROVIDER=acestep.
 * The Space id comes from HF_MUSIC_SPACE. HF_SPACE_TOKEN is optional (server-side).
 *
 * Every Space failure that is not the caller's fault (quota, asleep, timeout,
 * unreachable, bad response) falls back to the SINA procedural loop provider,
 * so an audio job still completes (instrumental loop, lyrics ignored, and the
 * result says so). Safety refusals and invalid input are never retried.
 * Sound-effect prompts go straight to the procedural provider.
 */
import { randomUUID } from 'crypto';
import {
  IProvider, ProviderConfig, AudioGenParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';
import { FetchLike, GradioSpaceClient, HfSpaceError } from './GradioSpaceClient';
import { detectSfxKind } from '../sinaAudio/SinaProceduralAudioProvider';
import logger from '../../utils/logger';

export const HF_SPACE_MUSIC_NAME = 'hf_space_music';
export const DEFAULT_HF_MUSIC_SPACE = 'sinasaket3535/sina-music';
export const MUSIC_MODEL = 'ACE-Music/acestep-v15-xl-turbo-diffusers';
export const MUSIC_MIN_SECONDS = 10;
export const MUSIC_MAX_SECONDS = 60;
export const MUSIC_DEFAULT_SECONDS = 30;
/** WAV is ~11.5 MB per minute at 48 kHz stereo; longer songs are delivered as MP3 to keep the job document small. */
export const MUSIC_MAX_WAV_SECONDS = 30;
export const MUSIC_MAX_PROMPT_CHARS = 512;
export const MUSIC_MAX_LYRICS_CHARS = 3000;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const NO_FALLBACK = new Set(['HF_SPACE_REFUSED', 'INVALID_INPUT']);
const PERSIAN = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LANGUAGE = /^(auto|[a-z]{2,3})$/;
export const PERSIAN_LYRICS_CAVEAT =
  'Persian lyrics are supported by ACE-Step 1.5 but sound less polished than English (pronunciation and rhyme can drift).';

export interface MusicGenParams extends AudioGenParams {
  lyrics?: string;
  /** Vocal language code (en, fa, ...) or "auto" (default; detects fa/en from the lyrics). */
  language?: string;
  seed?: number;
}

export interface HfSpaceMusicConfig {
  enabled: boolean;
  spaceId: string;
  token?: string;
  timeoutMs: number;
}

export function hfSpaceMusicConfigFromEnv(env: NodeJS.ProcessEnv = process.env): HfSpaceMusicConfig {
  const timeout = Number(env.HF_MUSIC_TIMEOUT_MS);
  return {
    enabled: String(env.MUSIC_PROVIDER || '').trim().toLowerCase() === 'acestep',
    spaceId: (env.HF_MUSIC_SPACE || DEFAULT_HF_MUSIC_SPACE).trim(),
    token: (env.HF_SPACE_TOKEN || '').trim() || undefined,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 600000) : 240000,
  };
}

export function clampMusicSeconds(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return MUSIC_DEFAULT_SECONDS;
  return Math.min(MUSIC_MAX_SECONDS, Math.max(MUSIC_MIN_SECONDS, Math.round(n)));
}

/** mp3 unless wav was asked for and the song is short enough to keep as WAV. */
export function pickMusicFormat(format: unknown, seconds: number): 'mp3' | 'wav' {
  const wanted = String(format || '').toLowerCase().replace(/^audio\//, '');
  return (wanted === 'wav' || wanted === 'wave' || wanted === 'x-wav') && seconds <= MUSIC_MAX_WAV_SECONDS ? 'wav' : 'mp3';
}

function sniffAudio(bytes: Buffer, fallback: string): string {
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (bytes.length >= 3 && (bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))) return 'audio/mpeg';
  return fallback;
}

export class HfSpaceMusicProvider implements IProvider {
  readonly name = HF_SPACE_MUSIC_NAME;
  readonly capabilities = ['audio_generation'];
  private client: GradioSpaceClient | null = null;

  constructor(
    private readonly config: HfSpaceMusicConfig = hfSpaceMusicConfigFromEnv(),
    private readonly fallback?: IProvider,
    private readonly fetchImpl?: FetchLike,
    private readonly localBaseUrl?: string,
  ) {}

  isEnabled(): boolean { return this.config.enabled; }

  private api(): GradioSpaceClient {
    if (!this.config.enabled) throw new HfSpaceError('HF_SPACE_DISABLED', 'hf_space_music is off (set MUSIC_PROVIDER=acestep)', 503, true);
    if (!this.client) {
      this.client = new GradioSpaceClient({
        spaceId: this.config.spaceId, token: this.config.token, timeoutMs: this.config.timeoutMs,
        maxBytes: MAX_AUDIO_BYTES, fetchImpl: this.fetchImpl, localBaseUrl: this.localBaseUrl,
      });
    }
    return this.client;
  }

  async initialize(_config?: ProviderConfig): Promise<void> {
    this.api();
  }

  async generateAudio(input: AudioGenParams): Promise<GeneratedContent> {
    const params = (input || {}) as MusicGenParams;
    const check = await this.validateInput('audio_generation', params);
    if (!check.valid) throw new HfSpaceError('INVALID_INPUT', check.errors?.join('; ') || 'Invalid music request', 400);
    const prompt = String(params.prompt || '').trim().slice(0, MUSIC_MAX_PROMPT_CHARS);
    const lyrics = String(params.lyrics || '').trim();
    if (!lyrics && this.fallback && detectSfxKind(prompt)) {
      return this.fallback.generateAudio({ prompt, duration: params.duration });
    }
    const seconds = clampMusicSeconds(params.duration);
    const format = pickMusicFormat(params.format, seconds);
    const language = String(params.language || 'auto').trim().toLowerCase();
    const seed = Number.isInteger(params.seed) && (params.seed as number) > 0 ? (params.seed as number) : 0;
    const started = Date.now();
    try {
      const client = this.api();
      const out = await client.predict('generate_music', [prompt, lyrics, seconds, format, seed, language]);
      const { bytes, contentType } = await client.download(out[0]);
      if (!bytes.length) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'Space returned an empty audio file', 502, true);
      const mime = sniffAudio(bytes, contentType.startsWith('audio/') ? contentType : (format === 'wav' ? 'audio/wav' : 'audio/mpeg'));
      const persian = language === 'fa' || (language === 'auto' && PERSIAN.test(lyrics));
      return {
        id: randomUUID(),
        url: `data:${mime};base64,${bytes.toString('base64')}`,
        format: mime,
        duration: seconds,
        size: bytes.length,
        metadata: {
          kind: 'music',
          provider: this.name,
          space: this.config.spaceId,
          model: MUSIC_MODEL,
          license: 'MIT (ACE-Step 1.5; model card allows commercial use of generated music)',
          instrumental: !lyrics,
          language: persian ? 'fa' : language,
          seed: typeof out[2] === 'number' ? out[2] : undefined,
          note: typeof out[3] === 'string' ? out[3].slice(0, 400) : undefined,
          ...(persian ? { qualityCaveat: PERSIAN_LYRICS_CAVEAT } : {}),
          ...(/wav/i.test(String(params.format || '')) && format === 'mp3' ? { formatNote: `Delivered as MP3: WAV only up to ${MUSIC_MAX_WAV_SECONDS} s` } : {}),
          elapsedMs: Date.now() - started,
          encoding: 'base64-data-url',
          apiKeyRequired: false,
        },
      };
    } catch (error: any) {
      const code = String(error?.code || 'HF_SPACE_ERROR');
      if (!this.fallback || NO_FALLBACK.has(code) || error?.code === 'JOB_CANCELLED') throw error;
      logger.warn('[hf_space_music] Space unavailable; falling back to procedural loops', { code });
      const loop = await this.fallback.generateAudio({ prompt: prompt || 'calm music', duration: seconds });
      return {
        ...loop,
        metadata: {
          ...(loop.metadata || {}),
          fallbackFrom: this.name,
          fallbackReason: code,
          ...(lyrics ? { lyricsIgnored: true } : {}),
        },
      };
    }
  }

  async generateImage(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_music only generates music', 400); }
  async generateVideo(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_music only generates music', 400); }
  async synthesizeSpeech(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_music only generates music', 400); }

  /** Healthy whenever a fallback exists (no network on the routing path); otherwise asks the Space. */
  async healthCheck(): Promise<boolean> {
    if (this.fallback) return true;
    if (!this.config.enabled) return false;
    return this.api().isReachable();
  }

  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: 0, resetTime: 0, limit: 0 }; }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'audio_generation' && type !== 'audio') return { valid: false, errors: [`hf_space_music does not support ${type}`] };
    const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
    const lyrics = input?.lyrics === undefined || input?.lyrics === null ? '' : input.lyrics;
    const errors: string[] = [];
    if (typeof lyrics !== 'string') errors.push('lyrics must be text');
    else if (lyrics.length > MUSIC_MAX_LYRICS_CHARS) errors.push(`lyrics exceed ${MUSIC_MAX_LYRICS_CHARS} characters`);
    if (!prompt && !(typeof lyrics === 'string' && lyrics.trim())) errors.push('prompt or lyrics is required');
    if (input?.language !== undefined && !LANGUAGE.test(String(input.language).trim().toLowerCase())) errors.push('language must be "auto" or a language code such as en or fa');
    return errors.length ? { valid: false, errors } : { valid: true };
  }

  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }
}
