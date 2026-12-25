/**
 * SINA Video Router - server-side fallback.
 *
 * The normal path runs in the visitor's browser (@gradio/client, the visitor's
 * own anonymous Hugging Face quota). This module is the fallback behind
 * POST /api/v1/video/route: it walks the enabled engines in order, skips a
 * Space whose Hugging Face runtime says it is down, and moves to the next
 * engine on quota, queue-full, asleep, timeout or any other engine error.
 * A safety refusal or invalid input stops the walk (another engine is not a way
 * around a refusal). Calls use HF_VIDEO_TOKEN when it is set (the collaborator's
 * quota); the token never leaves the server and is never logged.
 */
import { GradioSpaceClient, HfSpaceError, classifySpaceError } from '../providers/hfSpaces/GradioSpaceClient';
import { VideoEngine, VideoRequest, buildArgs, enginePlan, serverTokenFor } from './registry';

export type AttemptCode =
  | 'ok' | 'quota' | 'queue_full' | 'unavailable' | 'timeout' | 'refused' | 'bad_output' | 'error' | 'skipped_down';

export interface VideoAttempt { engineId: string; engineName: string; code: AttemptCode; message?: string; ms: number }

export interface VideoRouteResult {
  engine: { id: string; name: string; licence: VideoEngine['licence']; spaceId: string | null };
  attempts: VideoAttempt[];
  bytes: Buffer;
  contentType: string;
}

export class VideoRouterError extends Error {
  constructor(public readonly code: string, message: string, public readonly statusCode: number, public readonly attempts: VideoAttempt[] = []) {
    super(message);
    this.name = 'VideoRouterError';
  }
}

/** Codes after which the next engine is tried. */
const FALLBACK: ReadonlySet<AttemptCode> = new Set(['quota', 'queue_full', 'unavailable', 'timeout', 'bad_output', 'error', 'skipped_down']);
export const shouldFallback = (code: AttemptCode): boolean => FALLBACK.has(code);

/** Maps any engine error (Gradio, network, ours) to one attempt code. */
export function classifyVideoError(error: unknown): AttemptCode {
  const e = error as { code?: string; message?: string } | undefined;
  const text = String(e?.message || error || '').toLowerCase();
  if (/queue (is )?full|too many (requests|users) in (the )?queue/.test(text)) return 'queue_full';
  const code = e?.code || classifySpaceError(text).code;
  switch (code) {
    case 'HF_SPACE_QUOTA': return 'quota';
    case 'HF_SPACE_UNAVAILABLE':
    case 'HF_SPACE_UNREACHABLE': return 'unavailable';
    case 'HF_SPACE_TIMEOUT': return 'timeout';
    case 'HF_SPACE_REFUSED': return 'refused';
    case 'HF_SPACE_BAD_RESPONSE':
    case 'HF_SPACE_TOO_LARGE':
    case 'VIDEO_NO_FILE': return 'bad_output';
    default:
      if (/429|rate.?limit/.test(text)) return 'quota';
      return 'error';
  }
}

/** Hugging Face runtime stages in which a call cannot succeed (SLEEPING wakes up on a call). */
const DOWN_STAGES = new Set(['PAUSED', 'STOPPED', 'RUNTIME_ERROR', 'BUILD_ERROR', 'CONFIG_ERROR', 'NO_APP_FILE', 'DELETING']);
export const isStageDown = (stage: string | null | undefined): boolean => Boolean(stage && DOWN_STAGES.has(stage));

export type HealthFn = (engine: VideoEngine) => Promise<string | null>;
const healthCache = new Map<string, { stage: string | null; at: number }>();
const HEALTH_TTL_MS = 2 * 60 * 1000;

/** The Space's runtime stage from the public Hub API (cached 2 min); null when unknown. */
export function hubHealth(fetchImpl: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): HealthFn {
  return async (engine) => {
    if (!engine.spaceId) return null;
    const hit = healthCache.get(engine.spaceId);
    if (hit && Date.now() - hit.at < HEALTH_TTL_MS) return hit.stage;
    let stage: string | null = null;
    try {
      const token = engine.endpoint.type === 'hf-space-env' ? serverTokenFor(engine, env) : undefined;
      const res = await fetchImpl(`https://huggingface.co/api/spaces/${engine.spaceId}`, {
        headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (res.ok) {
        const body = (await res.json()) as { runtime?: { stage?: string } };
        stage = typeof body?.runtime?.stage === 'string' ? body.runtime.stage : null;
      } else if (res.status === 404) stage = 'NOT_FOUND';
    } catch {
      stage = null;
    }
    healthCache.set(engine.spaceId, { stage, at: Date.now() });
    return stage;
  };
}
export const clearHealthCache = (): void => healthCache.clear();

export interface VideoCallClient {
  predict(api: string, data: unknown[], signal?: AbortSignal): Promise<unknown[]>;
  download(file: unknown, maxBytes?: number, signal?: AbortSignal): Promise<{ bytes: Buffer; contentType: string }>;
}
export type ClientFactory = (engine: VideoEngine, token: string | undefined, timeoutMs: number) => VideoCallClient;

export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

const gradioFactory: ClientFactory = (engine, token, timeoutMs) =>
  new GradioSpaceClient({ spaceId: String(engine.spaceId), token, timeoutMs, maxBytes: MAX_VIDEO_BYTES });

/** The video file inside one output entry: a FileData, or a gr.Video {video, subtitles} pair. */
export function pickVideoFile(output: unknown): { path?: string; url?: string } | null {
  if (!output || typeof output !== 'object') return typeof output === 'string' && output ? { path: output } : null;
  const o = output as Record<string, unknown>;
  if (o.video && typeof o.video === 'object') return pickVideoFile(o.video);
  if (typeof o.path === 'string' || typeof o.url === 'string') return { path: o.path as string | undefined, url: o.url as string | undefined };
  return null;
}

function sniffVideo(bytes: Buffer, fallback: string): string {
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp') return 'video/mp4';
  if (bytes.length >= 4 && bytes.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  if (bytes.length >= 6 && bytes.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  return /^video\//.test(fallback) ? fallback : 'video/mp4';
}

export interface RouteOptions {
  env?: NodeJS.ProcessEnv;
  clientFactory?: ClientFactory;
  health?: HealthFn | null;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function routeVideo(req: VideoRequest & { engineId?: string }, opts: RouteOptions = {}): Promise<VideoRouteResult> {
  const env = opts.env || process.env;
  const plan = enginePlan(req.engineId, env);
  if (plan.length === 0) throw new VideoRouterError('VIDEO_NO_ENGINE', 'No video engine is enabled', 503);
  const factory = opts.clientFactory || gradioFactory;
  const health = opts.health === undefined ? hubHealth(fetch, env) : opts.health;
  const timeoutMs = opts.timeoutMs ?? Math.min(Math.max(Number(env.VIDEO_ROUTER_SERVER_TIMEOUT_MS) || 240000, 10000), 600000);
  const attempts: VideoAttempt[] = [];

  for (const engine of plan) {
    const started = Date.now();
    const record = (code: AttemptCode, message?: string) =>
      attempts.push({ engineId: engine.id, engineName: engine.name, code, message: message?.slice(0, 200), ms: Date.now() - started });
    if (opts.signal?.aborted) break;
    if (health) {
      const stage = await health(engine);
      if (isStageDown(stage) || stage === 'NOT_FOUND') { record('skipped_down', `Space stage ${stage}`); continue; }
    }
    try {
      const client = factory(engine, serverTokenFor(engine, env), timeoutMs);
      const out = await client.predict(engine.api, buildArgs(engine, req), opts.signal);
      const file = pickVideoFile(out?.[engine.endpoint.output]);
      if (!file?.path) throw new HfSpaceError('VIDEO_NO_FILE', 'Engine returned no video file');
      const { bytes, contentType } = await client.download(file, MAX_VIDEO_BYTES, opts.signal);
      if (!bytes?.length) throw new HfSpaceError('VIDEO_NO_FILE', 'Engine returned an empty file');
      record('ok');
      return {
        engine: { id: engine.id, name: engine.name, licence: engine.licence, spaceId: engine.spaceId },
        attempts,
        bytes,
        contentType: sniffVideo(bytes, contentType),
      };
    } catch (error) {
      const code = classifyVideoError(error);
      record(code, error instanceof Error ? error.message : String(error));
      if (!shouldFallback(code)) {
        throw new VideoRouterError('VIDEO_REFUSED', 'The video engine refused this prompt', 400, attempts);
      }
    }
  }
  const allQuota = attempts.length > 0 && attempts.every((a) => a.code === 'quota' || a.code === 'queue_full' || a.code === 'skipped_down');
  throw new VideoRouterError(
    allQuota ? 'VIDEO_QUOTA' : 'VIDEO_ALL_ENGINES_FAILED',
    allQuota ? 'Every video engine is busy or out of free quota right now' : 'No video engine could make this video right now',
    allQuota ? 429 : 503,
    attempts,
  );
}
