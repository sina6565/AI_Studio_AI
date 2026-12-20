import { z } from 'zod';
import { SECTION_KINDS, SITE_TYPES, THEME_IDS } from './themes';

/**
 * Website Builder v2 contracts.
 *
 * A v2 job takes ONE natural-language prompt. An LLM turns it into a
 * validated site plan, then into React + TypeScript source files that are
 * built and verified in an isolated sandbox (see SandboxBuilder).
 */

export const WEBSITE_V2_ENGINE = 'website-builder-v2';

const briefSlug = z.string().trim().regex(/^[a-z][a-z0-9-]{0,29}$/);

/**
 * A place the user gave for the map section: an address label and, when they
 * pasted an OpenStreetMap link or typed coordinates, the point itself. We never
 * geocode (the public Nominatim API must not be built into site builders).
 */
export const siteLocationSchema = z.object({
  label: z.string().trim().min(1).max(160),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
}).strict().refine((value) => (value.lat === undefined) === (value.lon === undefined), { message: 'lat and lon go together' });

export type SiteLocation = z.infer<typeof siteLocationSchema>;

/** Structured choices from the step-by-step builder (idea → sections → style). All optional. */
export const websiteBriefSchema = z.object({
  siteType: z.enum(SITE_TYPES).optional(),
  /** Home page sections, in order. */
  sections: z.array(z.enum(SECTION_KINDS)).min(1).max(10).optional(),
  /** Extra page names (navigation labels) besides home. */
  pages: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
  theme: z.enum(THEME_IDS).optional(),
  fontStyle: z.enum(['sans', 'serif', 'rounded', 'mono']).optional(),
  /** Address (and optional coordinates) for map/contact sections. */
  location: siteLocationSchema.optional(),
}).strict();

export type WebsiteBrief = z.infer<typeof websiteBriefSchema>;

export const textEditSchema = z.object({
  from: z.string().trim().min(1).max(300),
  to: z.string().trim().max(300),
}).strict();

export const websiteV2InputSchema = z.object({
  prompt: z.string().trim().min(8).max(4000),
  language: z.enum(['en', 'fa', 'auto']).optional(),
  brief: websiteBriefSchema.optional(),
  /** When set, this job edits the completed v2 job with this id. */
  editOf: z.string().trim().min(1).max(64).optional(),
  instruction: z.string().trim().min(3).max(2000).optional(),
  /** Regenerate / edit one section only (with editOf + instruction). */
  focus: z.object({ pageId: briefSlug, sectionId: briefSlug.optional() }).strict().optional(),
  /** Deterministic inline text edits (with editOf); no model call. */
  textEdits: z.array(textEditSchema).min(1).max(30).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.editOf && !value.instruction && !value.textEdits) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['instruction'], message: 'An edit needs an instruction or text edits' });
  }
  if ((value.focus || value.textEdits) && !value.editOf) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['editOf'], message: 'focus and textEdits only apply to an edit' });
  }
});

export type WebsiteV2Input = z.infer<typeof websiteV2InputSchema>;

export function isWebsiteV2Input(input: unknown): input is WebsiteV2Input {
  return Boolean(input && typeof input === 'object' && typeof (input as any).prompt === 'string');
}

const hexColor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb colour');
const slug = z.string().trim().regex(/^[a-z][a-z0-9-]{0,29}$/, 'must be a lowercase slug');

export const sectionPlanSchema = z.object({
  id: slug,
  kind: z.string().trim().min(1).max(40),
  heading: z.string().trim().min(1).max(140),
  summary: z.string().trim().max(600).default(''),
  components: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
});

export const pagePlanSchema = z.object({
  id: slug,
  title: z.string().trim().min(1).max(60),
  path: z.string().trim().regex(/^\/([a-z0-9-]{1,30})?$/, 'must be "/" or "/slug"'),
  purpose: z.string().trim().max(400).default(''),
  sections: z.array(sectionPlanSchema).min(1).max(8),
});

export const sitePlanSchema = z.object({
  siteName: z.string().trim().min(1).max(70),
  tagline: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).default(''),
  language: z.enum(['en', 'fa']),
  palette: z.object({
    primary: hexColor,
    accent: hexColor,
    background: hexColor,
    surface: hexColor,
    text: hexColor,
  }),
  fontStyle: z.enum(['sans', 'serif', 'rounded', 'mono']).default('sans'),
  pages: z.array(pagePlanSchema).min(1).max(6),
  features: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  /** Theme id picked in the builder (fixes palette and type). */
  theme: z.string().trim().max(30).optional(),
  /** Map location from the brief (never invented by the model). */
  location: siteLocationSchema.optional(),
}).superRefine((plan, ctx) => {
  const ids = new Set<string>();
  const paths = new Set<string>();
  plan.pages.forEach((page, index) => {
    if (ids.has(page.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pages', index, 'id'], message: 'duplicate page id' });
    if (paths.has(page.path)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pages', index, 'path'], message: 'duplicate page path' });
    ids.add(page.id);
    paths.add(page.path);
  });
  if (plan.pages[0] && plan.pages[0].path !== '/') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pages', 0, 'path'], message: 'the first page must be the home page "/"' });
  }
});

export type SitePlan = z.infer<typeof sitePlanSchema>;
export type PagePlan = z.infer<typeof pagePlanSchema>;

export type SourceFiles = Record<string, string>;

/** Asynchronous text generator; the orchestrator binds it to the routed provider. */
export type TextGenerate = (request: {
  system: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}) => Promise<string>;

export type ProgressReport = (percentage: number, stage: string, details?: Record<string, unknown>) => Promise<void>;

/** An honest, non-retryable website build failure. */
export class WebsiteBuildError extends Error {
  readonly code: string;
  readonly retryable = false;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'WebsiteBuildError';
    this.code = code;
    this.details = details;
  }
}

export function pageComponentName(page: Pick<PagePlan, 'id'>): string {
  const pascal = page.id.split('-').filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
  return (pascal || 'Home') + 'Page';
}

export function pageFilePath(page: Pick<PagePlan, 'id'>): string {
  return 'src/pages/' + pageComponentName(page) + '.tsx';
}
