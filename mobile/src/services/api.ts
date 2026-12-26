/**
 * API Client for Mobile
 * Shares configuration with frontend
 */

import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import { getDeviceId } from './deviceId';
import type { Job, JobStats, Project, User } from '../types';

// Base URL comes from EXPO_PUBLIC_API_URL (see src/config.ts and .env.example).
import { API_URL } from '../config';
import { loadSavedToken, saveToken } from './session';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

export interface AuthResult {
  user: User;
  token: string;
}

/** Sign-in methods the server offers (GET /v1/auth/providers). */
export interface AuthProviders {
  email: boolean;
  google: { clientId: string } | null;
  /** Phone one-time code; `test` mode returns the code as devCode (no SMS gateway yet). */
  phone: { mode: 'test' | 'live' } | null;
}

export interface PhoneStartResult {
  phone: string;
  expiresInSeconds: number;
  mode: 'test' | 'live';
  /** Only in test mode: the code the server would have sent by SMS. */
  devCode?: string;
}

export type StudioCapability = 'image' | 'video' | 'audio' | 'speech' | 'game';

export type BackendJobType =
  | 'image_generation'
  | 'asset_3d_generation'
  | 'video_generation'
  | 'audio_generation'
  | 'text_to_speech'
  | 'game_creation'
  | 'game_build'
  | 'website_build';

const JOB_TYPE_MAP: Record<Exclude<StudioCapability, 'game'>, BackendJobType> = {
  image: 'image_generation',
  video: 'video_generation',
  audio: 'audio_generation',
  speech: 'text_to_speech',
};

export interface CreateJobPayload {
  type: BackendJobType;
  input: Record<string, unknown>;
  priority?: number;
  webhookUrl?: string;
  /** One-time token of a verified ad view (video, see src/adGate.ts). */
  adGateToken?: string;
}

/** Language of a one-prompt build (the text inside the game or site). */
export type BuildLanguage = 'en' | 'fa' | 'auto';

/** Limits the backend enforces on one-prompt builds (see backend zod schemas). */
export const BUILD_PROMPT_LIMITS = {
  game: { min: 3, max: 2000 },
  website: { min: 8, max: 4000 },
} as const;

export interface OnePromptBuild {
  prompt: string;
  language?: BuildLanguage;
}

/** A game type the one-prompt builder can make (GET /v1/game/genres, from the backend genre registry). */
export interface GuideAnswer {
  configured: boolean;
  answer: string | null;
  unavailable?: boolean;
}

export interface GameGenreInfo {
  id: string;
  label: { en: string; fa: string };
  summary: { en: string; fa: string };
}

/** Genre ids are short snake_case words; anything else is never sent. */
const GENRE_ID = /^[a-z0-9_]{2,40}$/;

export interface GameBuild extends OnePromptBuild {
  /** A registry genre id, or undefined / 'auto' to let the planner pick from the idea. */
  genre?: string;
}

/** Shape returned by POST /v1/jobs (the job is queued, not yet complete). */
export interface CreatedJob {
  jobId: string;
  status: string;
  createdAt: string;
}

/** Limits for the creative worlds (mirrors the backend zod schemas / provider checks). */
export const CREATE_PROMPT_LIMITS = {
  image: { min: 3, max: 2000 },
  video: { min: 3, max: 2000 },
  audio: { min: 2, max: 2000 },
  speech: { min: 1, max: 5000 },
  asset3d: { min: 2, max: 2000 },
} as const;

/** Seconds of music the SINA procedural audio provider accepts (backend clampSeconds). */
export const AUDIO_SECONDS = { min: 1, max: 120 } as const;

export interface VideoRequest { prompt: string; duration?: number; resolution?: string; adGateToken?: string }
export interface AudioRequest { prompt: string; duration?: number }
export interface ImageRequest { prompt: string; size?: string; style?: string; negative_prompt?: string }
/** purpose "character" = a 3D character figure: Plus-only, enforced on the server (402 PLUS_REQUIRED). */
export interface Asset3DRequest { prompt: string; mode?: 'auto' | 'procedural' | 'gpu'; heightM?: number; seed?: number; purpose?: 'asset' | 'character' }

/** GET /v1/assets3d/capabilities — which 3D providers this server has switched on. */
export interface Asset3DCapabilities {
  procedural?: { enabled: boolean; provider?: string; license?: string };
  gpuWorker?: { enabled: boolean; healthy: boolean; reason?: string; license?: string };
}

/** GET /v1/tts/voices (public). */
export interface VoiceInfo { id: string; name: string; provider: string; language: string; enabled: boolean; default?: boolean }
export interface VoiceList { piperAvailable: boolean; voices: VoiceInfo[] }

/** POST /v1/tts/synthesize?response=json — a finished clip as a data URL. */
export interface SpeechClip { provider: string; voice: string; language: string; format: string; size: number; latencyMs: number; url: string }

/** Short-lived tokenized GLB links (GET /v1/assets3d/:jobId/download-url). */
export interface AssetDownload { url: string; lodUrl?: string; expiresInSeconds: number }

/**
 * Providers that can render video today. Only the optional Agnes adapter does; there is no
 * free CPU video model, so a server without a hosted GPU/video provider cannot make videos.
 */
export const VIDEO_PROVIDER_NAMES = ['agnes'] as const;

export function hasHealthyProvider(
  providers: Record<string, { healthy?: boolean }> | null,
  names: readonly string[],
): boolean {
  return Boolean(providers && names.some((n) => providers[n]?.healthy));
}

/** Errors that mean "this server has no model hosted for this capability" (not a bug in the request). */
const NO_PROVIDER = /no provider available|no ai providers|provider not found|PROVIDER_NOT_FOUND|NO_PROVIDERS|TTS_UNAVAILABLE|CAPABILITY_NOT_SUPPORTED|unsupported job type|GPU/i;

/** True when an API error says the capability needs a provider (usually a GPU model) the server does not host yet. */
export function isProviderUnavailable(error: unknown): boolean {
  const e = error as { response?: { status?: number; data?: { error?: { code?: string; message?: string } } }; message?: string };
  const body = e?.response?.data?.error;
  const text = `${body?.code ?? ''} ${body?.message ?? ''}`;
  if (NO_PROVIDER.test(text)) return true;
  return e?.response?.status === 503 && !/RATE_LIMIT/i.test(text);
}

function checkPrompt(prompt: string, limits: { min: number; max: number }): string {
  const trimmed = prompt.trim();
  if (trimmed.length < limits.min || trimmed.length > limits.max) {
    throw new RangeError(`Prompt must be ${limits.min}-${limits.max} characters`);
  }
  return trimmed;
}

/* ---------------- credits, rewarded ads, Plus ---------------- */

/** Plus-locked builders (asset_3d kept for old passes; 3D models are free since 2026-12-23). */
export type PlusFeature = 'website_build' | 'game_build' | 'character_3d' | 'asset_3d';

export interface MonetizationPolicy {
  plusOnly: string[];
  adGated: { jobType: string; placement: string }[];
  flags: { plusGatingEnabled: boolean; adGateEnabled: boolean; adGateExemptPlus: boolean; creditsEnforced: boolean };
  costs: Record<string, number>;
}

export interface CreditBalance {
  balance: number;
  dailyGrant: { amount: number; cap: number; grantedToday: number };
  ads: { todayCount: number; dailyCap: number; rewardCredits: number };
  enforcement: boolean;
}

export interface AdProviderInfo {
  id: string;
  region: 'international' | 'iran' | 'dev';
  platforms: ('web' | 'android' | 'ios')[];
  verification: 'server' | 'client' | 'mock' | 'none';
  enabled: boolean;
  clientConfig?: Record<string, unknown>;
}

export interface AdStart {
  sessionId: string;
  nonce: string;
  provider: string;
  minWatchSeconds: number;
  reward: number;
  customData: string;
  clientConfig?: Record<string, unknown>;
}

export interface FeaturePass { feature: PlusFeature; expiresAt: string }

export interface MyPlan {
  plan: 'free' | 'plus';
  planId?: PlusPlanId | null;
  entitlements: Record<string, boolean>;
  passes?: FeaturePass[];
  gatingEnabled: boolean;
}

export type PlusPlanId = 'plus_monthly' | 'plus_quarterly' | 'plus_yearly';
export type QuotaMetric =
  | 'websites' | 'games' | 'website_exports' | 'game_exports' | 'apk_exports' | 'characters_3d'
  | 'images' | 'music' | 'tts_minutes' | 'assets_3d' | 'storyboards';

export interface PlanPrice {
  currency: 'USD' | 'IRT';
  /** Minor units: USD cents or toman. */
  amount: number;
  original: number;
  discounted: boolean;
}

/** SINA Plus plans priced by the server (promo applied; toman for fa, USD otherwise). */
export interface PricingInfo {
  currency: 'USD' | 'IRT';
  promo: { active: boolean; percent: number; start: string; end: string; label: { fa: string; en: string } };
  plans: { id: PlusPlanId; months: number; price: PlanPrice; quotas: Record<QuotaMetric, number> }[];
  plusOnly: string[];
}

export interface PlanInfo {
  gatingEnabled: boolean;
  purchasesAvailable: boolean;
  gateways?: { id: string; region: string; configured: boolean; implemented: boolean }[];
  featurePass?: { enabled: boolean; costCredits: number; hours: number };
}

/** Persian/Arabic-Indic digits → ASCII, so ۱۲۳۴۵۶ works as a code. */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

class MobileAPIClient {
  private client: AxiosInstance;
  private token: string | null = null;
  private unauthorizedListeners = new Set<() => void>();

  constructor() {
    // eslint-disable-next-line import/no-named-as-default-member -- Axios exposes create on its default instance; there is no named create export.\n    this.client = axios.create({
      baseURL: API_URL,
      timeout: 30000,
    });

    this.client.interceptors.request.use(async (config) => {
      if (this.token) {
        config.headers.Authorization = `Bearer ${this.token}`;
      }
      // Per-install id for anti-abuse limits (the server stores only a hash).
      try {
        config.headers['X-Device-Id'] = await getDeviceId();
      } catch {
        // no id: the request still goes through
      }
      return config;
    });

    // An expired or revoked token: forget it and tell the app to show sign-in.
    this.client.interceptors.response?.use(
      (response) => response,
      (error: { response?: { status?: number }; config?: { url?: string } }) => {
        const url = error?.config?.url ?? '';
        if (error?.response?.status === 401 && this.token && !url.includes('/v1/auth/')) {
          this.setToken(null);
          this.unauthorizedListeners.forEach((fn) => fn());
        }
        return Promise.reject(error);
      },
    );
  }

  /** Remember (or forget) the token; it is kept in the OS keystore across restarts. */
  setToken(token: string | null): void {
    this.token = token;
    void saveToken(token);
  }

  /** Read a token saved by an earlier launch. Returns true when one was found. */
  async restoreSession(): Promise<boolean> {
    const saved = await loadSavedToken();
    if (saved && !this.token) this.token = saved;
    return Boolean(this.token);
  }

  /** Called when the server rejects the saved token (401). Returns an unsubscribe. */
  onUnauthorized(listener: () => void): () => void {
    this.unauthorizedListeners.add(listener);
    return () => { this.unauthorizedListeners.delete(listener); };
  }

  getToken(): string | null {
    return this.token;
  }

  isAuthenticated(): boolean {
    return Boolean(this.token);
  }

  private unwrap<T>(response: AxiosResponse<ApiEnvelope<T>>): T {
    return response.data.data;
  }

  async healthCheck(): Promise<{ status: string }> {
    const res = await this.client.get('/v1/health');
    return res.data;
  }

  async register(
    email: string,
    username: string,
    password: string,
    acceptTerms = false,
  ): Promise<AuthResult> {
    const res = await this.client.post<ApiEnvelope<AuthResult>>(
      '/v1/auth/register',
      { email, username, password, ...(acceptTerms ? { acceptTerms: true } : {}) },
    );
    const result = this.unwrap(res);
    this.setToken(result.token);
    return result;
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const res = await this.client.post<ApiEnvelope<AuthResult>>(
      '/v1/auth/login',
      { email, password },
    );
    const result = this.unwrap(res);
    this.setToken(result.token);
    return result;
  }

  /** Which sign-in methods the server offers; email-only when it cannot be read. */
  async getAuthProviders(): Promise<AuthProviders> {
    try {
      const res = await this.client.get<ApiEnvelope<Partial<AuthProviders>>>('/v1/auth/providers');
      const data = this.unwrap(res) ?? {};
      return {
        email: data.email !== false,
        google: data.google ?? null,
        phone: data.phone ?? null,
      };
    } catch {
      return { email: true, google: null, phone: null };
    }
  }

  /** Ask the server to send a one-time code to a mobile number. */
  async phoneStart(phone: string): Promise<PhoneStartResult> {
    const res = await this.client.post<ApiEnvelope<PhoneStartResult>>(
      '/v1/auth/phone/start',
      { phone: phone.trim(), acceptTerms: true },
    );
    return this.unwrap(res);
  }

  /** Verify the one-time code; signs in (and creates the account on first use). */
  async phoneVerify(phone: string, code: string): Promise<AuthResult & { created?: boolean }> {
    const res = await this.client.post<ApiEnvelope<AuthResult & { created?: boolean }>>(
      '/v1/auth/phone/verify',
      { phone: phone.trim(), code: toLatinDigits(code).replace(/\D/g, ''), acceptTerms: true },
    );
    const result = this.unwrap(res);
    this.setToken(result.token);
    return result;
  }

  async logout(): Promise<void> {
    try {
      await this.client.post('/v1/auth/logout');
    } finally {
      this.setToken(null);
    }
  }

  /** Permanently deletes the account and its data (store policy). Password accounts must send the password. */
  async deleteAccount(password?: string): Promise<void> {
    await this.client.delete('/v1/auth/account', {
      data: { confirm: 'DELETE', ...(password ? { password } : {}) },
    });
    this.setToken(null);
  }

  async getMe(): Promise<User> {
    const res = await this.client.get<ApiEnvelope<User>>('/v1/users/me');
    return this.unwrap(res);
  }

  async createJob(payload: CreateJobPayload): Promise<CreatedJob> {
    const res = await this.client.post<ApiEnvelope<CreatedJob>>(
      '/v1/jobs',
      payload,
    );
    return this.unwrap(res);
  }

  async listJobs(): Promise<Job[]> {
    const res = await this.client.get<ApiEnvelope<Job[]>>('/v1/jobs');
    return this.unwrap(res);
  }

  async getJobStats(): Promise<JobStats> {
    const res = await this.client.get<ApiEnvelope<JobStats>>('/v1/jobs/stats');
    return this.unwrap(res);
  }

  async getJobStatus(jobId: string): Promise<Job> {
    const res = await this.client.get<ApiEnvelope<Job>>(`/v1/jobs/${jobId}`);
    return this.unwrap(res);
  }

  async cancelJob(jobId: string): Promise<void> {
    await this.client.post(`/v1/jobs/${jobId}/cancel`);
  }

  async listProjects(): Promise<Project[]> {
    const res = await this.client.get<ApiEnvelope<Project[]>>('/v1/projects');
    return this.unwrap(res);
  }

  async createProject(payload: {
    name: string;
    description?: string;
    type?: string;
  }): Promise<Project> {
    const res = await this.client.post<ApiEnvelope<Project>>(
      '/v1/projects',
      payload,
    );
    return this.unwrap(res);
  }

  /** Game types the builder can make; an empty list when the server has none or is unreachable. */
  async getGameGenres(): Promise<GameGenreInfo[]> {
    try {
      const res = await this.client.get<ApiEnvelope<{ genres: GameGenreInfo[] }>>('/v1/game/genres');
      const genres = this.unwrap(res)?.genres;
      return Array.isArray(genres)
        ? genres.filter((g) => g && GENRE_ID.test(String(g.id)) && g.label && typeof g.label.en === 'string')
        : [];
    } catch {
      return [];
    }
  }

  /**
   * One-prompt game: POST /v1/jobs { type: 'game_build', input: { prompt, language, genre? } }.
   * The backend schema is strict, so only these fields are sent; genre only when one was picked.
   */
  async buildGame({ prompt, language = 'auto', genre }: GameBuild): Promise<CreatedJob> {
    const input: Record<string, unknown> = { prompt: checkPrompt(prompt, BUILD_PROMPT_LIMITS.game), language };
    if (genre && genre !== 'auto') {
      if (!GENRE_ID.test(genre)) throw new RangeError('Unknown game type');
      input.genre = genre;
    }
    return this.createJob({ type: 'game_build', input });
  }

  /** One-prompt website (v2): POST /v1/jobs { type: 'website_build', input: { prompt, language } }. */
  async buildWebsite({ prompt, language = 'auto' }: OnePromptBuild): Promise<CreatedJob> {
    return this.createJob({
      type: 'website_build',
      input: { prompt: checkPrompt(prompt, BUILD_PROMPT_LIMITS.website), language },
    });
  }

  /**
   * Provider health by name from GET /v1/health/detailed (public; 503 still carries the body
   * when the database is down). null when the server cannot be reached.
   */
  async getServerProviders(): Promise<Record<string, { initialized?: boolean; healthy?: boolean }> | null> {
    try {
      const res = await this.client.get('/v1/health/detailed', { validateStatus: (s) => s === 200 || s === 503 });
      const providers = res.data?.providers;
      return providers && typeof providers === 'object' ? providers : null;
    } catch {
      return null;
    }
  }

  /** Concept art / keyframe / character portrait: POST /v1/jobs { type: 'image_generation' }. */
  async createImage({ prompt, size, style, negative_prompt }: ImageRequest): Promise<CreatedJob> {
    const input: Record<string, unknown> = { prompt: checkPrompt(prompt, CREATE_PROMPT_LIMITS.image) };
    if (size) input.size = size;
    if (style) input.style = style;
    if (negative_prompt) input.negative_prompt = negative_prompt;
    return this.createJob({ type: 'image_generation', input });
  }

  /** Text -> video: POST /v1/jobs { type: 'video_generation' }. Needs a hosted video model (GPU). */
  async createVideo({ prompt, duration, resolution, adGateToken }: VideoRequest): Promise<CreatedJob> {
    const input: Record<string, unknown> = { prompt: checkPrompt(prompt, CREATE_PROMPT_LIMITS.video) };
    if (duration) input.duration = Math.min(10, Math.max(2, Math.round(duration)));
    if (resolution) input.resolution = resolution;
    return this.createJob(adGateToken ? { type: 'video_generation', input, adGateToken } : { type: 'video_generation', input });
  }

  /** Music or a sound effect: POST /v1/jobs { type: 'audio_generation' } (free SINA procedural audio on the server). */
  async createAudio({ prompt, duration }: AudioRequest): Promise<CreatedJob> {
    const input: Record<string, unknown> = { prompt: checkPrompt(prompt, CREATE_PROMPT_LIMITS.audio) };
    if (duration) input.duration = Math.min(AUDIO_SECONDS.max, Math.max(AUDIO_SECONDS.min, Math.round(duration)));
    return this.createJob({ type: 'audio_generation', input });
  }

  /** One-prompt 3D asset (GLB): POST /v1/assets3d -> 202 { jobId }. */
  async createAsset3D({ prompt, mode = 'auto', heightM, seed, purpose }: Asset3DRequest): Promise<CreatedJob> {
    const body: Record<string, unknown> = { prompt: checkPrompt(prompt, CREATE_PROMPT_LIMITS.asset3d), mode };
    if (heightM) body.heightM = heightM;
    if (purpose) body.purpose = purpose;
    if (seed !== undefined) body.seed = seed;
    const res = await this.client.post<ApiEnvelope<CreatedJob>>('/v1/assets3d', body);
    return this.unwrap(res);
  }

  /** Which 3D providers are on; null when the server cannot be reached. */
  async getAsset3DCapabilities(): Promise<Asset3DCapabilities | null> {
    try {
      const res = await this.client.get<ApiEnvelope<Asset3DCapabilities>>('/v1/assets3d/capabilities');
      return this.unwrap(res) ?? null;
    } catch {
      return null;
    }
  }

  async getAsset3DDownload(jobId: string): Promise<AssetDownload> {
    const res = await this.client.get<ApiEnvelope<AssetDownload>>(`/v1/assets3d/${encodeURIComponent(jobId)}/download-url`);
    return this.unwrap(res);
  }

  /**
   * SINA guide Q&A: POST /v1/guide/ask → a short answer about the app's sections
   * and features. `configured: false` when the server has no text model.
   */
  async askGuide(question: string, language: 'en' | 'fa'): Promise<GuideAnswer> {
    const res = await this.client.post<ApiEnvelope<GuideAnswer>>('/v1/guide/ask', { question: question.trim().slice(0, 300), language }, { timeout: 20000 });
    const data = this.unwrap(res);
    return {
      configured: Boolean(data?.configured),
      answer: typeof data?.answer === 'string' && data.answer.trim() ? data.answer.trim() : null,
      unavailable: Boolean(data?.unavailable),
    };
  }

  /** Voices the server can speak with; null when unreachable. */
  async getVoices(): Promise<VoiceList | null> {
    try {
      const res = await this.client.get<ApiEnvelope<VoiceList>>('/v1/tts/voices');
      const data = this.unwrap(res);
      return data && Array.isArray(data.voices) ? data : null;
    } catch {
      return null;
    }
  }

  /** Speak text now (Piper for Persian when installed): POST /v1/tts/synthesize?response=json. */
  async synthesizeSpeech(text: string, options: { voice?: string; language?: string; speed?: number } = {}): Promise<SpeechClip> {
    const body: Record<string, unknown> = { text: checkPrompt(text, CREATE_PROMPT_LIMITS.speech), format: 'wav' };
    if (options.voice) body.voice = options.voice;
    if (options.language) body.language = options.language;
    if (options.speed) body.speed = options.speed;
    const res = await this.client.post<ApiEnvelope<SpeechClip>>('/v1/tts/synthesize', body, {
      params: { response: 'json' },
      headers: { Accept: 'application/json' },
      timeout: 60000,
    });
    return this.unwrap(res);
  }

  async generate(
    type: StudioCapability,
    input: Record<string, unknown>,
    mode: 'create' | 'build' = 'create',
  ): Promise<CreatedJob> {
    // Game creation needs a structured spec, not just a prompt.
    if (type === 'game') {
      const prompt = String(input.prompt || '').trim();
      return this.createJob({
        type: mode === 'build' ? 'game_build' : 'game_creation',
        input: {
          title: prompt.slice(0, 60) || 'Untitled game',
          description: prompt,
          scenes: [{ name: 'Opening scene', description: prompt }],
        },
      });
    }
    return this.createJob({ type: JOB_TYPE_MAP[type], input });
  }

  async getCreditBalance(): Promise<CreditBalance> {
    return this.unwrap(await this.client.get<ApiEnvelope<CreditBalance>>('/v1/credits/balance'));
  }

  async getAdProviders(): Promise<{ providers: AdProviderInfo[]; rewardCredits: number; dailyCap: number; minWatchSeconds: number }> {
    return this.unwrap(await this.client.get('/v1/credits/ads/providers'));
  }

  async startAd(provider: string, placement = 'earn_credits'): Promise<AdStart> {
    return this.unwrap(await this.client.post<ApiEnvelope<AdStart>>('/v1/credits/ads/start', { provider, placement }));
  }

  async completeAd(sessionId: string, nonce: string, payload: Record<string, unknown>): Promise<{ credited: number; balance: number; adGateToken?: string }> {
    return this.unwrap(await this.client.post('/v1/credits/ads/complete', { sessionId, nonce, payload }));
  }

  /** One ad session (poll after an AdMob SSV callback). */
  async getAdSession(id: string): Promise<{ id: string; status: string; placement: string }> {
    return this.unwrap(await this.client.get(`/v1/credits/ads/sessions/${encodeURIComponent(id)}`));
  }

  /** Who may run what: Plus-only, free with credits, ad-gated (GET /credits/policy, public). */
  async getMonetizationPolicy(): Promise<MonetizationPolicy> {
    return this.unwrap(await this.client.get<ApiEnvelope<MonetizationPolicy>>('/v1/credits/policy'));
  }

  async getPlans(): Promise<PlanInfo> {
    return this.unwrap(await this.client.get<ApiEnvelope<PlanInfo>>('/v1/plans'));
  }

  async getMyPlan(): Promise<MyPlan> {
    return this.unwrap(await this.client.get<ApiEnvelope<MyPlan>>('/v1/plans/me'));
  }

  async buyFeaturePass(feature: PlusFeature): Promise<{ pass: FeaturePass; charged: number; balance: number }> {
    return this.unwrap(await this.client.post('/v1/plans/pass', { feature }));
  }

  async getPricing(locale: string): Promise<PricingInfo> {
    return this.unwrap(await this.client.get<ApiEnvelope<PricingInfo>>('/v1/plans/pricing', { params: { locale } }));
  }

  /** Start checkout for one plan; the server prices it. */
  async checkout(gateway: string, planId: PlusPlanId): Promise<{ gateway: string; redirectUrl: string; reference: string }> {
    return this.unwrap(await this.client.post('/v1/plans/checkout', { gateway, planId }));
  }

  /** Development-only mock payment (PAYMENTS_MOCK_ENABLED on the server). */
  async confirmMockPayment(reference: string): Promise<{ plan: string; planId: PlusPlanId | null }> {
    return this.unwrap(await this.client.post('/v1/plans/checkout/mock/confirm', { reference }));
  }
}

export default new MobileAPIClient();
