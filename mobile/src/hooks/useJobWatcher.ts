import { useEffect, useRef, useState } from 'react';
import api from '../services/api';
import type { Job, JobStatus } from '../types';

const TERMINAL: JobStatus[] = ['completed', 'failed', 'cancelled'];
export const JOB_POLL_MS = 2500;
/** Stop polling after this long; the job keeps running and stays in Jobs. */
export const JOB_POLL_LIMIT_MS = 10 * 60 * 1000;

export interface WatchedJob {
  status: JobStatus | 'unknown';
  percent: number;
  stage?: string;
  /** Output URL: a data: URL (image / audio) or an http(s) URL. */
  url?: string;
  format?: string;
  metadata?: Record<string, unknown>;
  error?: string;
  /** True once polling gave up (time limit) while the job was still running. */
  stale?: boolean;
}

/** Reads what the job document says, whatever version of the backend shaped it. */
export function readJob(job: Partial<Job> & Record<string, unknown>): WatchedJob {
  const progress = job.progress as Job['progress'];
  const percent = typeof progress === 'number' ? progress : Number(progress?.percentage ?? 0);
  const output = (job.output ?? {}) as { url?: string; format?: string; metadata?: Record<string, unknown> };
  const result = (job.result ?? {}) as { contentUrl?: string; format?: string; metadata?: Record<string, unknown> };
  const err = job.error as { message?: string } | undefined;
  return {
    status: (job.status as JobStatus) ?? 'unknown',
    percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
    stage: typeof progress === 'object' ? progress?.stage : undefined,
    url: output.url || result.contentUrl || undefined,
    format: output.format || result.format || undefined,
    metadata: output.metadata || result.metadata || undefined,
    error: err?.message,
  };
}

export function isTerminal(status: WatchedJob['status']): boolean {
  return TERMINAL.includes(status as JobStatus);
}

/**
 * Follows one queued job (GET /v1/jobs/:id) until it completes, fails or is
 * cancelled. Polling stops when the screen unmounts or the id changes.
 */
export function useJobWatcher(jobId: string | null | undefined): WatchedJob | null {
  // The state remembers which job it belongs to, so a new id starts clean without a sync reset.
  const [state, setState] = useState<{ id: string; job: WatchedJob } | null>(null);
  const started = useRef(0);

  useEffect(() => {
    if (!jobId) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    started.current = Date.now();

    const tick = async () => {
      try {
        const job = await api.getJobStatus(jobId);
        if (cancelled) return;
        const next = readJob(job as unknown as Partial<Job> & Record<string, unknown>);
        setState({ id: jobId, job: next });
        if (isTerminal(next.status)) return;
      } catch {
        // transient network error: keep the last state and try again
      }
      if (cancelled) return;
      if (Date.now() - started.current > JOB_POLL_LIMIT_MS) {
        setState((s) => (s && s.id === jobId ? { id: jobId, job: { ...s.job, stale: true } } : s));
        return;
      }
      timer = setTimeout(tick, JOB_POLL_MS);
    };
    timer = setTimeout(tick, 600);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId]);

  if (!jobId) return null;
  return state && state.id === jobId ? state.job : { status: 'queued', percent: 0 };
}
