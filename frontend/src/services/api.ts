import axios, { AxiosInstance } from 'axios';
import { installGuestGuard } from '../explore/guest';
import { getDeviceId } from './deviceId';
import { APIResponse, Asset3DCapabilities, AuthProviders, Job, Project, TtsVoice, User } from '../types';

const API_URL = import.meta.env.VITE_API_URL || '/api';

class APIClient {
  private client: AxiosInstance;
  private token: string | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: API_URL,
      headers: { 'Content-Type': 'application/json' },
    });

    this.client.interceptors.request.use((request) => {
      if (this.token) request.headers.Authorization = `Bearer ${this.token}`;
      request.headers['X-Device-Id'] = getDeviceId();
      return request;
    });

    // Signed-out visitors explore every page, but nothing runs for them (explore mode).
    installGuestGuard(this.client, () => this.token);

    this.client.interceptors.response.use(
      (response) => response,
      (error) => {
        const url = String(error.config?.url || '');
        if (error.response?.status === 401 && !/\/v1\/auth\/(login|register|google|phone\/verify)$/.test(url)) {
          this.clearToken();
          window.location.href = '/login';
        }
        return Promise.reject(error);
      }
    );

    const savedToken = localStorage.getItem('authToken');
    if (savedToken) this.token = savedToken;
  }

  setToken(token: string): void {
    this.token = token;
    localStorage.setItem('authToken', token);
  }

  clearToken(): void {
    this.token = null;
    localStorage.removeItem('authToken');
  }

  getToken(): string | null {
    return this.token;
  }

  async healthCheck(): Promise<any> {
    const response = await this.client.get('/v1/health');
    return response.data;
  }

  /** Sign-up: the server refuses it (400 TERMS_REQUIRED) unless the Terms of Use / Privacy Policy box was ticked. */
  async register(email: string, username: string, password: string, acceptTerms = false): Promise<APIResponse<{ user: User; token: string }>> {
    const response = await this.client.post('/v1/auth/register', { email, username, password, ...(acceptTerms ? { acceptTerms: true } : {}) });
    return response.data;
  }

  /** Public contact forms (contact, support, investment, developers, partners). Stored server-side; nothing is emailed. */
  async sendContact(body: { topic: string; name: string; email: string; message: string; organization?: string; subject?: string; language?: 'en' | 'fa'; website?: string }): Promise<APIResponse<{ received: boolean; id?: string }>> {
    const response = await this.client.post('/v1/contact', body);
    return response.data;
  }

  /** Launch campaign early-access list: stored only, nothing is emailed. `website` is a honeypot. */
  async joinWaitlist(body: { email: string; locale?: 'en' | 'fa'; source?: 'hero' | 'launch' | 'explore' | 'footer' | 'other'; consent: true; website?: string }): Promise<APIResponse<{ joined: boolean }>> {
    const response = await this.client.post('/v1/waitlist', body);
    return response.data;
  }

  async login(email: string, password: string): Promise<APIResponse<{ user: User; token: string }>> {
    const response = await this.client.post('/v1/auth/login', { email, password });
    return response.data;
  }

  /** Which sign-in methods the server offers (Google needs GOOGLE_OAUTH_CLIENT_ID on the backend). */
  async getAuthProviders(): Promise<APIResponse<AuthProviders>> {
    // Static public demo (GitHub Pages) has no backend: sign-in is shown as unavailable.
    if (import.meta.env.MODE === 'demo') {
      return { success: true, timestamp: new Date().toISOString(), requestId: 'demo', data: { email: false, google: null, phone: null } } as APIResponse<AuthProviders>;
    }
    const response = await this.client.get('/v1/auth/providers');
    return response.data;
  }

  /** Exchange a Google Identity Services credential (ID token) for a SINA session. */
  async googleLogin(credential: string, acceptTerms?: boolean): Promise<APIResponse<{ user: User; token: string; created?: boolean }>> {
    const response = await this.client.post('/v1/auth/google', acceptTerms ? { credential, acceptTerms: true } : { credential });
    return response.data;
  }

  /** Phone sign-in, step 1: ask the server for a one-time code (test mode returns it as devCode). */
  async phoneStart(phone: string): Promise<APIResponse<{ phone: string; expiresInSeconds: number; mode: 'test' | 'live'; devCode?: string }>> {
    const response = await this.client.post('/v1/auth/phone/start', { phone, acceptTerms: true });
    return response.data;
  }

  /** Phone sign-in, step 2: exchange the code for a session (creates the account on first use). */
  async phoneVerify(phone: string, code: string): Promise<APIResponse<{ user: User; token: string; created?: boolean }>> {
    const response = await this.client.post('/v1/auth/phone/verify', { phone, code, acceptTerms: true });
    return response.data;
  }

  /** Add a verified phone to the signed-in account (needed for the daily free credits when the server requires it). */
  async phoneLinkStart(phone: string): Promise<APIResponse<{ phone: string; expiresInSeconds: number; mode: 'test' | 'live'; devCode?: string }>> {
    const response = await this.client.post('/v1/auth/phone/link/start', { phone });
    return response.data;
  }

  async phoneLinkVerify(phone: string, code: string): Promise<APIResponse<{ user: User; phoneVerified: boolean }>> {
    const response = await this.client.post('/v1/auth/phone/link/verify', { phone, code });
    return response.data;
  }

  async logout(): Promise<APIResponse<any>> {
    const response = await this.client.post('/v1/auth/logout');
    return response.data;
  }

  async getMe(): Promise<APIResponse<User>> {
    const response = await this.client.get('/v1/auth/me');
    return response.data;
  }

  async createJob(jobData: {
    type: string;
    input: Record<string, any>;
    priority?: string;
    projectId?: string;
    /** One-time token of a verified ad view (video, see components/plus/useAdGate.ts). */
    adGateToken?: string;
  }): Promise<APIResponse<Job>> {
    const response = await this.client.post('/v1/jobs', jobData);
    return response.data;
  }

  async createGameJob(
    spec: {
      title: string;
      description: string;
      genre?: string;
      artStyle?: string;
      scenes: Array<{
        id?: string;
        name: string;
        description: string;
        imagePrompt?: string;
      }>;
    },
    mode: 'create' | 'build' = 'create',
    projectId?: string,
  ): Promise<
    APIResponse<{ jobId: string; status: string; createdAt: string }>
  > {
    const response = await this.client.post('/v1/jobs', {
      type: mode === 'build' ? 'game_build' : 'game_creation',
      input: spec,
      ...(projectId ? { projectId } : {}),
    });
    return response.data;
  }

  /** Build a validated Phaser 2D game definition from an existing scene manifest. */
  async buildGameJob(
    input: object,
    projectId?: string,
  ): Promise<APIResponse<{ jobId: string; status: string; createdAt: string }>> {
    const response = await this.client.post('/v1/jobs', {
      type: 'game_build',
      input,
      ...(projectId ? { projectId } : {}),
    });
    return response.data;
  }

  async createWebsiteJob(spec: {
    name: string;
    tagline: string;
    description: string;
    kind: 'portfolio' | 'business' | 'product';
    palette: 'midnight' | 'light' | 'ocean';
    language: 'en' | 'fa';
    contactEmail?: string;
  }): Promise<APIResponse<{ jobId: string; status: string; createdAt: string }>> {
    const response = await this.client.post('/v1/jobs', {
      type: 'website_build',
      input: spec,
    });
    return response.data;
  }

  /** Website Builder v2: one natural-language prompt → built React + TS site. */
  async createWebsiteV2Job(input: {
    prompt: string;
    language?: 'en' | 'fa' | 'auto';
    brief?: { siteType?: string; sections?: string[]; pages?: string[]; theme?: string; fontStyle?: string };
  }): Promise<APIResponse<{ jobId: string; status: string; createdAt: string }>> {
    const response = await this.client.post('/v1/jobs', { type: 'website_build', input });
    return response.data;
  }

  /** One-prompt game: Godot 4 project → headless self-test → playable web build (scene viewer fallback without Godot). */
  async createGodotGameJob(
    prompt: string,
    projectId?: string,
    genre: string = 'auto',
  ): Promise<APIResponse<{ jobId: string; status: string; createdAt: string }>> {
    const response = await this.client.post('/v1/jobs', {
      type: 'game_build',
      input: { prompt, engine: 'auto', ...(genre && genre !== 'auto' ? { genre } : {}) },
      ...(projectId ? { projectId } : {}),
    });
    return response.data;
  }

  /** Prompt-based iteration: rebuild a finished Godot game with an edit prompt (English or Persian). */
  async createGameEditJob(
    parentJobId: string,
    prompt: string,
  ): Promise<APIResponse<{ jobId: string; status: string; createdAt: string }>> {
    const response = await this.client.post('/v1/jobs', { type: 'game_edit', input: { parentJobId, prompt } });
    return response.data;
  }

  /** Version history of a Godot game (original build + edits) with build scores. */
  async getGameVersions(jobId: string): Promise<APIResponse<{ rootJobId: string; versions: any[] }>> {
    const response = await this.client.get(`/v1/game/${encodeURIComponent(jobId)}/versions`);
    return response.data;
  }

  /** Genres the one-prompt Godot builder can make (names in English and Persian). */
  async getGameGenres(): Promise<APIResponse<{ genres: Array<{ id: string; label: { en: string; fa: string }; summary: { en: string; fa: string } }>; default: string }>> {
    const response = await this.client.get('/v1/game/genres');
    return response.data;
  }

  /** Short-lived tokenized URL of a Godot web build. */
  async getGamePreviewUrl(jobId: string): Promise<APIResponse<{ url: string; expiresInSeconds: number }>> {
    const response = await this.client.get(`/v1/game/${encodeURIComponent(jobId)}/preview-url`);
    const data = response.data as APIResponse<{ url: string; expiresInSeconds: number }>;
    if (data?.data?.url) data.data.url = this.resolveServerPath(data.data.url);
    return data;
  }

  /** Short-lived tokenized preview URL (iframes cannot send the bearer header). */
  async getWebsitePreviewUrl(jobId: string): Promise<APIResponse<{ url: string; expiresInSeconds: number }>> {
    const response = await this.client.get(`/v1/website/${encodeURIComponent(jobId)}/preview-url`);
    const data = response.data as APIResponse<{ url: string; expiresInSeconds: number }>;
    if (data?.data?.url) data.data.url = this.resolveServerPath(data.data.url);
    return data;
  }

  /** Development-only mock payment (PAYMENTS_MOCK_ENABLED on the server). */
  async confirmMockPayment(reference: string): Promise<APIResponse<{ plan: string; planId: string | null; currentPeriodEnd: string }>> {
    const response = await this.client.post('/v1/plans/checkout/mock/confirm', { reference });
    return response.data;
  }

  /** Android (APK) export of a Godot game: Plus-only, counts against the plan's monthly APK quota. */
  async exportGameApk(jobId: string): Promise<APIResponse<unknown>> {
    const response = await this.client.post(`/v1/game/${encodeURIComponent(jobId)}/export/android`);
    return response.data;
  }

  async downloadWebsiteSource(jobId: string): Promise<Blob> {
    const response = await this.client.get(`/v1/website/${encodeURIComponent(jobId)}/source.zip`, { responseType: 'blob' });
    return response.data as Blob;
  }

  /** Edit a built site: a free instruction, one section ({focus}), or inline text edits (no AI call). */
  async editWebsite(
    jobId: string,
    edit: string | { instruction?: string; focus?: { pageId: string; sectionId?: string }; textEdits?: Array<{ from: string; to: string }> },
  ): Promise<APIResponse<{ jobId: string; status: string; createdAt: string }>> {
    const body = typeof edit === 'string' ? { instruction: edit } : edit;
    const response = await this.client.post(`/v1/website/${encodeURIComponent(jobId)}/edit`, body);
    return response.data;
  }

  /** Long-lived (30 day) share link of a built site. */
  async shareWebsite(jobId: string): Promise<APIResponse<{ url: string; expiresInSeconds: number; expiresAt: string }>> {
    const response = await this.client.post(`/v1/website/${encodeURIComponent(jobId)}/share`);
    const data = response.data as APIResponse<{ url: string; expiresInSeconds: number; expiresAt: string }>;
    if (data?.data?.url) data.data.url = this.resolveServerPath(data.data.url);
    return data;
  }

  /** Builder options (themes with palettes, section kinds, site types). */
  async getWebsiteOptions(): Promise<APIResponse<{ themes: Array<{ id: string; palette: Record<string, string>; fontStyle: string }>; sections: string[]; siteTypes: string[] }>> {
    const response = await this.client.get('/v1/website/options');
    return response.data;
  }

  /** Three design directions for a site type; batch rotates to another set. */
  async getWebsiteDirections(siteType: string, batch = 0): Promise<APIResponse<{ batch: number; totalBatches: number; directions: Array<{ theme: string; mood: string }> }>> {
    const response = await this.client.get('/v1/website/directions', { params: { siteType, batch } });
    return response.data;
  }

  /** Server paths like /api/v1/... are relative to the API host when VITE_API_URL is absolute. */
  resolveServerPath(serverPath: string): string {
    if (/^https?:\/\//i.test(API_URL)) {
      try { return new URL(API_URL).origin + serverPath; } catch { return serverPath; }
    }
    return serverPath;
  }

  async design3DScene(input: {
    projectId: string; title: string; description: string; genre: string;
    target?: 'web_desktop' | 'web_mobile' | 'web_responsive';
  }): Promise<APIResponse<{ manifest: Record<string, any>; provider: string; runtime: string }>> {
    const response = await this.client.post('/v1/game3d/design', input);
    return response.data;
  }

  async listJobs(): Promise<APIResponse<Job[]>> {
    const response = await this.client.get('/v1/jobs');
    return response.data;
  }

  async getJobStatus(jobId: string): Promise<APIResponse<Job>> {
    const response = await this.client.get(`/v1/jobs/${encodeURIComponent(jobId)}`);
    return response.data;
  }

  async cancelJob(jobId: string): Promise<APIResponse<any>> {
    const response = await this.client.post(`/v1/jobs/${encodeURIComponent(jobId)}/cancel`);
    return response.data;
  }

  async listProjects(): Promise<APIResponse<Project[]>> {
    const response = await this.client.get('/v1/projects');
    return response.data;
  }

  async getProject(id: string): Promise<APIResponse<Project>> {
    const response = await this.client.get(`/v1/projects/${encodeURIComponent(id)}`);
    return response.data;
  }

  async createProject(data: { name: string; type?: string; description?: string }): Promise<APIResponse<Project>> {
    const response = await this.client.post('/v1/projects', data);
    return response.data;
  }

  async updateProject(id: string, data: Partial<Project>): Promise<APIResponse<Project>> {
    const response = await this.client.patch(`/v1/projects/${encodeURIComponent(id)}`, data);
    return response.data;
  }

  async generateImage(prompt: string, size?: string, quality?: string): Promise<APIResponse<any>> {
    const response = await this.client.post('/v1/generate/image', { prompt, size, quality });
    return response.data;
  }

  async generateVideo(prompt: string, duration?: number, fps?: number): Promise<APIResponse<any>> {
    const response = await this.client.post('/v1/generate/video', { prompt, duration, fps });
    return response.data;
  }

  async generateAudio(prompt: string, duration?: number): Promise<APIResponse<any>> {
    const response = await this.client.post('/v1/generate/audio', { prompt, duration });
    return response.data;
  }

  async generateSpeech(text: string, language?: string): Promise<APIResponse<any>> {
    const response = await this.client.post('/v1/generate/speech', { text, language });
    return response.data;
  }

  /** Speech voices (public): Piper (Persian, self-hosted) and the optional cloud voice. */
  async getTtsVoices(): Promise<APIResponse<{ piperAvailable: boolean; voices: TtsVoice[] }>> {
    const response = await this.client.get('/v1/tts/voices');
    return response.data;
  }

  /** Synthesizes speech and returns it as a data URL (JSON response mode). */
  async synthesizeSpeech(input: { text: string; voice?: string; language?: string; speed?: number; format?: 'wav' | 'mp3' }): Promise<APIResponse<{ provider: string; voice: string; language: string; format: string; size: number; latencyMs: number; url: string }>> {
    const response = await this.client.post('/v1/tts/synthesize?response=json', input, { headers: { Accept: 'application/json' } });
    return response.data;
  }

  /** 3D asset engines on this server: the free procedural one and the optional self-hosted GPU worker. */
  async getAsset3DCapabilities(): Promise<APIResponse<Asset3DCapabilities>> {
    const response = await this.client.get('/v1/assets3d/capabilities');
    return response.data;
  }

  /** Queues a one-prompt 3D asset job (GLB). */
  async createAsset3D(input: { prompt: string; mode?: 'auto' | 'procedural' | 'gpu'; seed?: number; heightM?: number; lod?: boolean }): Promise<APIResponse<Job>> {
    const response = await this.client.post('/v1/assets3d', input);
    return response.data;
  }

  /** Short-lived public download link for a finished 3D asset (and its LOD). */
  async getAsset3DDownloadUrl(jobId: string): Promise<APIResponse<{ url: string; lodUrl?: string; expiresInSeconds: number }>> {
    const response = await this.client.get(`/v1/assets3d/${encodeURIComponent(jobId)}/download-url`);
    return response.data;
  }
}


export default new APIClient();
