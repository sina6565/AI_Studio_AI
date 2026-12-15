/**
 * API Client for Mobile
 * Shares configuration with frontend
 */

import axios, { AxiosInstance, AxiosResponse } from 'axios';
import type { Job, JobStats, Project, User } from '../types';

// Base URL comes from EXPO_PUBLIC_API_URL (see src/config.ts and .env.example).
import { API_URL } from '../config';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

export interface AuthResult {
  user: User;
  token: string;
}

export type StudioCapability = 'image' | 'video' | 'audio' | 'speech' | 'game';

export type BackendJobType =
  | 'image_generation'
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

function checkPrompt(prompt: string, limits: { min: number; max: number }): string {
  const trimmed = prompt.trim();
  if (trimmed.length < limits.min || trimmed.length > limits.max) {
    throw new RangeError(`Prompt must be ${limits.min}-${limits.max} characters`);
  }
  return trimmed;
}

class MobileAPIClient {
  private client: AxiosInstance;
  private token: string | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: API_URL,
      timeout: 30000,
    });

    this.client.interceptors.request.use((config) => {
      if (this.token) {
        config.headers.Authorization = `Bearer ${this.token}`;
      }
      return config;
    });
  }

  setToken(token: string | null): void {
    this.token = token;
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
  ): Promise<AuthResult> {
    const res = await this.client.post<ApiEnvelope<AuthResult>>(
      '/v1/auth/register',
      { email, username, password },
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

  async logout(): Promise<void> {
    try {
      await this.client.post('/v1/auth/logout');
    } finally {
      this.setToken(null);
    }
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
}

export default new MobileAPIClient();
