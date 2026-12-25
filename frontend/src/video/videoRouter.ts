/**
 * SINA Video Router (browser side).
 *
 * SINA does not run video models: it routes the prompt to free hosted engines
 * (public Hugging Face Spaces listed by GET /api/v1/video/engines) and returns
 * the video. The call runs from the visitor's browser with @gradio/client, so
 * each visitor uses their own anonymous Hugging Face quota; no token is ever
 * shipped to the browser. On quota, queue-full, asleep, timeout or any other
 * engine error the next engine is tried; when every browser engine fails, the
 * server route (POST /api/v1/video/route, collaborator token if configured)
 * gets one go with the same ticket, so the visitor never watches a second ad.
 *
 * The mandatory video ad is enforced on the server: POST /video/ticket
 * consumes the one-time ad-gate token before any engine is called.
 */
import axios from 'axios';
import apiClient from '../services/api';
import { classifyHfError } from '../demo/hfSpaces';

export type VideoAspect = '16:9' | '9:16' | '1:1';
export type AttemptCode = 'ok' | 'quota' | 'queue_full' | 'unavailable' | 'timeout' | 'refused' | 'bad_output' | 'error' | 'skipped_down';

export interface EngineLimits {
  maxSeconds: number; defaultSeconds: number; fixedSeconds?: number; maxSide: number;
  defaultWidth: number; defaultHeight: number; multipleOf: number; fps: number;
}

export interface RouterEngine {
  id: string;
  name: string;
  family: string;
  model: string;
  licence: { id: string; url: string; commercialUse: string; note: string };
  spaceId: string | null;
  api: string;
  args: unknown[];
  output: number;
  limits: EngineLimits;
  queueNote: string;
  enabled: boolean;
  browser: boolean;
  disabledReason: string | null;
}

export interface VideoAsk { prompt: string; negativePrompt?: string; seconds?: number; aspect?: VideoAspect; seed?: number }
export interface Attempt { engineId: string; engineName: string; code: AttemptCode; where: 'browser' | 'server' }
export interface RouterProgress { phase: 'browser' | 'server'; engine?: Pick<RouterEngine, 'id' | 'name'>; lastFailure?: Attempt }
export interface RouterResult { url: string; engine: { id: string; name: string; licence?: RouterEngine['licence'] }; attempts: Attempt[]; where: 'browser' | 'server' }

export class VideoRouterFailure extends Error {
  constructor(public readonly code: 'VIDEO_REFUSED' | 'VIDEO_QUOTA' | 'VIDEO_ALL_ENGINES_FAILED' | 'VIDEO_NO_ENGINE' | string, public readonly attempts: Attempt[]) {
    super(code);
    this.name = 'VideoRouterFailure';
  }
}

const API_URL = import.meta.env.VITE_API_URL || '/api';
const http = axios.create({ baseURL: API_URL, headers: { 'Content-Type': 'application/json' }, timeout: 11 * 60 * 1000 });
http.interceptors.request.use((request) => {
  const token = apiClient.getToken();
  if (token) request.headers.Authorization = `Bearer ${token}`;
  return request;
});

export const videoRouterApi = {
  async engines(): Promise<{ enabled: boolean; engines: RouterEngine[] }> {
    return (await http.get('/v1/video/engines')).data.data;
  },
  async ticket(adGateToken: string | null, engineId?: string): Promise<{ ticket: string; expiresAt: string; engines: RouterEngine[] }> {
    return (await http.post('/v1/video/ticket', { ...(adGateToken ? { adGateToken } : {}), ...(engineId ? { engineId } : {}) })).data.data;
  },
  async complete(ticket: string, engineId: string): Promise<void> {
    await http.post('/v1/video/complete', { ticket, engineId });
  },
  /** Idea (any language) → one English shot prompt; the caller keeps its own text when this fails. */
  async enhancePrompt(prompt: string, style?: string): Promise<{ prompt: string; source: 'llm' | 'rules'; translated: boolean }> {
    return (await http.post('/v1/video/prompt', { prompt, ...(style ? { style } : {}) })).data.data;
  },
  async route(body: VideoAsk & { ticket: string; engineId?: string }): Promise<{ engine: RouterResult['engine']; attempts: Array<Omit<Attempt, 'where'>>; video: string }> {
    return (await http.post('/v1/video/route', body)).data.data;
  },
};

export const DEFAULT_NEGATIVE = 'worst quality, blurry, jittery, distorted, watermark, text, subtitles';
const roundTo = (n: number, m: number) => Math.max(m, Math.round(n / m) * m);

/** Same rules as backend/src/video/registry.ts (sizeFor / clampSeconds / buildArgs). */
export function sizeFor(l: EngineLimits, aspect: VideoAspect = '16:9'): { width: number; height: number } {
  const long = Math.min(Math.max(l.defaultWidth, l.defaultHeight), l.maxSide);
  const short = Math.min(Math.min(l.defaultWidth, l.defaultHeight), l.maxSide);
  if (aspect === '9:16') return { width: roundTo(short, l.multipleOf), height: roundTo(long, l.multipleOf) };
  if (aspect === '1:1') return { width: roundTo(short, l.multipleOf), height: roundTo(short, l.multipleOf) };
  return { width: roundTo(long, l.multipleOf), height: roundTo(short, l.multipleOf) };
}

export function clampSeconds(l: EngineLimits, seconds: unknown): number {
  if (l.fixedSeconds) return l.fixedSeconds;
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return l.defaultSeconds;
  return Math.min(l.maxSeconds, Math.max(1, Math.round(n * 10) / 10));
}

export function buildArgs(engine: Pick<RouterEngine, 'args' | 'limits'>, ask: VideoAsk): unknown[] {
  const { width, height } = sizeFor(engine.limits, ask.aspect);
  const values: Record<string, unknown> = {
    $prompt: ask.prompt.trim().slice(0, 1000),
    $negative: (ask.negativePrompt || '').trim().slice(0, 500) || DEFAULT_NEGATIVE,
    $seconds: clampSeconds(engine.limits, ask.seconds),
    $width: width,
    $height: height,
    $seed: Number.isInteger(ask.seed) && (ask.seed as number) >= 0 ? ask.seed : Math.floor(Math.random() * 2_147_483_647),
  };
  return engine.args.map((a) => (typeof a === 'string' && Object.prototype.hasOwnProperty.call(values, a) ? values[a] : a));
}

/** The playable URL inside one Gradio output entry (FileData or a gr.Video {video, subtitles} pair). */
export function pickVideoUrl(output: unknown): string | null {
  if (!output) return null;
  if (typeof output === 'string') return /^https:\/\//.test(output) ? output : null;
  if (typeof output !== 'object') return null;
  const o = output as Record<string, unknown>;
  if (o.video) return pickVideoUrl(o.video);
  return typeof o.url === 'string' && /^https:\/\//.test(o.url) ? o.url : null;
}

export function classifyBrowserError(error: unknown): AttemptCode {
  const e = (error && typeof error === 'object' ? error : {}) as { message?: unknown; title?: unknown };
  const text = String(e.message || e.title || error || '').toLowerCase();
  if (/queue (is )?full/.test(text)) return 'queue_full';
  if (/no video/.test(text)) return 'bad_output';
  if (/timed out|timeout/.test(text)) return 'timeout';
  const kind = classifyHfError(error);
  return kind === 'quota' ? 'quota' : kind === 'asleep' ? 'unavailable' : kind === 'refused' ? 'refused' : 'error';
}

export interface GradioLike { predict: (endpoint: string, data: unknown[]) => Promise<{ data: unknown[] }> }
export type Connect = (spaceId: string) => Promise<GradioLike>;

const apps = new Map<string, Promise<GradioLike>>();
const defaultConnect: Connect = (spaceId) => {
  let app = apps.get(spaceId);
  if (!app) {
    app = import('@gradio/client').then(({ Client }) => Client.connect(spaceId) as unknown as Promise<GradioLike>);
    app.catch(() => apps.delete(spaceId));
    apps.set(spaceId, app);
  }
  return app;
};

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    p.then((v) => { clearTimeout(id); resolve(v); }, (err) => { clearTimeout(id); reject(err); });
  });
}

export async function generateInBrowser(engine: RouterEngine, ask: VideoAsk, connect: Connect = defaultConnect, timeoutMs = 6 * 60 * 1000): Promise<string> {
  if (!engine.spaceId) throw new Error('engine has no public Space');
  const app = await withTimeout(connect(engine.spaceId), 30000, 'connect');
  const res = await withTimeout(app.predict(engine.api, buildArgs(engine, ask)), timeoutMs, 'generate');
  const url = pickVideoUrl(res?.data?.[engine.output]);
  if (!url) throw new Error('no video returned');
  return url;
}

export interface RouteOptions {
  engines: RouterEngine[];
  ticket: string;
  onProgress?: (p: RouterProgress) => void;
  connect?: Connect;
  api?: Pick<typeof videoRouterApi, 'complete' | 'route'>;
  /** Engine the visitor picked; it goes first, the rest stay as fallbacks. */
  preferred?: string;
  /** Skip the server fallback (tests). */
  serverFallback?: boolean;
}

/** Browser engines in order, then one server fallback with the same ticket. */
export async function routeVideo(ask: VideoAsk, opts: RouteOptions): Promise<RouterResult> {
  const api = opts.api || videoRouterApi;
  const usable = opts.engines.filter((e) => e.enabled);
  const first = opts.preferred ? usable.find((e) => e.id === opts.preferred) : undefined;
  const ordered = first ? [first, ...usable.filter((e) => e !== first)] : usable;
  if (ordered.length === 0) throw new VideoRouterFailure('VIDEO_NO_ENGINE', []);
  const attempts: Attempt[] = [];
  let lastFailure: Attempt | undefined;

  for (const engine of ordered.filter((e) => e.browser && e.spaceId)) {
    opts.onProgress?.({ phase: 'browser', engine: { id: engine.id, name: engine.name }, lastFailure });
    try {
      const url = await generateInBrowser(engine, ask, opts.connect);
      attempts.push({ engineId: engine.id, engineName: engine.name, code: 'ok', where: 'browser' });
      await api.complete(opts.ticket, engine.id).catch(() => undefined);
      return { url, engine: { id: engine.id, name: engine.name, licence: engine.licence }, attempts, where: 'browser' };
    } catch (error) {
      const code = classifyBrowserError(error);
      lastFailure = { engineId: engine.id, engineName: engine.name, code, where: 'browser' };
      attempts.push(lastFailure);
      if (code === 'refused') throw new VideoRouterFailure('VIDEO_REFUSED', attempts);
    }
  }

  if (opts.serverFallback === false) throw new VideoRouterFailure(attempts.every((a) => a.code === 'quota' || a.code === 'queue_full') ? 'VIDEO_QUOTA' : 'VIDEO_ALL_ENGINES_FAILED', attempts);
  opts.onProgress?.({ phase: 'server', lastFailure });
  try {
    const res = await api.route({ ...ask, ticket: opts.ticket, ...(first ? { engineId: first.id } : {}) });
    const server = res.attempts.map((a) => ({ ...a, where: 'server' as const }));
    return { url: res.video, engine: res.engine, attempts: [...attempts, ...server], where: 'server' };
  } catch (error) {
    const data = (error as { response?: { data?: { error?: { code?: string; details?: { attempts?: Array<Omit<Attempt, 'where'>> } } } } })?.response?.data?.error;
    const server = (data?.details?.attempts || []).map((a) => ({ ...a, where: 'server' as const }));
    throw new VideoRouterFailure(data?.code || 'VIDEO_ALL_ENGINES_FAILED', [...attempts, ...server]);
  }
}
