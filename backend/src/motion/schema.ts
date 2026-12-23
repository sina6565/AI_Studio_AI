/**
 * SINA AI STUDIO - Motion graphics: the scene spec (original SINA code).
 *
 * A motion video is described by a small, strict JSON spec. The LLM only ever
 * fills this data; it never writes HTML, CSS or JavaScript. SINA's own scene
 * templates (composer.ts) turn the spec into a HyperFrames composition.
 */
import { z } from 'zod';
import { MUSIC_MOODS } from '../game/media/music';

export const MOTION_ASPECTS = ['16:9', '9:16', '1:1'] as const;
export type MotionAspect = (typeof MOTION_ASPECTS)[number];

export const MOTION_THEMES = ['sina_gold', 'neon_blue', 'sunset', 'aurora', 'mono'] as const;
export type MotionTheme = (typeof MOTION_THEMES)[number];

export const MOTION_MUSIC_SOURCES = ['procedural', 'acestep', 'none'] as const;

export const MOTION_MIN_SECONDS = 4;
export const MOTION_MAX_SECONDS = 30;
export const SCENE_MIN_SECONDS = 1.5;
export const SCENE_MAX_SECONDS = 8;
export const MAX_SCENES = 8;

/** Single-line text: control characters removed, whitespace collapsed. */
const line = (max: number) => z.string()
  .transform((value) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(max));
const optionalLine = (max: number) => z.string()
  .transform((value) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim())
  .pipe(z.string().max(max))
  .optional();
const duration = z.number().min(SCENE_MIN_SECONDS).max(SCENE_MAX_SECONDS);

export const motionSceneSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('title'), title: line(60), subtitle: optionalLine(120), duration }).strict(),
  z.object({ kind: z.literal('kinetic'), words: z.array(line(24)).min(2).max(8), duration }).strict(),
  z.object({ kind: z.literal('stat'), value: line(12), label: line(60), duration }).strict(),
  z.object({ kind: z.literal('list'), heading: line(60), items: z.array(line(60)).min(2).max(4), duration }).strict(),
  z.object({ kind: z.literal('quote'), text: line(160), author: optionalLine(40), duration }).strict(),
  z.object({ kind: z.literal('logo'), text: line(40), tagline: optionalLine(80), duration }).strict(),
  z.object({ kind: z.literal('cta'), text: line(60), button: line(24), duration }).strict(),
]);
export type MotionScene = z.infer<typeof motionSceneSchema>;
export type MotionSceneKind = MotionScene['kind'];
export const MOTION_SCENE_KINDS: readonly MotionSceneKind[] = ['title', 'kinetic', 'stat', 'list', 'quote', 'logo', 'cta'];

export const motionSpecSchema = z.object({
  version: z.literal(1).default(1),
  aspect: z.enum(MOTION_ASPECTS).default('16:9'),
  locale: z.enum(['en', 'fa']).default('en'),
  theme: z.enum(MOTION_THEMES).default('sina_gold'),
  fps: z.union([z.literal(24), z.literal(30)]).default(30),
  music: z.object({
    source: z.enum(MOTION_MUSIC_SOURCES).default('procedural'),
    mood: z.enum(MUSIC_MOODS).default('calm'),
  }).strict().default({ source: 'procedural', mood: 'calm' }),
  scenes: z.array(motionSceneSchema).min(1).max(MAX_SCENES),
}).strict().superRefine((spec, ctx) => {
  const total = totalSeconds(spec.scenes);
  if (total < MOTION_MIN_SECONDS || total > MOTION_MAX_SECONDS) {
    ctx.addIssue({ code: 'custom', path: ['scenes'], message: `Total duration must be ${MOTION_MIN_SECONDS}-${MOTION_MAX_SECONDS} s (got ${total.toFixed(1)} s)` });
  }
});
export type MotionSpec = z.infer<typeof motionSpecSchema>;
export type MotionSpecInput = z.input<typeof motionSpecSchema>;

export function totalSeconds(scenes: ReadonlyArray<{ duration: number }>): number {
  return Math.round(scenes.reduce((sum, scene) => sum + scene.duration, 0) * 100) / 100;
}

export const ASPECT_SIZE: Record<MotionAspect, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
};

export interface ParsedSpec { ok: true; spec: MotionSpec }
export interface SpecErrors { ok: false; errors: string[] }

export function parseMotionSpec(value: unknown): ParsedSpec | SpecErrors {
  const parsed = motionSpecSchema.safeParse(value);
  if (parsed.success) return { ok: true, spec: parsed.data };
  return { ok: false, errors: parsed.error.issues.slice(0, 12).map((issue) => `${issue.path.join('.') || 'spec'}: ${issue.message}`) };
}
