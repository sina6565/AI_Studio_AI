/**
 * SINA AI STUDIO - hf_space_music: prompt + lyrics -> song through the SINA Music
 * Space (ACE-Step 1.5 XL Turbo, MIT; commercial use of output allowed per its
 * model card) on free Hugging Face ZeroGPU.
 *
 * Original SINA code. On when MUSIC_PROVIDER=acestep, or when MUSIC_PROVIDER is unset and a
 * Hugging Face token is in the host env (HF_MUSIC_TOKEN, HF_SPACE_TOKEN or HF_TOKEN — read on
 * the server only, sent only as a bearer header to *.hf.space, never logged or returned).
 * MUSIC_PROVIDER=procedural forces it off.
 *
 * Engine chain (2026-12-25):
 *   1. SINA's own Space (HF_MUSIC_SPACE, e.g. <account>/sina-music) when set;
 *   2. the official public ACE-Step 1.5 Space (HF_MUSIC_PUBLIC_SPACE, default
 *      ACE-Music/Ace-Step-v1.5, MIT; "off" disables) through its /generation_wrapper API;
 *   3. the SINA Studio Composer (keyless arranged songs) as the last resort.
 * Every Space failure that is not the caller's fault (quota, asleep, timeout,
 * unreachable, bad response) moves to the next engine, so an audio job still
 * completes (instrumental, lyrics ignored, and the result says so). Safety refusals
 * and invalid input are never retried. Sound-effect prompts go straight to the
 * procedural provider.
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
  /** SINA's own Space ("" = none). */
  spaceId: string;
  token?: string;
  timeoutMs: number;
  /** Official public ACE-Step 1.5 Space used after our own Space ("" / undefined = none). */
  publicSpaceId?: string;
  publicTimeoutMs?: number;
}

/** Official ACE-Step 1.5 demo Space (MIT; model card allows commercial use of generated music). */
export const DEFAULT_PUBLIC_MUSIC_SPACE = 'ACE-Music/Ace-Step-v1.5';
/** Token envs read for the music Spaces, first non-empty wins. */
export const MUSIC_TOKEN_ENV = ['HF_MUSIC_TOKEN', 'HF_SPACE_TOKEN', 'HF_TOKEN'];

function msEnv(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 600000) : fallback;
}

export function hfSpaceMusicConfigFromEnv(env: NodeJS.ProcessEnv = process.env): HfSpaceMusicConfig {
  const mode = String(env.MUSIC_PROVIDER || '').trim().toLowerCase();
  const token = MUSIC_TOKEN_ENV.map((k) => String(env[k] || '').trim()).find(Boolean) || undefined;
  const ownSpace = String(env.HF_MUSIC_SPACE || '').trim();
  const publicRaw = String(env.HF_MUSIC_PUBLIC_SPACE ?? '').trim();
  const publicSpaceId = /^(off|false|none|0)$/i.test(publicRaw) ? '' : (publicRaw || DEFAULT_PUBLIC_MUSIC_SPACE);
  return {
    enabled: mode === 'acestep' || (mode === '' && Boolean(token)),
    spaceId: ownSpace,
    token,
    timeoutMs: msEnv(env.HF_MUSIC_TIMEOUT_MS, 240000),
    publicSpaceId,
    publicTimeoutMs: msEnv(env.HF_MUSIC_PUBLIC_TIMEOUT_MS, 180000),
  };
}

/**
 * Positional data for the official Space's /generation_wrapper (49 inputs, read from its
 * live API schema 2026-12-25). Only caption, lyrics, language, seed, duration, batch size
 * and format are changed; everything else keeps the Space's own defaults (XL Turbo,
 * 8 steps, LM "thinking" on).
 */
export function officialAceStepArgs(p: { caption: string; lyrics: string; seconds: number; language: string; seed: number; format: 'mp3' | 'wav' }): unknown[] {
  const lang = p.language === 'auto' ? 'unknown' : p.language;
  return [
    'acestep-v15-xl-turbo', 'custom', '', 'unknown', p.caption, p.lyrics || '[Instrumental]', 0, '', '', lang,
    8, 7.0, p.seed <= 0, p.seed > 0 ? String(p.seed) : '-1', null, p.seconds, 1, null, '', 0.0,
    -1, 'Fill the audio semantic mask based on the given conditions:', 1.0, 'text2music', false, 0.0, 1.0, 3.0, 'ode', '',
    // The official Space offers mp3 | flac; WAV requests get mp3 there.
    p.format === 'wav' ? 'mp3' : p.format, 0.85, true, 2.0, 0, 0.9, 'NO USER INPUT', true, true, true,
    false, true, false, false, 0.5, 8, null, [], false,
  ];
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
  private publicClient: GradioSpaceClient | null = null;

  constructor(
    private readonly config: HfSpaceMusicConfig = hfSpaceMusicConfigFromEnv(),
    private readonly fallback?: IProvider,
    private readonly fetchImpl?: FetchLike,
    private readonly localBaseUrl?: string,
  ) {}

  isEnabled(): boolean { return this.config.enabled; }

  private publicApi(): GradioSpaceClient | null {
    if (!this.config.enabled || !this.config.publicSpaceId) return null;
    if (!this.publicClient) {
      this.publicClient = new GradioSpaceClient({
        spaceId: this.config.publicSpaceId, token: this.config.token, timeoutMs: this.config.publicTimeoutMs || 180000,
        maxBytes: MAX_AUDIO_BYTES, fetchImpl: this.fetchImpl,
      });
    }
    return this.publicClient;
  }

  private api(): GradioSpaceClient {
    if (!this.config.enabled) throw new HfSpaceError('HF_SPACE_DISABLED', 'hf_space_music is off (set MUSIC_PROVIDER=acestep)', 503, true);
    if (!this.config.spaceId) throw new HfSpaceError('HF_SPACE_UNAVAILABLE', 'No own music Space configured (HF_MUSIC_SPACE)', 503, true);
    if (!this.client) {
      this.client = new GradioSpaceClient({
        spaceId: this.config.spaceId, token: this.config.token, timeoutMs: this.config.timeoutMs,
        maxBytes: MAX_AUDIO_BYTES, fetchImpl: this.fetchImpl, localBaseUrl: this.localBaseUrl,
      });
    }
    return this.client;
  }

  async initialize(_config?: ProviderConfig): Promise<void> {
    if (!this.config.enabled) this.api();
    if (!this.config.spaceId && !this.config.publicSpaceId) {
      throw new HfSpaceError('HF_SPACE_DISABLED', 'No music Space configured (HF_MUSIC_SPACE / HF_MUSIC_PUBLIC_SPACE)', 503);
    }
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
    const persian = language === 'fa' || (language === 'auto' && PERSIAN.test(lyrics));
    const engines: Array<{ id: string; run: () => Promise<{ bytes: Buffer; contentType: string; out: unknown[] }> }> = [];
    if (this.config.spaceId) {
      engines.push({
        id: this.config.spaceId,
        run: async () => {
          const client = this.api();
          const out = await client.predict('generate_music', [prompt, lyrics, seconds, format, seed, language]);
          return { ...(await client.download(out[0])), out };
        },
      });
    }
    const publicClient = this.publicApi();
    if (publicClient) {
      engines.push({
        id: String(this.config.publicSpaceId),
        run: async () => {
          const caption = prompt || 'warm modern instrumental, rich arrangement';
          const out = await publicClient.predict('generation_wrapper', officialAceStepArgs({
            caption, lyrics, seconds, language: persian ? 'fa' : language, seed, format,
          }));
          const file = (Array.isArray(out) ? out : []).find((o) => o && typeof o === 'object' && typeof (o as any).path === 'string');
          if (!file) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'Public ACE-Step Space returned no audio file', 502, true);
          return { ...(await publicClient.download(file)), out: [file, null, undefined, undefined] };
        },
      });
    }
    const failures: Array<{ engine: string; code: string }> = [];
    for (const engine of engines) {
      try {
        const { bytes, contentType, out } = await engine.run();
        if (!bytes.length) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'Space returned an empty audio file', 502, true);
        const mime = sniffAudio(bytes, contentType.startsWith('audio/') ? contentType : (format === 'wav' ? 'audio/wav' : 'audio/mpeg'));
        return {
          id: randomUUID(),
          url: `data:${mime};base64,${bytes.toString('base64')}`,
          format: mime,
          duration: seconds,
          size: bytes.length,
          metadata: {
            kind: 'music',
            provider: this.name,
            space: engine.id,
            model: MUSIC_MODEL,
            license: 'MIT (ACE-Step 1.5; model card allows commercial use of generated music)',
            instrumental: !lyrics,
            language: persian ? 'fa' : language,
            seed: typeof out[2] === 'number' ? out[2] : undefined,
            note: typeof out[3] === 'string' ? out[3].slice(0, 400) : undefined,
            ...(failures.length ? { skippedEngines: failures } : {}),
            ...(persian ? { qualityCaveat: PERSIAN_LYRICS_CAVEAT } : {}),
            ...(/wav/i.test(String(params.format || '')) && !/wav/.test(mime) ? { formatNote: `Delivered as MP3: WAV only up to ${MUSIC_MAX_WAV_SECONDS} s on SINA's own Space` } : {}),
            elapsedMs: Date.now() - started,
            encoding: 'base64-data-url',
            apiKeyRequired: false,
          },
        };
      } catch (error: any) {
        const code = String(error?.code || 'HF_SPACE_ERROR');
        if (NO_FALLBACK.has(code) || error?.code === 'JOB_CANCELLED') throw error;
        failures.push({ engine: engine.id, code });
        logger.warn('[hf_space_music] music engine unavailable; trying the next one', { engine: engine.id, code });
        if (engine === engines[engines.length - 1] && !this.fallback) throw error;
      }
    }
    if (!this.fallback) throw new HfSpaceError('HF_SPACE_UNAVAILABLE', 'No music Space is configured', 503, true);
    const reason = failures.length ? failures[failures.length - 1].code : 'HF_SPACE_UNAVAILABLE';
    logger.warn('[hf_space_music] Spaces unavailable; falling back to the SINA Studio Composer', { code: reason });
    const loop = await this.fallback.generateAudio({ prompt: prompt || 'calm music', duration: seconds });
    return {
      ...loop,
      metadata: {
        ...(loop.metadata || {}),
        fallbackFrom: this.name,
        fallbackReason: reason,
        ...(failures.length ? { skippedEngines: failures } : {}),
        ...(lyrics ? { lyricsIgnored: true } : {}),
      },
    };
  }

  async generateImage(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_music only generates music', 400); }
  async generateVideo(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_music only generates music', 400); }
  async synthesizeSpeech(): Promise<GeneratedContent> { throw new HfSpaceError('UNSUPPORTED', 'hf_space_music only generates music', 400); }

  /** Healthy whenever a fallback exists (no network on the routing path); otherwise asks the Space. */
  async healthCheck(): Promise<boolean> {
    if (this.fallback) return true;
    if (!this.config.enabled) return false;
    if (this.config.spaceId) return this.api().isReachable();
    return this.publicApi()?.isReachable() ?? false;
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
