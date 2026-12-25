/**
 * SINA Video Router - engine registry.
 *
 * SINA does not run video models. Each engine in engines.json is a free hosted
 * Gradio API (a public Hugging Face Space, or our own Space on a collaborator's
 * account named by HF_VIDEO_SPACE). This module loads and validates the list,
 * applies the environment, enforces the licence rule and builds each engine's
 * call arguments from one shared request shape.
 *
 * Licence rule (owner, 2026-12-25): an engine whose licence does not allow
 * commercial use as-is ("no", or "registration" until the owner registers) is
 * always disabled, whatever engines.json or the environment says.
 *
 * Environment:
 *   VIDEO_ROUTER_ENABLED            master switch (default false)
 *   VIDEO_ROUTER_ENGINES            optional comma list: order (and subset) of engine ids
 *   VIDEO_ROUTER_DISABLED_ENGINES   optional comma list of engine ids to switch off
 *   HF_VIDEO_SPACE                  "owner/name" of our own Space (enables sina-own-space)
 *   HF_VIDEO_API                    endpoint name on that Space (default /generate)
 *   HF_VIDEO_SPACE_PRIVATE          "true": the Space is private, so only the server calls it
 *   HF_VIDEO_TOKEN                  optional Hugging Face token (server-side only, never sent to browsers);
 *                                   HF_TOKEN is used when it is not set
 */
import rawRegistry from './engines.json';

export type CommercialUse = 'yes' | 'conditional' | 'registration' | 'no';
export type VideoAspect = '16:9' | '9:16' | '1:1';

export interface VideoEngineLimits {
  maxSeconds: number;
  defaultSeconds: number;
  fixedSeconds?: number;
  maxSide: number;
  defaultWidth: number;
  defaultHeight: number;
  multipleOf: number;
  fps: number;
}

export interface VideoEngineDef {
  id: string;
  name: string;
  family: string;
  model: string;
  licence: { id: string; url: string; commercialUse: CommercialUse; note: string };
  endpoint: {
    type: 'hf-space' | 'hf-space-env';
    spaceId?: string;
    spaceEnv?: string;
    tokenEnv?: string;
    apiEnv?: string;
    api: string;
    args: unknown[];
    output: number;
  };
  limits: VideoEngineLimits;
  queueNote: string;
  enabled: boolean;
  priority?: 'first';
}

/** An engine after the environment and the licence rule were applied. */
export interface VideoEngine extends VideoEngineDef {
  spaceId: string | null;
  api: string;
  /** Why it is off (licence, env, missing Space), when it is off. */
  disabledReason?: 'licence' | 'config' | 'no_space' | 'env';
  /** A browser may call it directly with the visitor's own anonymous quota. */
  browser: boolean;
}

export interface VideoRequest {
  prompt: string;
  negativePrompt?: string;
  seconds?: number;
  aspect?: VideoAspect;
  seed?: number;
}

export const DEFAULT_NEGATIVE = 'worst quality, blurry, jittery, distorted, watermark, text, subtitles';
export const MAX_PROMPT_CHARS = 1000;
const SPACE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;
const ENGINE_ID = /^[a-z0-9][a-z0-9.-]{1,47}$/;
const API_NAME = /^\/?[A-Za-z0-9_]{1,64}$/;
const COMMERCIAL: readonly CommercialUse[] = ['yes', 'conditional', 'registration', 'no'];
const PLACEHOLDERS = new Set(['$prompt', '$negative', '$seconds', '$width', '$height', '$seed']);

export const isRouterEnabled = (env: NodeJS.ProcessEnv = process.env): boolean =>
  String(env.VIDEO_ROUTER_ENABLED || '').trim().toLowerCase() === 'true';

/** Commercial use is allowed without extra paperwork ("conditional" = revenue threshold, met by SINA today). */
export const licenceAllowsCommercialUse = (c: CommercialUse): boolean => c === 'yes' || c === 'conditional';

/** Throws on a malformed registry; used at load time and by the tests. */
export function validateRegistry(raw: unknown): VideoEngineDef[] {
  const engines = (raw as { engines?: unknown })?.engines;
  if (!Array.isArray(engines) || engines.length === 0) throw new Error('video registry: engines must be a non-empty list');
  const seen = new Set<string>();
  for (const e of engines as VideoEngineDef[]) {
    const where = `video registry: engine ${JSON.stringify(e?.id)}`;
    if (!e || typeof e.id !== 'string' || !ENGINE_ID.test(e.id)) throw new Error(`${where}: bad id`);
    if (seen.has(e.id)) throw new Error(`${where}: duplicate id`);
    seen.add(e.id);
    if (!e.name || !e.model || !e.queueNote) throw new Error(`${where}: name, model and queueNote are required`);
    if (!e.licence || !e.licence.id || !e.licence.url || !COMMERCIAL.includes(e.licence.commercialUse)) throw new Error(`${where}: licence id, url and commercialUse are required`);
    const ep = e.endpoint;
    if (!ep || (ep.type !== 'hf-space' && ep.type !== 'hf-space-env')) throw new Error(`${where}: endpoint.type must be hf-space or hf-space-env`);
    if (ep.type === 'hf-space' && !SPACE_ID.test(String(ep.spaceId || ''))) throw new Error(`${where}: endpoint.spaceId must be owner/name`);
    if (ep.type === 'hf-space-env' && !/^[A-Z][A-Z0-9_]{2,63}$/.test(String(ep.spaceEnv || ''))) throw new Error(`${where}: endpoint.spaceEnv must name an env var`);
    if (!API_NAME.test(String(ep.api || ''))) throw new Error(`${where}: endpoint.api is invalid`);
    if (!Array.isArray(ep.args) || !ep.args.some((a) => a === '$prompt')) throw new Error(`${where}: endpoint.args must include $prompt`);
    for (const a of ep.args) if (typeof a === 'string' && a.startsWith('$') && !PLACEHOLDERS.has(a)) throw new Error(`${where}: unknown placeholder ${a}`);
    if (!Number.isInteger(ep.output) || ep.output < 0) throw new Error(`${where}: endpoint.output must be an index`);
    const l = e.limits;
    if (!l || !(l.maxSeconds > 0) || !(l.defaultSeconds > 0) || !(l.maxSide >= 256) || !(l.multipleOf >= 1) || !(l.defaultWidth > 0) || !(l.defaultHeight > 0)) throw new Error(`${where}: limits are incomplete`);
    if (typeof e.enabled !== 'boolean') throw new Error(`${where}: enabled must be true or false`);
  }
  return engines as VideoEngineDef[];
}

const BASE: VideoEngineDef[] = validateRegistry(rawRegistry);

const list = (v: string | undefined): string[] => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

/** Every engine (enabled or not) in fallback order, with the environment applied. */
export function listEngines(env: NodeJS.ProcessEnv = process.env, defs: VideoEngineDef[] = BASE): VideoEngine[] {
  const disabled = new Set(list(env.VIDEO_ROUTER_DISABLED_ENGINES));
  const resolved = defs.map((d): VideoEngine => {
    let spaceId: string | null = d.endpoint.type === 'hf-space' ? String(d.endpoint.spaceId) : null;
    let api = d.endpoint.api;
    let privateSpace = false;
    if (d.endpoint.type === 'hf-space-env') {
      const v = String(env[d.endpoint.spaceEnv as string] || '').trim();
      spaceId = SPACE_ID.test(v) ? v : null;
      const apiOverride = d.endpoint.apiEnv ? String(env[d.endpoint.apiEnv] || '').trim() : '';
      if (apiOverride && API_NAME.test(apiOverride)) api = apiOverride;
      privateSpace = String(env.HF_VIDEO_SPACE_PRIVATE || '').trim().toLowerCase() === 'true';
    }
    api = api.startsWith('/') ? api : `/${api}`;
    let disabledReason: VideoEngine['disabledReason'];
    if (!licenceAllowsCommercialUse(d.licence.commercialUse)) disabledReason = 'licence';
    else if (!d.enabled) disabledReason = 'config';
    else if (!spaceId) disabledReason = 'no_space';
    else if (disabled.has(d.id)) disabledReason = 'env';
    return { ...d, spaceId, api, enabled: !disabledReason, disabledReason, browser: !disabledReason && !privateSpace };
  });
  const order = list(env.VIDEO_ROUTER_ENGINES);
  if (order.length) {
    const byId = new Map(resolved.map((e) => [e.id, e]));
    const picked = order.map((id) => byId.get(id)).filter((e): e is VideoEngine => Boolean(e));
    const rest = resolved.filter((e) => !order.includes(e.id)).map((e) => (e.enabled ? { ...e, enabled: false, browser: false, disabledReason: 'env' as const } : e));
    return [...picked, ...rest];
  }
  // Our own Space (priority "first") leads when it is configured.
  return [...resolved.filter((e) => e.priority === 'first'), ...resolved.filter((e) => e.priority !== 'first')];
}

export const enabledEngines = (env: NodeJS.ProcessEnv = process.env, defs?: VideoEngineDef[]): VideoEngine[] =>
  listEngines(env, defs).filter((e) => e.enabled);

/**
 * Engines to try, in order. A requested engine goes first; the rest follow as
 * fallbacks. An unknown or disabled requested engine is ignored.
 */
export function enginePlan(preferred: string | undefined, env: NodeJS.ProcessEnv = process.env, defs?: VideoEngineDef[]): VideoEngine[] {
  const engines = enabledEngines(env, defs);
  const first = preferred ? engines.find((e) => e.id === preferred) : undefined;
  return first ? [first, ...engines.filter((e) => e !== first)] : engines;
}

/**
 * The server token for an engine: our own Space's token env, else the shared HF_VIDEO_TOKEN,
 * else the host's general HF_TOKEN (the collaborator's quota). Never sent to a browser.
 */
export function serverTokenFor(engine: VideoEngine, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const name = engine.endpoint.tokenEnv || 'HF_VIDEO_TOKEN';
  const v = String(env[name] || env.HF_VIDEO_TOKEN || env.HF_TOKEN || '').trim();
  return v || undefined;
}

const roundTo = (n: number, m: number) => Math.max(m, Math.round(n / m) * m);

/** Width x height for an aspect, within the engine's limits (multiple of its grid). */
export function sizeFor(limits: VideoEngineLimits, aspect: VideoAspect = '16:9'): { width: number; height: number } {
  const long = Math.min(Math.max(limits.defaultWidth, limits.defaultHeight), limits.maxSide);
  const short = Math.min(Math.min(limits.defaultWidth, limits.defaultHeight), limits.maxSide);
  const m = limits.multipleOf;
  if (aspect === '9:16') return { width: roundTo(short, m), height: roundTo(long, m) };
  if (aspect === '1:1') return { width: roundTo(short, m), height: roundTo(short, m) };
  return { width: roundTo(long, m), height: roundTo(short, m) };
}

export function clampSeconds(limits: VideoEngineLimits, seconds: unknown): number {
  if (limits.fixedSeconds) return limits.fixedSeconds;
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return limits.defaultSeconds;
  return Math.min(limits.maxSeconds, Math.max(1, Math.round(n * 10) / 10));
}

export function cleanPrompt(prompt: unknown): string {
  return String(prompt ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').trim().slice(0, MAX_PROMPT_CHARS);
}

/** The positional data list for one engine call. */
export function buildArgs(engine: Pick<VideoEngineDef, 'endpoint' | 'limits'>, req: VideoRequest): unknown[] {
  const { width, height } = sizeFor(engine.limits, req.aspect);
  const values: Record<string, unknown> = {
    $prompt: cleanPrompt(req.prompt),
    $negative: cleanPrompt(req.negativePrompt) || DEFAULT_NEGATIVE,
    $seconds: clampSeconds(engine.limits, req.seconds),
    $width: width,
    $height: height,
    $seed: Number.isInteger(req.seed) && (req.seed as number) >= 0 ? req.seed : Math.floor(Math.random() * 2_147_483_647),
  };
  return engine.endpoint.args.map((a) => (typeof a === 'string' && PLACEHOLDERS.has(a) ? values[a] : a));
}

/** What a browser (or the public engine list) may see: no env names, no tokens. */
export function publicEngine(e: VideoEngine) {
  return {
    id: e.id,
    name: e.name,
    family: e.family,
    model: e.model,
    licence: e.licence,
    spaceId: e.browser ? e.spaceId : null,
    api: e.api,
    args: e.endpoint.args,
    output: e.endpoint.output,
    limits: e.limits,
    queueNote: e.queueNote,
    enabled: e.enabled,
    browser: e.browser,
    disabledReason: e.disabledReason ?? null,
  };
}
export type PublicVideoEngine = ReturnType<typeof publicEngine>;
