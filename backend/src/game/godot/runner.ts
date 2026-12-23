/**
 * game_build job with a one-line prompt.
 *
 * Godot path (binary + web template present): GodotGameBuilder → playable web
 * build served under the preview route. Otherwise the caller keeps the
 * existing scene-viewer game builder as the fallback (see Orchestrator).
 */
import crypto from 'crypto';
import { IProvider } from '../../providers/interfaces/IProvider';
import { Router } from '../../routing/Router';
import { getEngineLayer, EngineLayer } from '../../engine';
import { GameSpec } from '../types';
import { gamePreviewBasePath } from './artifacts';
import { GODOT_GAME_ENGINE, GodotBuildError, GodotGameBuilder, TextGenerate, BuildReport } from './GodotGameBuilder';
import { GamePlan, GamePromptInput, gamePlanSchema, gamePromptInputSchema, heuristicPlan } from './gamePlan';
import { DEFAULT_MEDIA_SPEC, GameMediaSpec, gameMediaSpecSchema } from '../media';
import { applyMediaEdits, parseMediaEdits } from '../media/mediaEdits';
import { EDIT_SYSTEM_PROMPT, EditResult, applyEdits, applyModelPatch, editUserPrompt, gameEditInputSchema, parseEditPrompt } from './editPlan';
import { promptMatchForEdit } from './buildScore';
import { extractJson } from '../../website/v2/llmJson';
import { AgentModel, createAgentModel } from './agent/model';

/**
 * GODOT_AGENT_LOOP: the model drives SINA's agent tools (inspect/set plan,
 * add/remove entities, assertions, test_run, diagnostics, scene metadata) in
 * a bounded loop before the deterministic pipeline. 'true'/'on'/'1' or
 * 'false'/'off'/'0'; unset = GODOT_AGENT_LOOP_DEFAULT.
 */
export const GODOT_AGENT_LOOP_DEFAULT = true;
export function godotAgentLoopEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = String(env.GODOT_AGENT_LOOP ?? '').trim().toLowerCase();
  if (['true', 'on', '1', 'yes'].includes(value)) return true;
  if (['false', 'off', '0', 'no'].includes(value)) return false;
  return GODOT_AGENT_LOOP_DEFAULT;
}

/** Agent model over the routed text provider (native tools when it has them, JSON actions otherwise). */
export async function resolveAgentModel(providers: IProvider[], router: Router): Promise<AgentModel | undefined> {
  const textProviders = providers.filter((p) => p.capabilities.includes('text_generation') && (typeof p.generateText === 'function' || typeof p.chatWithTools === 'function'));
  if (!textProviders.length) return undefined;
  try {
    const decision = await router.route('text_generation', textProviders, { jobType: 'game_build' as any, capabilities: ['text_generation' as any] });
    const provider = textProviders.find((p) => p.name === decision.providerName) || textProviders[0];
    return createAgentModel(provider, { taskType: 'game_build', forceJson: process.env.GODOT_AGENT_JSON_ONLY === 'true' }) || undefined;
  } catch {
    return undefined;
  }
}

let healthCache: { ok: boolean; at: number } | null = null;

/** True when this host can build Godot web games right now (cached for a minute). */
export async function godotGameBuilderAvailable(layer: EngineLayer = getEngineLayer()): Promise<boolean> {
  if (!layer.godotWebReady) return false;
  if (healthCache && Date.now() - healthCache.at < 60000) return healthCache.ok;
  const health = await layer.godot.health();
  healthCache = { ok: health.ok, at: Date.now() };
  return health.ok;
}

export function resetGodotAvailabilityCache(): void {
  healthCache = null;
}

async function resolveTextGenerator(providers: IProvider[], router: Router): Promise<{ fn: TextGenerate; provider: string } | undefined> {
  const textProviders = providers.filter((p) => p.capabilities.includes('text_generation') && typeof p.generateText === 'function');
  if (!textProviders.length) return undefined;
  try {
    const decision = await router.route('text_generation', textProviders, { jobType: 'game_build' as any, capabilities: ['text_generation' as any] });
    const provider = textProviders.find((p) => p.name === decision.providerName) || textProviders[0];
    return {
      provider: provider.name,
      fn: async ({ system, prompt, temperature, maxOutputTokens }) => {
        const output = await provider.generateText!({ prompt, systemInstruction: system, temperature, maxOutputTokens, taskType: 'game_build' });
        return String(output.text ?? '');
      },
    };
  } catch {
    return undefined;
  }
}

/** Fallback spec for the scene-viewer builder when Godot is not installed. */
export function promptToGameSpec(input: { prompt: string }): GameSpec {
  const plan = heuristicPlan(input.prompt);
  return {
    title: plan.title,
    description: input.prompt.slice(0, 4000),
    genre: 'adventure',
    artStyle: 'stylised 3D',
    scenes: [{ id: 'scene-1', name: plan.title.slice(0, 120), description: input.prompt.slice(0, 2000) }],
  };
}

export interface GodotJobOutput {
  id: string;
  url: string;
  format: string;
  size: number;
  metadata: Record<string, any>;
}

export async function runGodotGameJob(args: {
  jobId: string;
  userId: string;
  input: unknown;
  providers: IProvider[];
  router: Router;
  report: BuildReport;
  layer?: EngineLayer;
}): Promise<GodotJobOutput> {
  const parsed = gamePromptInputSchema.safeParse(args.input);
  if (!parsed.success) throw new GodotBuildError('GAME_INPUT_INVALID', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const input: GamePromptInput = parsed.data;
  const layer = args.layer || getEngineLayer();
  const generate = await resolveTextGenerator(args.providers, args.router);
  const agentModel = godotAgentLoopEnabled() ? await resolveAgentModel(args.providers, args.router) : undefined;
  const builder = new GodotGameBuilder(layer);
  const result = await builder.build({
    jobId: args.jobId, userId: args.userId, input, generate, report: args.report,
    ...(agentModel ? { agent: { model: agentModel } } : {}),
  });
  return godotJobOutput(args.jobId, input.prompt, result, { number: 1, rootJobId: args.jobId });
}

export interface GameVersionInfo {
  number: number;
  rootJobId: string;
  parentJobId?: string;
  editPrompt?: string;
  edits?: { source: 'keywords' | 'model'; applied: string[]; ignored: Array<{ op: string; reason: string }> };
}

function godotJobOutput(jobId: string, prompt: string, result: Awaited<ReturnType<GodotGameBuilder['build']>>, version: GameVersionInfo): GodotJobOutput {
  const { verify, ...exportInfo } = result.export as any;
  return {
    id: jobId,
    url: '',
    format: 'text/html',
    size: Number(exportInfo.sizeBytes || 0),
    metadata: {
      engine: GODOT_GAME_ENGINE,
      engineVersion: result.engineVersion,
      prompt,
      language: result.language,
      title: result.plan.title,
      genre: result.plan.genre,
      plan: result.plan,
      media: result.media,
      layout: result.layout,
      planSource: result.planSource,
      planProvider: result.planProvider,
      preview: { basePath: gamePreviewBasePath(jobId), urlEndpoint: `/v1/game/${jobId}/preview-url` },
      artifact: { runtime: 'godot4-web', entry: 'index.html', ownBytes: exportInfo.sizeBytes, sharedEngineBytes: exportInfo.sharedEngineBytes, exportMode: exportInfo.mode },
      selfTest: result.selfTest,
      soak: result.soak,
      buildScore: result.buildScore,
      version,
      exportCheck: { exitCode: verify?.exitCode, durationMs: verify?.durationMs, peakRssMb: verify?.peakRssMb },
      packageZip: result.packageZip,
      timings: result.timings,
      toolCalls: result.toolCalls,
      repairs: result.repairs,
      ...(result.agent ? { agent: result.agent } : {}),
      sandbox: exportInfo.sandbox,
      warnings: result.warnings,
      files: result.projectFiles,
    },
  };
}

/** The media spec a stored game was built with (games built before the media layer get the defaults). */
export function parentMediaSpec(meta: Record<string, any> | undefined): GameMediaSpec {
  const parsed = gameMediaSpecSchema.safeParse(meta?.media?.spec ?? {});
  return parsed.success ? parsed.data : DEFAULT_MEDIA_SPEC;
}

/** Minimal view of a stored job the edit runner needs (the Mongo document in production). */
export interface StoredGameJob {
  _id?: unknown;
  id?: string;
  userId: string;
  status: string;
  type?: string;
  output?: { metadata?: Record<string, any> };
}

/**
 * game_edit job: an existing Godot game + an edit prompt (English or Persian)
 * → a new plan (deterministic edit parser; optional data-only model patch) →
 * rebuilt through every gate (layout, self-test, export, soak) as a new version.
 */
export async function runGodotGameEditJob(args: {
  jobId: string;
  userId: string;
  input: unknown;
  providers: IProvider[];
  router: Router;
  report: BuildReport;
  loadJob: (id: string) => Promise<StoredGameJob | null>;
  layer?: EngineLayer;
}): Promise<GodotJobOutput> {
  const parsed = gameEditInputSchema.safeParse(args.input);
  if (!parsed.success) throw new GodotBuildError('GAME_EDIT_INPUT_INVALID', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const input = parsed.data;
  const parent = await args.loadJob(input.parentJobId);
  const meta = parent?.output?.metadata;
  if (!parent || parent.userId !== args.userId) throw new GodotBuildError('PARENT_NOT_FOUND', 'The game to edit was not found');
  if (parent.status !== 'completed' || meta?.engine !== GODOT_GAME_ENGINE) throw new GodotBuildError('PARENT_NOT_A_GODOT_GAME', 'Only a completed Godot game can be edited');
  const parentPlanParsed = gamePlanSchema.safeParse(meta.plan);
  if (!parentPlanParsed.success) throw new GodotBuildError('PARENT_PLAN_INVALID', 'The parent game has no valid plan to edit');
  const parentPlan: GamePlan = parentPlanParsed.data;
  const language: 'en' | 'fa' = meta.language === 'fa' ? 'fa' : 'en';
  const parentVersion = (meta.version || { number: 1, rootJobId: input.parentJobId }) as GameVersionInfo;

  await args.report(10, 'reading_edit');
  const ops = parseEditPrompt(input.prompt);
  let edit: EditResult = applyEdits(parentPlan, ops, language);
  // Media phrases ("no music", "spookier music", "louder sound effects") change the media spec, not the plan.
  const layoutSeedForMedia = typeof meta.layout?.seed === 'string' ? meta.layout.seed : input.parentJobId;
  const parentMedia = parentMediaSpec(meta);
  const mediaEdit = applyMediaEdits(parentMedia, parseMediaEdits(input.prompt), {
    baseSeed: parentMedia.seed || crypto.createHash('sha256').update(layoutSeedForMedia).digest('hex').slice(0, 24),
    version: (Number((meta.version || {}).number) || 1) + 1,
  });
  if (mediaEdit.applied.length) edit = { ...edit, applied: [...edit.applied, ...mediaEdit.applied], ignored: [...edit.ignored, ...mediaEdit.ignored] };
  else if (mediaEdit.ignored.length && !edit.applied.length) edit = { ...edit, ignored: [...edit.ignored, ...mediaEdit.ignored] };
  let source: 'keywords' | 'model' = 'keywords';
  const warnings: string[] = [];
  if (!edit.applied.length) {
    // Nothing the parser understood (or every op was out of range): ask a free model for a data-only patch.
    const generate = await resolveTextGenerator(args.providers, args.router);
    if (generate) {
      try {
        const text = await generate.fn({ system: EDIT_SYSTEM_PROMPT, prompt: editUserPrompt(parentPlan, input.prompt), temperature: 0.3, maxOutputTokens: 700 });
        const patched = applyModelPatch(parentPlan, extractJson(text));
        if (patched) {
          edit = { plan: patched.plan, applied: patched.changed.map((key) => `${key} (model)`), ignored: edit.ignored, ops: [] };
          source = 'model';
        } else warnings.push('Model edit patch was empty or invalid.');
      } catch (error) {
        warnings.push(`Model edit failed (${(error as Error).message.slice(0, 120)}).`);
      }
    }
  }
  if (!edit.applied.length) {
    const why = edit.ignored.length ? edit.ignored.map((i) => i.reason).join('; ') : 'no supported change was found in the edit prompt';
    const error = new GodotBuildError('EDIT_NOT_APPLIED', `Nothing to change: ${why}.`);
    error.details = { edits: { source, applied: [], ignored: edit.ignored } };
    throw error;
  }
  if (edit.ignored.length) warnings.push(...edit.ignored.map((i) => `Not applied (${i.op}): ${i.reason}.`));

  const layer = args.layer || getEngineLayer();
  const builder = new GodotGameBuilder(layer);
  const originalPrompt = String(meta.prompt || input.prompt);
  const layoutSeed = typeof meta.layout?.seed === 'string' && meta.layout.seed.length <= 200 ? meta.layout.seed : undefined;
  const result = await builder.build({
    jobId: args.jobId,
    userId: args.userId,
    input: { prompt: originalPrompt.slice(0, 2000), engine: 'auto', language },
    report: args.report,
    planOverride: { plan: edit.plan, source: 'edit', warnings },
    seed: layoutSeed,
    language,
    promptMatch: (plan, layout) => promptMatchForEdit(parentPlan, plan, edit.ops, edit.applied, layout),
    // Keep the parent's sounds, music and art (same spec + same base seed → same files).
    media: mediaEdit.spec,
  });
  const output = godotJobOutput(args.jobId, originalPrompt, result, {
    number: (Number(parentVersion.number) || 1) + 1,
    rootJobId: input.rootJobId || parentVersion.rootJobId || input.parentJobId,
    parentJobId: input.parentJobId,
    editPrompt: input.prompt,
    edits: { source, applied: edit.applied, ignored: edit.ignored },
  });
  return output;
}
