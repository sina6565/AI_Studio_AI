/**
 * Shared job plumbing for the VIDEO, AUDIO, CHARACTER and 3D worlds: queue a
 * job on the real backend, poll it, read the media it produced, and tell a
 * missing model/provider apart from an ordinary failure, so the UI can show
 * an honest "needs a provider" state instead of a fake result.
 */
import apiClient from '../../services/api';
import type { Job } from '../../types';

export type StudioFailureKind = 'provider' | 'failed' | 'timeout';

export class StudioJobError extends Error {
  readonly kind: StudioFailureKind;
  readonly code?: string;
  constructor(kind: StudioFailureKind, message: string, code?: string) {
    super(message);
    this.kind = kind;
    this.code = code;
  }
}

/** Error codes the backend uses when no model/engine can run a capability. */
const PROVIDER_CODES = new Set([
  'NO_PROVIDERS', 'PROVIDER_NOT_FOUND', 'TTS_UNAVAILABLE', 'CAPABILITY_NOT_SUPPORTED',
  'UE5_WORKER_NOT_CONFIGURED', 'GPU_WORKER_DISABLED', 'GPU_WORKER_UNAVAILABLE', 'GAME_ENGINE_UNAVAILABLE',
]);
const PROVIDER_MESSAGE = /no provider available|provider not found|no (ai )?providers? (are|is) (currently )?available|no text-to-speech provider|not (enabled|configured) on this server|gpu worker/i;

interface ErrorLike {
  message?: string;
  code?: string;
  kind?: string;
  response?: { status?: number; data?: { error?: { code?: string; message?: string } } };
}

/** True when the error means "this server has no model for that yet". */
export function isProviderMissing(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrorLike;
  if (e.kind === 'provider') return true;
  const code = e.response?.data?.error?.code || e.code;
  if (code && PROVIDER_CODES.has(code)) return true;
  const message = e.response?.data?.error?.message || e.message || '';
  if (PROVIDER_MESSAGE.test(message)) return true;
  return e.response?.status === 503;
}

/** The readable message of an API/axios/job error. */
export function errorMessage(err: unknown, fallback: string): string {
  if (!err || typeof err !== 'object') return fallback;
  const e = err as ErrorLike;
  return e.response?.data?.error?.message || e.message || fallback;
}

/** Where a finished job's media lives (data URL or server path). */
export function mediaUrlOf(job: Pick<Job, 'output' | 'result'> | null | undefined): string {
  if (!job) return '';
  const output = job.output || {};
  const metadata = (job.result?.metadata || output.metadata || {}) as Record<string, unknown>;
  const url = job.result?.contentUrl || output.url || output.contentUrl
    || metadata.image_url || metadata.video_url || metadata.audio_url || '';
  return typeof url === 'string' ? url : '';
}

/** Server paths are relative to the API host; data URLs and absolute links pass through. */
export function playableUrl(url: string): string {
  if (!url || /^(data:|blob:|https?:)/i.test(url)) return url;
  return apiClient.resolveServerPath(url);
}

export interface RunJobOptions {
  onStatus?: (job: Job) => void;
  /** Stop waiting after this long (ms). */
  deadlineMs?: number;
  pollMs?: number;
  isCancelled?: () => boolean;
  /** Creates the job; defaults to POST /v1/jobs. */
  create?: () => Promise<{ success: boolean; data?: Job & { jobId?: string }; error?: { code: string; message: string } }>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Queues one job and resolves with it once it completes; throws StudioJobError otherwise. */
export async function runStudioJob(type: string, input: Record<string, unknown>, options: RunJobOptions = {}): Promise<Job> {
  const { onStatus, deadlineMs = 5 * 60 * 1000, pollMs = 2000, isCancelled } = options;
  let created;
  try {
    created = options.create ? await options.create() : await apiClient.createJob({ type, input });
  } catch (err) {
    if (isProviderMissing(err)) throw new StudioJobError('provider', errorMessage(err, ''), (err as ErrorLike).response?.data?.error?.code);
    // Keep the server's code (e.g. AD_REQUIRED, PLUS_REQUIRED) so callers can explain it.
    throw new StudioJobError('failed', errorMessage(err, ''), (err as ErrorLike).response?.data?.error?.code);
  }
  const first = created?.data as (Job & { jobId?: string }) | undefined;
  const jobId = first?.jobId || first?.id;
  if (!created?.success || !jobId) {
    const code = created?.error?.code;
    if (code && PROVIDER_CODES.has(code)) throw new StudioJobError('provider', created?.error?.message || '', code);
    throw new StudioJobError('failed', created?.error?.message || '');
  }
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    await wait(pollMs);
    if (isCancelled?.()) throw new StudioJobError('failed', 'cancelled');
    const polled = await apiClient.getJobStatus(jobId);
    const job = polled.data;
    if (!polled.success || !job) throw new StudioJobError('failed', polled.error?.message || '');
    onStatus?.(job);
    if (job.status === 'completed') return job;
    if (job.status === 'failed' || job.status === 'cancelled') {
      if (isProviderMissing({ code: job.error?.code, message: job.error?.message })) {
        throw new StudioJobError('provider', job.error?.message || '', job.error?.code);
      }
      throw new StudioJobError('failed', job.error?.message || job.status, job.error?.code);
    }
  }
  throw new StudioJobError('timeout', '');
}

/** A safe file name from free text (keeps Persian letters). */
export function fileSlug(text: string, fallback = 'sina'): string {
  const slug = text.trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || fallback;
}
