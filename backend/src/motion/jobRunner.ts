/**
 * SINA AI STUDIO - motion graphics job (animation_generation with
 * input.mode = "motion_graphics"). Original SINA code.
 *
 * prompt -> spec (planner) -> composition (SINA scene templates)
 *        -> HyperFrames render -> soundtrack mix -> MP4 on disk.
 * Off unless MOTION_GRAPHICS_ENABLED=true and the render tools are installed.
 */
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import config from '../config';
import { IProvider } from '../providers/interfaces/IProvider';
import { AppError, ValidationError } from '../types/errors';
import { composeMotionHtml } from './composer';
import { PlanResult, TextGenerate, planMotionSpec } from './planner';
import { MotionConfig, checkMotionTools, motionConfigFromEnv, renderMotion, HYPERFRAMES_PINNED_VERSION } from './renderer';
import { buildSoundtrack } from './soundtrack';
import { MOTION_ASPECTS, MOTION_MUSIC_SOURCES, MOTION_THEMES, MotionSpec, parseMotionSpec } from './schema';

export const MOTION_ENGINE = 'motion-graphics';
export const MOTION_PROVIDER = 'hyperframes-motion';
export const MOTION_MODE = 'motion_graphics';
export const MOTION_DOWNLOAD_TTL_SECONDS = 3600;
const AUDIENCE = 'motion-download';
const JOB_ID = /^[A-Za-z0-9-]{1,64}$/;

export const motionInputSchema = z.object({
  mode: z.literal(MOTION_MODE),
  prompt: z.string().trim().min(1).max(2000).optional(),
  /** A ready spec (skips the planner); still validated. */
  spec: z.unknown().optional(),
  aspect: z.enum(MOTION_ASPECTS).optional(),
  locale: z.enum(['en', 'fa']).optional(),
  theme: z.enum(MOTION_THEMES).optional(),
  durationSec: z.number().int().min(4).max(30).optional(),
  music: z.enum(MOTION_MUSIC_SOURCES).optional(),
}).strict().refine((value) => Boolean(value.prompt || value.spec), { message: 'prompt or spec is required' });
export type MotionJobInput = z.infer<typeof motionInputSchema>;

export function isMotionInput(input: unknown): boolean {
  return Boolean(input && typeof input === 'object' && (input as any).mode === MOTION_MODE);
}

export function parseMotionInput(input: unknown): MotionJobInput {
  const parsed = motionInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(
      `Invalid motion graphics input: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`,
      { errors: parsed.error.issues },
    );
  }
  return parsed.data;
}

export function assertMotionEnabled(cfg: MotionConfig = motionConfigFromEnv()): void {
  if (!cfg.enabled) throw new AppError('MOTION_DISABLED', 'Motion graphics is not enabled on this server yet', 503);
}

/** Picks the text route: the Provider Pool when present, else any provider that writes text. */
export function textGeneratorFrom(providers: IProvider[]): TextGenerate | null {
  const provider = providers.find((p) => p.name === 'provider-pool' && typeof p.generateText === 'function')
    || providers.find((p) => p.capabilities.includes('text_generation') && typeof p.generateText === 'function');
  if (!provider) return null;
  return async ({ system, prompt, temperature, maxOutputTokens }) => {
    const out = await provider.generateText!({ prompt, systemInstruction: system, temperature, maxOutputTokens, taskType: 'motion_graphics' });
    return String(out.text ?? '');
  };
}

export async function planFromInput(input: MotionJobInput, generate: TextGenerate | null): Promise<PlanResult> {
  if (input.spec !== undefined) {
    const parsed = parseMotionSpec(input.spec);
    if (!parsed.ok) throw new ValidationError(`Invalid motion spec: ${parsed.errors.join('; ')}`, { errors: parsed.errors });
    return { spec: parsed.spec, planner: 'llm', attempts: 0, errors: [] };
  }
  return planMotionSpec({
    prompt: input.prompt!,
    aspect: input.aspect,
    locale: input.locale,
    theme: input.theme,
    durationSec: input.durationSec,
    musicSource: input.music,
    generate,
  });
}

// ---------- storage ----------
export function motionStorageRoot(cfg: MotionConfig = motionConfigFromEnv()): string {
  return cfg.storageDir;
}

export function motionVideoPath(jobId: string, cfg: MotionConfig = motionConfigFromEnv()): string {
  if (!JOB_ID.test(jobId)) throw new Error('Invalid motion job id');
  const root = motionStorageRoot(cfg);
  const resolved = path.resolve(root, jobId, 'video.mp4');
  if (!resolved.startsWith(root + path.sep)) throw new Error('Motion path escapes the storage root');
  return resolved;
}

export function isValidMotionJobId(jobId: string): boolean {
  return JOB_ID.test(jobId);
}

export function motionApiBase(): string {
  return `${config.apiPrefix}/${config.apiVersion}/motion`;
}

export function signMotionToken(jobId: string, userId: string, ttlSeconds = MOTION_DOWNLOAD_TTL_SECONDS): string {
  return jwt.sign({ jobId, sub: userId }, config.jwt.secret, { audience: AUDIENCE, expiresIn: ttlSeconds });
}

export function verifyMotionToken(token: string, jobId: string): boolean {
  try {
    const decoded = jwt.verify(token, config.jwt.secret, { audience: AUDIENCE, algorithms: ['HS256'] }) as jwt.JwtPayload;
    return decoded.jobId === jobId;
  } catch {
    return false;
  }
}

// ---------- job ----------
export interface RunMotionJobArgs {
  jobId: string;
  userId: string;
  input: Record<string, any>;
  providers: IProvider[];
  report: (percentage: number, stage: string) => Promise<void>;
  cfg?: MotionConfig;
}

export interface MotionJobOutput { id: string; url: string; format: string; size: number; duration: number; metadata: Record<string, unknown> }

export async function runMotionJob(args: RunMotionJobArgs): Promise<MotionJobOutput> {
  const cfg = args.cfg || motionConfigFromEnv();
  assertMotionEnabled(cfg);
  const input = parseMotionInput(args.input);
  const tools = await checkMotionTools(cfg);
  if (!tools.hyperframes || !tools.ffmpeg) {
    throw new AppError('MOTION_RENDERER_UNAVAILABLE', `Motion renderer is not installed on this server (hyperframes: ${tools.hyperframes}, ffmpeg: ${tools.ffmpeg})`, 503);
  }
  await args.report(25, 'planning_scenes');
  const plan = await planFromInput(input, textGeneratorFrom(args.providers));
  const spec: MotionSpec = plan.spec;
  await args.report(40, 'composing');
  const composition = composeMotionHtml(spec, { seed: args.jobId });
  await args.report(50, 'scoring_music');
  const soundtrack = await buildSoundtrack(spec, { seed: args.jobId, providers: args.providers });
  await args.report(60, 'rendering_video');
  const outFile = motionVideoPath(args.jobId, cfg);
  const result = await renderMotion({ composition, soundtrack: soundtrack ? { data: soundtrack.data, ext: soundtrack.ext } : null, outFile, cfg });
  fs.writeFileSync(path.join(path.dirname(outFile), 'spec.json'), JSON.stringify(spec, null, 2));
  await args.report(95, 'stored');
  return {
    id: args.jobId,
    url: `${motionApiBase()}/${args.jobId}/video.mp4`,
    format: 'video/mp4',
    size: result.size,
    duration: composition.durationSec,
    metadata: {
      engine: MOTION_ENGINE,
      provider: MOTION_PROVIDER,
      renderer: `hyperframes ${tools.hyperframesVersion || HYPERFRAMES_PINNED_VERSION} (Apache-2.0)`,
      planner: plan.planner,
      plannerAttempts: plan.attempts,
      ...(plan.errors.length ? { plannerErrors: plan.errors.slice(0, 3) } : {}),
      spec,
      width: composition.width,
      height: composition.height,
      fps: composition.fps,
      music: soundtrack ? { source: soundtrack.source, license: soundtrack.license, ...(soundtrack.fallbackReason ? { fallbackReason: soundtrack.fallbackReason } : {}) } : { source: 'none' },
      renderMs: result.renderMs,
    },
  };
}
