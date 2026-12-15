import type { Job } from '../../types';

/**
 * Build stages shown live on the dashboard and in the builders. Backend stage
 * ids (job.progress.stage) map to a step index so a timeline can light up.
 */
export const WEBSITE_STEPS = ['queued', 'planning', 'designing', 'generating', 'building', 'packaging'] as const;
export type WebsiteStep = typeof WEBSITE_STEPS[number];

const STAGE_TO_STEP: Record<string, WebsiteStep> = {
  queued: 'queued',
  planning: 'planning',
  planning_edit: 'planning',
  regenerating_section: 'generating',
  applying_text_edits: 'generating',
  planned: 'designing',
  designing: 'designing',
  generating_layout: 'designing',
  generating_page: 'generating',
  applying_edit: 'generating',
  building: 'building',
  rebuilding: 'building',
  repairing: 'building',
  building_template_fallback: 'building',
  packaging: 'packaging',
};

export function isActive(job: Pick<Job, 'status'>): boolean {
  return job.status === 'pending' || job.status === 'queued' || job.status === 'processing';
}

export function stepOf(job: Pick<Job, 'status' | 'progress'>): WebsiteStep {
  if (job.status === 'pending' || job.status === 'queued') return 'queued';
  if (job.status === 'completed') return 'packaging';
  return STAGE_TO_STEP[job.progress?.stage || ''] || 'planning';
}

export function stepIndex(job: Pick<Job, 'status' | 'progress'>): number {
  return WEBSITE_STEPS.indexOf(stepOf(job));
}

/** i18n key (under `stages.`) for the most specific label of a job's current stage. */
export function stageKey(job: Pick<Job, 'status' | 'progress'>): string {
  if (job.status === 'completed') return 'stages.completed';
  if (job.status === 'failed') return 'stages.failed';
  if (job.status === 'cancelled') return 'stages.cancelled';
  if (job.status === 'pending' || job.status === 'queued') return 'stages.queued';
  const stage = job.progress?.stage || '';
  return /^[a-z_]{2,40}$/.test(stage) ? `stages.${stage}` : 'stages.processing';
}

export function percentOf(job: Pick<Job, 'status' | 'progress'>): number {
  if (job.status === 'completed') return 100;
  const value = Number(job.progress?.percentage || 0);
  return Math.max(job.status === 'processing' ? 4 : 0, Math.min(99, Math.round(value)));
}

/** Short human title of a job from its input. */
export function jobTitle(job: Pick<Job, 'input' | 'output' | 'result'>): string {
  const meta = job.result?.metadata || job.output?.metadata || {};
  const name = meta.plan?.siteName || meta.title || job.input?.title || job.input?.name;
  const text = String(name || job.input?.instruction || job.input?.prompt || job.input?.description || '').replace(/\s+/g, ' ').trim();
  return text.length > 70 ? `${text.slice(0, 67)}…` : text;
}

export type JobKind = 'web' | 'game' | 'image' | 'audio' | 'video' | 'other';
export function jobKind(job: Pick<Job, 'type'>): JobKind {
  const type = String(job.type || '');
  if (type.startsWith('website')) return 'web';
  if (type.startsWith('game')) return 'game';
  if (type.includes('image')) return 'image';
  if (type.includes('audio') || type.includes('speech') || type.includes('tts')) return 'audio';
  if (type.includes('video')) return 'video';
  return 'other';
}

/** Where a click on a job goes. */
export function jobHref(job: Pick<Job, 'id' | 'type' | 'status' | 'output' | 'result'>): string {
  const kind = jobKind(job);
  if (job.status === 'completed' && kind === 'web') return `/website-builder?job=${encodeURIComponent(job.id)}`;
  if (job.status === 'completed' && kind === 'game') return `/play/${encodeURIComponent(job.id)}`;
  return '/jobs';
}
