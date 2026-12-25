/**
 * One prompt → playable Godot 4 web game, built only through the SINA engine
 * tools (ToolRegistry), the same contract the E2 agent will use.
 *
 * Genres: arena3d (3D collect-all, E1), platformer2d, runner2d and
 * topdown_shooter2d (Phase 1). Every genre is assembled from SINA-vetted
 * GDScript templates; the model only fills a zod-validated data plan, and 2D
 * layouts are generated and validated by SINA's TypeScript from a seed.
 *
 * Stages: plan (LLM data or keyword planner) → layout (seeded, validated) →
 * project_create → vetted scripts + font → scene nodes → script_check →
 * run_headless (self-test proves the game is winnable) → export_web (pack +
 * headless boot check) → project_package. A failed gate fails the build
 * honestly with the engine's diagnostics.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import logger from '../../utils/logger';
import { ArenaRoom, designArenaRoom } from './roomDesign';
import { EngineLayer } from '../../engine';
import { ASSET_MANIFEST_RES, LIBRARY_ASSETS } from '../../engine/catalog/assets';
import { Diagnostic, LIBRARY_ASSET_IDS, LibraryAssetId, ToolResult, VettedScriptId } from '../../engine/types';
import { extractJson } from '../../website/v2/llmJson';
import {
  GameGenre, GamePlan, GamePromptInput, detectGameLanguage, eduFields, gamePlanSchema, hashString, heuristicPlan, planSystemPrompt, planUserPrompt,
  THEMES, genreSignal, themeForPrompt,
} from './gamePlan';
import { BuildScore, PromptMatch, buildScore, promptMatchForBuild } from './buildScore';
import { SoakReport, evaluateSoak, skippedSoak, soakSeconds, soakSeed } from './soak';
import { readPromptIntent } from './promptIntent';
import { GENRE_BUILDERS, LegacyGenre } from './genres/builders';
import { GENRE_REGISTRY, genreDefinition, isGameGenre } from './genres/registry';
import { LABEL_STYLE, PORTRAIT_SETTINGS, hudCorner, mixHex, touchBox } from './genres/sceneKit';
import { GenreBuilder, HudButton, Props, SceneApi } from './genres/types';
import {
  HAZARD_INSET, ITEM_RADIUS, RUNNER_PX_PER_METER, ShooterArena, SideLevel, generateShooterArena, generateSideLevel, shooterWalls, sideWorld,
} from './levels2d';
import { BuildFailure, MAX_REPAIRS, RepairRecord, failureSignature, isRepairable, repairPlan } from './repair';
import { RunnerTrack, generateRunnerTrack, laneX, runnerDistance } from './runner3d';
import { controlsHint, uiWords } from './uiText';
import { AssertionResult, ModelAssertion, checkAssertions } from './agent/assertions';
import { AgentBudgets, AgentUnavailableError, DEFAULT_AGENT_BUDGETS, GameAgentResult, runGameAgent } from './agent/loop';
import { mcpToolsForJob } from '../../mcp/client/McpClientManager';
import type { AgentModel } from './agent/model';
import { AgentTestOutcome, SceneMeta, planHash } from './agent/tools';
import { ResolvedLook, heroAnims, propHeight, resolveLook } from './look3d';
import { Asset3dSlot, LIBRARY3D_MANIFEST_RES, isLibrary3dId, ASSET3D_SLOT_NAMES } from '../../engine/catalog/library3d';
import { DEFAULT_MEDIA_SPEC, GameMediaSpec, MEDIA_MANIFEST_RES, MediaManifest, gameMediaSpecSchema, mediaHasOutput, resolveMood } from '../media';

export { mixHex };

export const GODOT_GAME_ENGINE = 'godot4';
export type TextGenerate = (args: { system: string; prompt: string; temperature?: number; maxOutputTokens?: number }) => Promise<string>;
export type BuildReport = (percentage: number, stage: string) => Promise<void> | void;

export class GodotBuildError extends Error {
  readonly retryable = false;
  /** Repairs tried before this error was final (set by the repair loop). */
  repairs: RepairRecord[] = [];
  /** Stored on the failed job (job.error.details): build score and soak report when known. */
  details?: Record<string, unknown>;
  constructor(public readonly code: string, message: string, public readonly diagnostics: Diagnostic[] = [], public readonly markers: string[] = []) {
    super(message);
    this.name = 'GodotBuildError';
  }
}

export interface GameLayoutSummary {
  genre: GameGenre;
  seed: string;
  platforms?: number;
  hazards?: number;
  collectibles?: number;
  referenceFrames?: number;
  obstacles?: number;
  spawns?: number;
  waves?: number;
  estimatedFrames?: number;
  rows?: number;
  distanceM?: number;
  /** Genre-specific layout numbers (see each GenreBuilder.summary). */
  [key: string]: string | number | undefined;
}

interface AttemptResult { seed: string; layout: GameLayoutSummary; run: ToolResult; markers: string[]; media: GameMediaSummary; warnings: string[] }

/** What the procedural media layer put into the game (stored on the job). */
export interface GameMediaSummary {
  enabled: boolean;
  /** The spec the build used (request, or the parent game's on an edit). */
  spec: GameMediaSpec;
  seed?: string;
  mood?: string;
  files: Array<{ path: string; kind: string; name: string; bytes: number }>;
  totalBytes: number;
  music?: { mood: string; bpm: number; seconds: number } | null;
}

export interface GodotGameBuildResult {
  plan: GamePlan;
  media: GameMediaSummary;
  layout: GameLayoutSummary;
  planSource: 'model' | 'keywords' | 'edit' | 'agent';
  planProvider?: string;
  language: 'en' | 'fa';
  engineVersion: string | null;
  projectFiles: Record<string, string>;
  export: Record<string, unknown>;
  selfTest: { passed: boolean; markers: string[]; durationMs?: number; peakRssMb?: number; checks?: Array<{ name: string; ok: boolean; detail?: string }>; modelAssertions?: AssertionResult[] };
  /** Agent tool-calling loop report (present when the loop ran, also when it fell back). */
  agent?: GameAgentReport;
  soak: SoakReport;
  buildScore: BuildScore;
  packageZip: { sha256: string; sizeBytes: number };
  timings: Record<string, number>;
  toolCalls: number;
  /** Data-plan repairs the build needed before it passed (empty when the first attempt passed). */
  repairs: RepairRecord[];
  diagnostics: Diagnostic[];
  warnings: string[];
}

/** What the agent loop did, stored on the job (no prompts or model text). */
export interface GameAgentReport {
  used: boolean;
  /** Why the deterministic pipeline was used instead (when used=false). */
  fallbackReason?: string;
  mode?: 'native' | 'json';
  provider?: string;
  stopReason?: GameAgentResult['stopReason'];
  steps?: number;
  toolCalls?: number;
  testRuns?: number;
  tokens?: number;
  durationMs?: number;
  autoFinalTest?: boolean;
  assertions?: ModelAssertion[];
  log?: GameAgentResult['log'];
}

const MAIN = 'res://scenes/main.tscn';

/** Vetted scripts each genre copies into its project (declared in the genre registry). */
export const GENRE_SCRIPTS = Object.fromEntries(GENRE_REGISTRY.map((g) => [g.id, [...g.templates]])) as Record<GameGenre, VettedScriptId[]>;

/** arena3d keeps the script paths E1 games were built with. */
const LEGACY_SCRIPT_PATHS: Partial<Record<VettedScriptId, string>> = {
  player_3d: 'res://scripts/player.gd', follow_camera_3d: 'res://scripts/follow_camera.gd', collectible_3d: 'res://scripts/collectible.gd',
  spinner_3d: 'res://scripts/spinner.gd', game_manager: 'res://scripts/game_manager.gd',
};
const scriptRes = (id: VettedScriptId): string => LEGACY_SCRIPT_PATHS[id] || `res://scripts/${id}.gd`;

type Ctx = { userId: string; jobId: string; deadline: number };
/** The layout seed without the repair-loop suffix (backdrops stay the same across repairs and edits). */
const baseSeedOf = (seed: string): string => seed.replace(/:repair\d+$/, '');
/** Genres that get the "pro" CC0 3D look (sky, PBR, models, animated hero, particles) unless plan.look.style is 'classic'. */
export const PRO3D_GENRES: ReadonlySet<GameGenre> = new Set<GameGenre>(['arena3d', 'runner3d']);

/** Project settings of the pro 3D look (only effects the web Compatibility renderer supports). */
const PRO3D_SETTINGS = {
  'rendering/anti_aliasing/quality/msaa_3d': 2,
  'rendering/lights_and_shadows/directional_shadow/size': 2048,
  'rendering/lights_and_shadows/directional_shadow/soft_shadow_filter_quality': 2,
};

export class GodotGameBuilder {
  private toolCalls = 0;
  private attemptCalls = 0;
  /** The resolved pro 3D look of the current attempt (null = classic primitive scene). */
  private look: ResolvedLook | null = null;
  private mediaSpec: GameMediaSpec = DEFAULT_MEDIA_SPEC;

  constructor(private readonly engine: EngineLayer) {}

  async plan(input: GamePromptInput, generate?: { fn: TextGenerate; provider: string }): Promise<{ plan: GamePlan; source: 'model' | 'keywords'; provider?: string; warning?: string }> {
    // An explicit genre (API / Studio picker) wins over detection and over the model's choice.
    const forced = input.genre && input.genre !== 'auto' && isGameGenre(input.genre) ? input.genre : undefined;
    const keywordPlan = (): GamePlan => heuristicPlan(input.prompt, input.language === 'auto' ? undefined : input.language, forced);
    if (generate) {
      try {
        const text = await generate.fn({ system: planSystemPrompt(forced), prompt: planUserPrompt(input.prompt), temperature: 0.6, maxOutputTokens: 1400 });
        const raw = extractJson(text) as Record<string, unknown> | null;
        const parsed = gamePlanSchema.safeParse(forced && raw && typeof raw === 'object' ? { ...raw, genre: forced } : raw);
        if (parsed.success) {
          // The model must respect what the prompt rules out ("without enemies" is never a shooter).
          if (!forced && genreSignal(input.prompt).excluded.includes(parsed.data.genre)) {
            return { plan: keywordPlan(), source: 'keywords', warning: `Model plan chose ${parsed.data.genre}, which the prompt rules out; keyword planner used.` };
          }
          const intent = readPromptIntent(input.prompt);
          const plan = { ...parsed.data };
          if (intent.negated.has('hazards')) plan.hazards = false;
          if (intent.negated.has('timer')) plan.timeLimitSeconds = 0;
          if (plan.genre === 'edu_learn') {
            // The model's cards win; without them the lesson is turned into cards offline (free, no network).
            const offline = eduFields(input.prompt, detectGameLanguage(input.prompt));
            if (!plan.eduMode) plan.eduMode = offline.eduMode;
            if (!plan.questions || plan.questions.length < 3) plan.questions = offline.questions;
          }
          return { plan, source: 'model', provider: generate.provider };
        }
        return { plan: keywordPlan(), source: 'keywords', warning: `Model plan rejected (${parsed.error.issues[0]?.message || 'invalid'}); keyword planner used.` };
      } catch (error) {
        return { plan: keywordPlan(), source: 'keywords', warning: `Model plan failed (${(error as Error).message.slice(0, 120)}); keyword planner used.` };
      }
    }
    return { plan: keywordPlan(), source: 'keywords' };
  }

  private async tool(name: string, input: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
    this.toolCalls += 1;
    this.attemptCalls += 1;
    if (this.attemptCalls > 400 || this.toolCalls > 1400) throw new GodotBuildError('BUDGET_EXCEEDED', 'Engine tool-call budget exhausted');
    const result = await this.engine.registry.call(name, input, ctx);
    if (!result.ok) {
      throw new GodotBuildError(result.error?.code || 'ENGINE_TOOL_FAILED', `${name} failed: ${result.error?.message || 'see diagnostics'}`, result.diagnostics || []);
    }
    return result;
  }

  async build(args: {
    jobId: string;
    userId: string;
    input: GamePromptInput;
    generate?: { fn: TextGenerate; provider: string };
    report?: BuildReport;
    timeBudgetMs?: number;
    /** Repairs allowed after a failed gate (default MAX_REPAIRS; 0 disables the loop). */
    maxRepairs?: number;
    /** Test hook: change the plan before the first attempt (e.g. to force a failure). */
    mutatePlan?: (plan: GamePlan) => GamePlan;
    /** Edit jobs: the plan is already decided (no planner, no model). */
    planOverride?: { plan: GamePlan; source: 'edit'; warnings?: string[] };
    /** Layout seed (edit jobs keep their parent's seed so the level stays familiar). */
    seed?: string;
    /** Edit jobs: game language from the parent. */
    language?: 'en' | 'fa';
    /** Prompt-match check for the build score (default: the prompt vs the plan). */
    promptMatch?: (plan: GamePlan, layout: GameLayoutSummary) => PromptMatch;
    /** Media spec (default: input.media, else everything on). Edit jobs pass the parent's. */
    media?: GameMediaSpec;
    /**
     * Agent tool-calling loop (GODOT_AGENT_LOOP): the model edits the data plan
     * through SINA's agent tools and test-runs it. A passing agent plan ships;
     * otherwise the deterministic pipeline below runs as before.
     */
    agent?: { model: AgentModel; budgets?: Partial<AgentBudgets> };
  }): Promise<GodotGameBuildResult> {
    const { jobId, userId, input } = args;
    const report = args.report || (() => undefined);
    const ctx: Ctx = { userId, jobId, deadline: Date.now() + (args.timeBudgetMs ?? 10 * 60 * 1000) };
    const timings: Record<string, number> = {};
    const warnings: string[] = [];
    const t = (): number => Date.now();
    let mark = t();
    const lap = (label: string): void => { const now = t(); timings[label] = (timings[label] || 0) + now - mark; mark = now; };

    await report(15, 'planning_game');
    const language = args.language || (input.language === 'auto' ? detectGameLanguage(input.prompt) : input.language);
    const mediaSpec: GameMediaSpec = gameMediaSpecSchema.parse(args.media || input.media || DEFAULT_MEDIA_SPEC);
    const seedFor = (p: GamePlan): string => args.seed || `${jobId}:${p.title}`;
    let agentReport: GameAgentReport | undefined;
    let agentBuilt: { attempt: AttemptResult; assertions: AssertionResult[] } | undefined;
    let planned: { plan: GamePlan; source: 'model' | 'keywords' | 'edit' | 'agent'; provider?: string; warning?: string } | undefined;
    if (args.agent && !args.planOverride) {
      const outcome = await this.runAgent(args.agent, input, language, ctx, seedFor, mediaSpec, report, lap);
      agentReport = outcome.report;
      if (outcome.built && outcome.result) {
        planned = { plan: outcome.result.plan, source: 'agent', provider: outcome.result.provider };
        agentBuilt = outcome.built;
        warnings.push(...outcome.result.warnings, ...outcome.built.attempt.warnings);
      } else if (agentReport.fallbackReason) {
        warnings.push(`Agent loop not used (${agentReport.fallbackReason}); deterministic pipeline used.`);
      }
    }
    if (!planned) {
      planned = args.planOverride ? { plan: args.planOverride.plan, source: 'edit' } : await this.plan(input, args.generate);
    }
    if (planned.warning) warnings.push(planned.warning);
    if (args.planOverride?.warnings) warnings.push(...args.planOverride.warnings);
    let plan = args.mutatePlan && !agentBuilt ? args.mutatePlan(planned.plan) : planned.plan;
    lap('planMs');
    const scoreFor = (layoutSummary: GameLayoutSummary | undefined, builds: boolean, soak?: SoakReport): BuildScore => buildScore(builds, !!soak?.clean && !soak.skipped,
      args.promptMatch && layoutSummary ? args.promptMatch(plan, layoutSummary) : promptMatchForBuild(input.prompt, plan, layoutSummary, language), !!soak?.skipped);
    const failWith = (error: GodotBuildError, layoutSummary?: GameLayoutSummary, soak?: SoakReport): GodotBuildError => {
      error.details = { buildScore: scoreFor(layoutSummary, false, soak), plan, ...(soak ? { soak } : {}) };
      return error;
    };
    const baseSeed = seedFor(plan);

    const maxRepairs = Math.max(0, Math.min(MAX_REPAIRS, args.maxRepairs ?? MAX_REPAIRS));
    const repairs: RepairRecord[] = [];
    const seen = new Set<string>();
    let attempt = 0;
    let built: AttemptResult;
    if (agentBuilt) built = agentBuilt.attempt;
    else for (;;) {
      const seed = attempt === 0 ? baseSeed : `${baseSeed}:repair${attempt}`;
      try {
        built = await this.attempt(plan, seed, input.prompt, jobId, userId, language, ctx, report, warnings, lap, mediaSpec);
        break;
      } catch (error) {
        if (!(error instanceof GodotBuildError)) throw error;
        const failure: BuildFailure = { code: error.code, message: error.message, diagnostics: error.diagnostics, markers: error.markers };
        const signature = failureSignature(failure);
        const repeated = seen.has(signature);
        seen.add(signature);
        const fixed = attempt < maxRepairs && !repeated && isRepairable(failure) && Date.now() < ctx.deadline - 30000 ? repairPlan(plan, failure) : null;
        logger.warn(`[GodotGameBuilder] ${jobId} attempt ${attempt + 1} failed (${error.code})${repeated ? ' with a repeated diagnostic' : ''}${fixed ? `; repair: ${fixed.change}` : '; giving up'}`);
        if (!fixed) {
          error.repairs = repairs;
          failWith(error);
          if (repeated) error.message = `${error.message} (stopped: the same failure came back after a repair)`;
          throw error;
        }
        repairs.push({ attempt: attempt + 1, code: error.code, signature, change: fixed.change });
        warnings.push(`Repair ${repairs.length}: ${error.code} → ${fixed.change}.`);
        plan = fixed.plan;
        attempt += 1;
        await report(20, `repairing_game_${attempt}`);
      }
    }
    const { seed, layout, run, markers, media } = built;

    await report(80, 'exporting_web_build');
    const exported = await this.tool('engine.export_web', {
      projectId: jobId,
      page: { title: plan.title, subtitle: plan.tagline || undefined, language, controlsHint: controlsHint(plan.genre, language) },
    }, ctx);
    lap('exportMs');

    // Soak gate: play the exported pack with seeded random + scripted inputs; only a clean soak completes the job.
    // Genres without a soak probe yet (see SOAK_GENRES) skip it and say so in the report.
    await report(86, 'soak_testing');
    const soak = genreDefinition(plan.genre).templates.includes('soak_probe')
      ? await this.soak(jobId, ctx)
      : skippedSoak(soakSeed(jobId), `no soak probe for ${plan.genre} yet`);
    lap('soakMs');
    if (!soak.clean) {
      throw failWith(new GodotBuildError('SOAK_FAILED', `The ${plan.genre} game failed its soak test: ${soak.reason}.`, [
        { severity: 'error', source: 'test', message: `soak seed ${soak.seed}: ${soak.reason}` },
      ]), layout, soak);
    }

    await report(92, 'packaging_project');
    const pkg = await this.tool('engine.project_package', { projectId: jobId }, ctx);
    lap('packageMs');

    const ws = this.engine.godot.workspace({ userId }, jobId);
    const projectFiles: Record<string, string> = {};
    for (const file of ws.listFiles()) {
      if (/\.(tscn|gd|godot|tres|json|txt)$/.test(file.res) && file.size <= 256 * 1024) projectFiles[file.res] = fs.readFileSync(file.abs, 'utf8');
    }
    logger.info(`[GodotGameBuilder] ${jobId} built ${plan.genre} "${plan.title}" (${this.toolCalls} tool calls, plan=${planned.source}, repairs=${repairs.length})`);
    return {
      plan,
      media,
      layout: { ...layout, seed },
      planSource: planned.source,
      planProvider: planned.provider,
      language,
      engineVersion: this.engine.godot.engineVersion(),
      projectFiles,
      export: exported.data as Record<string, unknown>,
      selfTest: {
        passed: true, markers, durationMs: (run.data as any)?.durationMs, peakRssMb: (run.data as any)?.peakRssMb, checks: (run.data as any)?.checks,
        ...(agentBuilt ? { modelAssertions: agentBuilt.assertions } : {}),
      },
      ...(agentReport ? { agent: agentReport } : {}),
      soak,
      buildScore: scoreFor(layout, true, soak),
      packageZip: { sha256: (pkg.data as any).sha256, sizeBytes: (pkg.data as any).sizeBytes },
      timings,
      toolCalls: this.toolCalls,
      repairs,
      diagnostics: [...(run.diagnostics || []), ...(exported.diagnostics || [])].filter((d) => d.severity !== 'info'),
      warnings,
    };
  }

  /**
   * Agent tool-calling loop: starts from the keyword plan, lets the model edit
   * it through the agent tools and test-run it (each test run is a full
   * attempt: layout → project → vetted scripts → scene → script_check →
   * engine.test_run, plus the model's assertions). Returns the passing attempt
   * so the build does not run it twice, or a fallback reason.
   */
  private async runAgent(
    agent: { model: AgentModel; budgets?: Partial<AgentBudgets> }, input: GamePromptInput, language: 'en' | 'fa', ctx: Ctx,
    seedFor: (plan: GamePlan) => string, mediaSpec: GameMediaSpec, report: BuildReport, lap: (label: string) => void,
  ): Promise<{ report: GameAgentReport; result?: GameAgentResult; built?: { attempt: AttemptResult; assertions: AssertionResult[] } }> {
    const forced = input.genre && input.genre !== 'auto' && isGameGenre(input.genre) ? input.genre : undefined;
    const initialPlan = heuristicPlan(input.prompt, input.language === 'auto' ? undefined : input.language, forced);
    // Leave time for export, soak and packaging (and a deterministic fallback) after the loop.
    const remaining = ctx.deadline - Date.now() - 180000;
    if (remaining < 20000) return { report: { used: false, fallbackReason: 'not enough job time left for the agent loop' } };
    const budgets: Partial<AgentBudgets> = { ...agent.budgets, timeBudgetMs: Math.min(agent.budgets?.timeBudgetMs ?? DEFAULT_AGENT_BUDGETS.timeBudgetMs, remaining) };
    const passing = new Map<string, { attempt: AttemptResult; assertions: AssertionResult[] }>();
    let lastProjectId: string | null = null;
    const testRun = async (plan: GamePlan, assertions: ModelAssertion[]): Promise<AgentTestOutcome> => {
      const scratch: string[] = [];
      const seed = seedFor(plan);
      lastProjectId = ctx.jobId;
      try {
        const attempt = await this.attempt(plan, seed, input.prompt, ctx.jobId, ctx.userId, language, ctx, () => undefined, scratch, lap, mediaSpec);
        attempt.warnings = scratch;
        const data = (attempt.run.data || {}) as any;
        const results = checkAssertions(assertions, { markers: attempt.markers, layout: attempt.layout, peakRssMb: data.peakRssMb });
        const failed = results.filter((r) => !r.ok);
        if (!failed.length) passing.set(planHash(plan, assertions), { attempt, assertions: results });
        return {
          passed: !failed.length,
          ...(failed.length ? { code: 'ASSERTION_FAILED', message: `${failed.length} of your assertions failed: ${failed.map((f) => `${f.id} (${f.message})`).join('; ')}` } : {}),
          markers: attempt.markers, diagnostics: (attempt.run.diagnostics || []).filter((d) => d.severity !== 'info'), layout: attempt.layout,
          peakRssMb: data.peakRssMb, durationMs: data.durationMs, assertionResults: results,
        };
      } catch (error) {
        if (!(error instanceof GodotBuildError)) throw error;
        return {
          passed: false, code: error.code, message: error.message, markers: error.markers, diagnostics: error.diagnostics,
          assertionResults: checkAssertions(assertions, { markers: error.markers }),
        };
      }
    };
    const sceneMeta = (): SceneMeta | null => (lastProjectId ? this.sceneMeta(ctx.userId, lastProjectId) : null);
    let result: GameAgentResult;
    try {
      await report(18, 'agent_planning');
      // Admin-configured MCP tools (MCP_ENABLED=true only; undefined otherwise).
      const extraTools = await mcpToolsForJob(ctx.jobId);
      result = await runGameAgent({
        model: agent.model, initialPlan, budgets, extraTools,
        env: { prompt: input.prompt, language, forcedGenre: forced, testRun, sceneMeta },
        onStep: (step) => report(Math.min(60, 18 + step * 5), `agent_step_${step}`),
      });
    } catch (error) {
      const reason = error instanceof AgentUnavailableError ? error.message : `agent loop error: ${(error as Error).message?.slice(0, 160)}`;
      logger.warn(`[GodotGameBuilder] ${ctx.jobId} agent loop fell back: ${reason}`);
      return { report: { used: false, fallbackReason: reason, mode: agent.model.mode, provider: agent.model.name } };
    }
    lap('agentMs');
    const summary: GameAgentReport = {
      used: result.passed, mode: result.mode, provider: result.provider, stopReason: result.stopReason, steps: result.steps, toolCalls: result.toolCalls,
      testRuns: result.testRuns, tokens: result.tokens, durationMs: result.durationMs, autoFinalTest: result.autoFinalTest, assertions: result.assertions, log: result.log,
    };
    const built = result.passed ? passing.get(planHash(result.plan, result.assertions)) : undefined;
    logger.info(`[GodotGameBuilder] ${ctx.jobId} agent loop: ${result.mode} via ${result.provider}, ${result.steps} turns, ${result.toolCalls} tool calls, ${result.testRuns} test runs, stop=${result.stopReason}, passed=${result.passed}`);
    if (!built) return { report: { ...summary, used: false, fallbackReason: result.passed ? 'passing attempt not cached' : `agent stopped (${result.stopReason}) without a passing test` }, result };
    return { report: summary, result, built };
  }

  /** Scene metadata for the agent (node counts from main.tscn; the headless server renderer captures no pixels). */
  private sceneMeta(userId: string, projectId: string): SceneMeta | null {
    try {
      const ws = this.engine.godot.workspace({ userId }, projectId);
      if (!ws.exists()) return null;
      const tscn = fs.readFileSync(ws.resolveRes(MAIN), 'utf8');
      const nodeTypes: Record<string, number> = {};
      let nodes = 0;
      for (const match of tscn.matchAll(/^\[node name="[^"]*"(?: type="([A-Za-z0-9_]+)")?/gm)) {
        nodes += 1;
        const type = match[1] || 'Instance';
        nodeTypes[type] = (nodeTypes[type] || 0) + 1;
      }
      const project = fs.readFileSync(ws.resolveRes('res://project.godot'), 'utf8');
      const width = Number(project.match(/window\/size\/viewport_width=(\d+)/)?.[1] || 1280);
      const height = Number(project.match(/window\/size\/viewport_height=(\d+)/)?.[1] || 720);
      const scripts = ws.listFiles().filter((f) => f.res.endsWith('.gd')).length;
      return { viewport: { width, height, orientation: height > width ? 'portrait' : 'landscape' }, nodes, nodeTypes, scripts, screenshot: { status: 'skipped', reason: 'headless_renderer' } };
    } catch {
      return null;
    }
  }

  /** Soak the exported pack (seeded per job) and turn the run into a verdict. */
  async soak(jobId: string, ctx: Ctx): Promise<SoakReport> {
    const seed = soakSeed(jobId);
    const framesTarget = soakSeconds() * 60;
    this.toolCalls += 1;
    const result = await this.engine.registry.call('engine.run_headless', {
      projectId: jobId, frames: framesTarget, timeoutMs: 60000, soak: { seed, frames: framesTarget, exportedPack: true, screenshots: false },
    }, ctx);
    const data = (result.data || {}) as any;
    if (!result.ok && !data.markers) {
      return evaluateSoak({
        markers: [], diagnostics: result.diagnostics || [{ severity: 'error', source: 'engine', message: result.error?.message || 'soak run failed' }],
        exitCode: null, timedOut: false, seed, framesTarget,
      });
    }
    return evaluateSoak({
      markers: data.markers || [], diagnostics: result.diagnostics || [], exitCode: data.exitCode ?? null, timedOut: !!data.timedOut,
      seed, framesTarget, durationMs: data.durationMs, peakRssMb: data.peakRssMb, screenshotFiles: data.screenshots || [], memoryLimitMb: 512,
    });
  }

  /** Soak probe node (inert in normal play) with the level's bounds. */
  private async addSoakProbe(jobId: string, ctx: Ctx, genre: GameGenre, min: [number, number, number], max: [number, number, number], stillEpsilon: number): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    await node('.', 'Node', 'Soak');
    await attach('Soak', 'soak_probe', { genre, bounds_min: min, bounds_max: max, still_epsilon: stillEpsilon });
  }

  /**
   * One build attempt: seeded layout → fresh project → vetted scripts → scene →
   * script_check → engine.test_run (self-test + "no runtime errors" assertions).
   * Throws GodotBuildError with the diagnostics and markers the repair loop needs.
   */
  private async attempt(
    plan: GamePlan, seed: string, prompt: string, jobId: string, userId: string, language: 'en' | 'fa', ctx: Ctx, report: BuildReport,
    warnings: string[], lap: (label: string) => void, mediaSpec: GameMediaSpec = DEFAULT_MEDIA_SPEC,
  ): Promise<AttemptResult> {
    this.attemptCalls = 0;
    const def = genreDefinition(plan.genre);
    const builder = this.genreBuilder(plan.genre, ctx);
    // Seeded layout first: a layout that cannot be validated fails before Godot starts.
    let layoutData: unknown;
    try {
      layoutData = builder.prepare(plan, seed, (text) => warnings.push(text), language);
    } catch (error) {
      throw new GodotBuildError('LAYOUT_INVALID', (error as Error).message);
    }
    lap('layoutMs');

    // Fresh project per attempt (a retried job or a repair starts clean).
    const ws = this.engine.godot.workspace({ userId }, jobId);
    if (ws.exists()) ws.remove();

    await report(25, 'creating_godot_project');
    await this.tool('engine.project_create', { projectId: jobId, template: def.projectTemplate, name: plan.title }, ctx);
    if (def.orientation === 'portrait') await this.tool('engine.project_settings_set', { projectId: jobId, settings: { ...PORTRAIT_SETTINGS } }, ctx);
    for (const template of def.templates) {
      await this.tool('engine.script_from_template', { projectId: jobId, template, path: scriptRes(template) }, ctx);
    }
    await this.tool('engine.asset_from_library', { projectId: jobId, asset: 'font_vazirmatn' }, ctx);
    this.mediaSpec = mediaSpec;
    this.look = PRO3D_GENRES.has(plan.genre) && plan.look?.style !== 'classic' ? resolveLook(plan.look, prompt, seed) : null;
    if (this.look) await this.placeLook(this.look, jobId, ctx);
    lap('projectMs');

    // Pro 3D games play Kenney CC0 sound effects through pro_fx_3d; the procedural layer keeps the music.
    const media = await this.addMedia(plan, prompt, seed, jobId, ctx, this.look ? { ...mediaSpec, sfx: false } : mediaSpec);
    lap('mediaMs');

    await report(40, 'building_scene');
    await builder.scene(this.sceneApi(plan, seed, prompt, jobId, language, ctx), layoutData);
    lap('sceneMs');

    await report(55, 'checking_scripts');
    await this.tool('engine.script_check', { projectId: jobId }, ctx);
    lap('scriptCheckMs');

    await report(65, 'running_headless_self_test');
    const budget = builder.selfTest(layoutData, plan);
    const run = await this.engine.registry.call('engine.test_run', {
      projectId: jobId, frames: Math.min(3600, Math.max(60, Math.round(budget.frames))), fixedFps: 60, timeoutMs: budget.timeoutMs, selfTest: true,
      assertions: { expectMarkers: ['SINA_AUTOTEST_PASS'], forbidMarkers: ['SINA_AUTOTEST_FAIL'], maxErrors: 0, mustExitCleanly: true },
    }, ctx);
    this.toolCalls += 1;
    lap('selfTestMs');
    const markers = ((run.data as any)?.markers || []) as string[];
    if (!run.ok) {
      const diagnostics = (run.diagnostics || []).filter((d) => d.severity !== 'info');
      const errors = diagnostics.filter((d) => d.severity === 'error');
      const passed = markers.some((m) => m.startsWith('SINA_AUTOTEST_PASS'));
      if (!run.data) {
        throw new GodotBuildError(run.error?.code === 'SCENE_EDITS_FAILED' ? 'SCENE_EDITS_FAILED' : run.error?.code || 'ENGINE_TOOL_FAILED', `engine.test_run failed: ${run.error?.message || 'see diagnostics'}`, diagnostics, markers);
      }
      if (passed && errors.length) {
        // Godot runtime errors exit 0: a run that "passed" with SCRIPT ERRORs in its log is still a failure.
        throw new GodotBuildError('RUNTIME_ERRORS', `The generated ${plan.genre} game reached its goal but logged ${errors.length} runtime error(s): ${errors[0].message.slice(0, 160)}`, diagnostics, markers);
      }
      const failure = markers.find((m) => m.startsWith('SINA_AUTOTEST_FAIL'));
      const what = failure ? failure.replace('SINA_AUTOTEST_FAIL ', '') : errors.length ? `runtime error: ${errors[0].message.slice(0, 160)}` : plan.genre === 'arena3d' ? 'not all pickups could be collected' : 'the autopilot did not finish';
      throw new GodotBuildError('SELF_TEST_FAILED', `The generated ${plan.genre} game did not pass its headless self-test (${what}).`, [
        ...diagnostics,
        { severity: 'error', source: 'test', message: `markers: ${markers.join(' | ') || 'none'}` },
      ], markers);
    }

    const layout: GameLayoutSummary = {
      genre: plan.genre, seed, ...builder.summary(layoutData, plan),
      ...(this.look ? {
        look: 'pro', lookSky: this.look.sky, lookGround: this.look.ground, lookWall: this.look.wall, lookHero: this.look.hero, lookPickup: this.look.pickup,
        lookObstacles: this.look.obstacles.join(','), lookProps: this.look.props.join(','),
      } : {}),
    };
    return { seed, layout, run, markers, media, warnings: [] };
  }

  /** Copy the look's CC0 library assets into their fixed project slots (engine.asset3d_place; catalog ids only). */
  private async placeLook(look: ResolvedLook, jobId: string, ctx: Ctx): Promise<void> {
    const slots: Array<[Asset3dSlot, string]> = [
      ['sky', look.sky], ['ground', look.ground], ['wall', look.wall], ['hero', look.hero], ['pickup', look.pickup],
      ['obstacle_a', look.obstacles[0]], ['obstacle_b', look.obstacles[1]], ['obstacle_c', look.obstacles[2]],
      ['prop_a', look.props[0]], ['prop_b', look.props[1]], ['prop_c', look.props[2]], ['prop_d', look.props[3]],
      ['sfx_pickup', 'sfx_pickup'], ['sfx_jump', 'sfx_jump'], ['sfx_hit', 'sfx_hit'], ['sfx_land', 'sfx_land'], ['sfx_win', 'sfx_win'], ['sfx_lose', 'sfx_lose'],
    ];
    for (const [slot, asset] of slots) await this.tool('engine.asset3d_place', { projectId: jobId, asset, slot }, ctx);
  }

  /** Shared pro 3D nodes: environment script (sky, PBR, post) on the WorldEnvironment and the particles / shake / sfx node. */
  private async addProWorld(jobId: string, ctx: Ctx, plan: GamePlan, look: ResolvedLook, opts: { groundUv: number; wallUv: number; shadowDistance: number; skyRotation: number }): Promise<void> {
    const { attach } = this.nodeFn(jobId, ctx);
    await this.tool('engine.project_settings_set', { projectId: jobId, settings: { ...PRO3D_SETTINGS } }, ctx);
    await attach('Environment', 'pro_world_3d', {
      sky_energy: look.light.skyEnergy, ambient_energy: look.light.ambient, exposure: look.light.exposure, glow_intensity: 0.55, ssao_enabled: true,
      fog_density: plan.fog ? look.light.fog * 2 : look.light.fog, fog_color: { color: mixHex(plan.colors.sky, '#ffffff', 0.35) },
      background_color: { color: plan.colors.sky }, sky_rotation_degrees: opts.skyRotation,
      sun_path: { nodePath: '../Sun' }, shadow_distance: opts.shadowDistance,
      ground_root: { nodePath: '../Ground' }, ground_uv_scale: opts.groundUv, ground_tint: { color: look.light.groundTint },
      wall_root: { nodePath: '../Walls' }, wall_uv_scale: opts.wallUv,
    });
  }

  private async addProFx(jobId: string, ctx: Ctx, plan: GamePlan, media: GameMediaSpec, heroPath: string): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    await node('.', 'Node', 'Fx');
    await attach('Fx', 'pro_fx_3d', {
      hero_path: { nodePath: heroPath }, camera_path: { nodePath: '../Camera' }, accent: { color: plan.colors.item },
      sfx_enabled: media.enabled && media.sfx, sfx_volume: media.sfxVolume,
    });
  }

  /**
   * Procedural media layer: SINA's own generator writes sound effects, a music
   * loop and (2D genres) pixel-art sprites into res://media/ through
   * engine.media_generate, and a Media node (vetted sina_media.gd) plays and
   * serves them. It is the first node of the scene, so its group exists before
   * the rest of the scene runs _ready(). Seeded by the media seed or the
   * layout's base seed: a repair or an edit keeps the same sounds and art.
   */
  private async addMedia(plan: GamePlan, prompt: string, seed: string, jobId: string, ctx: Ctx, spec: GameMediaSpec): Promise<GameMediaSummary> {
    const off: GameMediaSummary = { enabled: false, spec, files: [], totalBytes: 0, music: null };
    if (!spec.enabled || !mediaHasOutput({ ...spec, genre: plan.genre })) return off;
    const mediaSeed = spec.seed || crypto.createHash('sha256').update(baseSeedOf(seed)).digest('hex').slice(0, 24);
    const mood = resolveMood(spec.mood, plan.genre, prompt);
    const result = await this.tool('engine.media_generate', {
      projectId: jobId, seed: mediaSeed, genre: plan.genre, mood, sfx: spec.sfx, music: spec.music, sprites: spec.sprites,
      musicVolume: spec.musicVolume, sfxVolume: spec.sfxVolume, palette: { ...plan.colors }, itemShape: plan.itemShape,
    }, ctx);
    const data = (result.data || {}) as { files?: Array<{ path: string; kind: string; name: string; bytes: number }>; totalBytes?: number; music?: MediaManifest['music'] };
    const { node, attach } = this.nodeFn(jobId, ctx);
    await node('.', 'Node', 'Media');
    await attach('Media', 'sina_media');
    return {
      enabled: true, spec, seed: mediaSeed, mood,
      files: (data.files || []).map((f) => ({ path: f.path, kind: f.kind, name: f.name, bytes: f.bytes })),
      totalBytes: data.totalBytes || 0,
      music: data.music ? { mood: data.music.mood, bpm: data.music.bpm, seconds: data.music.seconds } : null,
    };
  }

  /** SceneApi for genre scene code: every call goes through the SINA engine tools. */
  private sceneApi(plan: GamePlan, seed: string, prompt: string, jobId: string, language: 'en' | 'fa', ctx: Ctx): SceneApi {
    const { node, attach } = this.nodeFn(jobId, ctx);
    return {
      plan, seed, prompt, jobId, language,
      node, attach,
      settings: async (values) => { await this.tool('engine.project_settings_set', { projectId: jobId, settings: values }, ctx); },
      backdrop: () => this.addBackdrop(plan, prompt, baseSeedOf(seed), jobId, ctx),
      hud: (buttons, options) => this.addHud(plan, language, jobId, ctx, buttons, options?.top, options?.width),
    };
  }

  /** The genre's scene builder: the original five live in this class, newer genres in genres/<id>.ts. */
  private genreBuilder(genre: GameGenre, ctx: Ctx): GenreBuilder {
    const legacy: Record<LegacyGenre, GenreBuilder> = {
      arena3d: {
        // Gameplay-room design gates (roomDesign.ts, doctrine of build-3d-game-rooms, MIT): a room that
        // fails them throws here → LAYOUT_INVALID before Godot starts.
        prepare: (plan, seed, warn) => {
          const room = designArenaRoom(plan, seed);
          if (room.obstacles.length < plan.obstacleCount) warn(`Placed ${room.obstacles.length} of ${plan.obstacleCount} obstacles (the rest would hide, wall off or crowd a pickup).`);
          return room;
        },
        scene: (api, room: ArenaRoom) => this.addArenaScene(api.plan, api.seed, api.jobId, api.language, ctx, room),
        summary: (room: ArenaRoom, plan) => ({
          collectibles: plan.collectibleCount, obstacles: room.obstacles.length,
          roomGatesPassed: Number(room.report.gates.function) + Number(room.report.gates.form),
          roomReachable: room.report.metrics.reachable, roomNarrowestGapCm: room.report.metrics.narrowestGap === null ? -1 : Math.round(room.report.metrics.narrowestGap * 100),
          roomDecorOrder: room.report.symmetry.order,
        }),
        selfTest: () => ({ frames: 1800, timeoutMs: 30000 }),
      },
      platformer2d: this.sideBuilder(ctx),
      runner2d: this.sideBuilder(ctx),
      topdown_shooter2d: {
        prepare: (plan, seed, warn) => {
          const arena = generateShooterArena(plan, seed);
          if (arena.waves < plan.waves) warn(`Waves reduced to ${arena.waves} to fit the self-test time budget.`);
          return arena;
        },
        scene: (api, arena: ShooterArena) => this.addShooterScene(api.plan, arena, api.prompt, api.jobId, api.language, ctx, baseSeedOf(api.seed)),
        summary: (arena: ShooterArena) => ({ obstacles: arena.obstacles.length, spawns: arena.spawns.length, waves: arena.waves, estimatedFrames: arena.estimatedFrames }),
        selfTest: () => ({ frames: 3600, timeoutMs: 60000 }),
      },
      runner3d: {
        prepare: (plan, seed, warn) => {
          const track = generateRunnerTrack(plan, seed);
          if (track.distance < runnerDistance(plan)) warn(`Track shortened to ${track.distance} m to fit the self-test time budget.`);
          return track;
        },
        scene: (api, track: RunnerTrack) => this.addRunner3dScene(api.plan, track, api.prompt, api.jobId, api.language, ctx),
        summary: (track: RunnerTrack) => ({ rows: track.rows.length, obstacles: track.rows.reduce((n, r) => n + r.obstacles.length, 0), collectibles: track.coins.length, distanceM: track.distance, estimatedFrames: track.estimatedFrames }),
        selfTest: (track: RunnerTrack) => ({ frames: Math.min(3600, track.estimatedFrames + 240), timeoutMs: 60000 }),
      },
    };
    return (legacy as Record<string, GenreBuilder>)[genre] || (GENRE_BUILDERS as Record<string, GenreBuilder>)[genre];
  }

  private sideBuilder(ctx: Ctx): GenreBuilder<SideLevel> {
    return {
      prepare: (plan, seed, warn) => {
        const side = generateSideLevel(plan, seed);
        if (side.genre === 'platformer2d' && side.platforms.length < plan.levelLength) warn(`Level shortened to ${side.platforms.length} platforms to fit the self-test time budget.`);
        if (side.items.length < side.requestedItems) warn(`Placed ${side.items.length} of ${side.requestedItems} collectibles (no more safe spots on this level).`);
        return side;
      },
      scene: (api, side) => this.addSideScene(api.plan, side, api.prompt, api.jobId, api.language, ctx, baseSeedOf(api.seed)),
      summary: (side) => ({ platforms: side.platforms.length, hazards: side.hazards.length, collectibles: side.items.length, referenceFrames: side.referenceFrames }),
      selfTest: (side) => ({ frames: Math.min(3600, side.referenceFrames + 900), timeoutMs: 60000 }),
    };
  }

  /** Rebuild the web export of a finished job from its stored project files (no LLM). */
  async restoreExport(args: {
    jobId: string; userId: string; projectFiles: Record<string, string>; title: string; subtitle?: string; language?: 'en' | 'fa'; genre?: GameGenre;
  }): Promise<string> {
    const { jobId, userId } = args;
    const ws = this.engine.godot.workspace({ userId }, jobId);
    const ctx: Ctx = { userId, jobId, deadline: Date.now() + 120000 };
    if (ws.exists()) ws.remove();
    ws.ensureDirs();
    for (const [res, content] of Object.entries(args.projectFiles)) {
      const abs = ws.resolveRes(res);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
    // Stored files were produced by this builder; vetted scripts (current or retired) are recognised by hash.
    const meta = ws.readMeta();
    const runner = this.engine.config.runnerDir!;
    const vetted = new Map<string, string>();
    for (const dir of ['vetted', 'vetted-legacy']) {
      const abs = path.join(runner, dir);
      if (!fs.existsSync(abs)) continue;
      for (const file of fs.readdirSync(abs).filter((f) => f.endsWith('.gd'))) vetted.set(fs.readFileSync(path.join(abs, file), 'utf8'), file);
    }
    for (const [res, content] of Object.entries(args.projectFiles)) {
      if (res.endsWith('.gd') && vetted.has(content)) meta.trustedScripts[res] = crypto.createHash('sha256').update(content).digest('hex');
    }
    ws.writeMeta(meta);
    // Binary library assets (the font) are not stored on the job: copy them again from the runner (pinned by SHA-256).
    const manifestText = args.projectFiles[ASSET_MANIFEST_RES];
    if (manifestText) {
      let ids: string[] = [];
      try { ids = Object.keys(JSON.parse(manifestText).assets || {}); } catch { ids = []; }
      for (const id of ids) {
        if ((LIBRARY_ASSET_IDS as readonly string[]).includes(id) && LIBRARY_ASSETS[id as LibraryAssetId]) {
          await this.tool('engine.asset_from_library', { projectId: jobId, asset: id }, ctx);
        }
      }
    }
    // CC0 3D library files are not stored on the job either: place them again from the stored slot manifest (pinned by SHA-256).
    const look3dText = args.projectFiles[LIBRARY3D_MANIFEST_RES];
    if (look3dText) {
      let slots: Record<string, { asset?: string }> = {};
      try { slots = JSON.parse(look3dText).slots || {}; } catch { slots = {}; }
      for (const [slot, entry] of Object.entries(slots)) {
        if ((ASSET3D_SLOT_NAMES as readonly string[]).includes(slot) && isLibrary3dId(entry?.asset)) {
          await this.tool('engine.asset3d_place', { projectId: jobId, asset: entry.asset, slot }, ctx);
        }
      }
    }
    // Procedural media is not stored on the job either: regenerate it from the stored manifest (same params → identical bytes).
    const mediaText = args.projectFiles[MEDIA_MANIFEST_RES];
    if (mediaText) {
      let manifest: MediaManifest | null = null;
      try { manifest = JSON.parse(mediaText) as MediaManifest; } catch { manifest = null; }
      if (manifest?.params) {
        const regenerated = await this.tool('engine.media_generate', { projectId: jobId, ...manifest.params }, ctx);
        const files = ((regenerated.data as any)?.files || []) as Array<{ path: string; sha256: string }>;
        const drift = files.filter((f) => manifest!.files?.[f.path] && manifest!.files[f.path].sha256 !== f.sha256);
        if (drift.length) logger.warn(`[GodotGameBuilder] ${jobId} restored media differs from the stored manifest (${drift.length} file(s)); the generator changed since the build`);
      }
    }
    await this.tool('engine.export_web', {
      projectId: jobId,
      page: { title: args.title, subtitle: args.subtitle, language: args.language, ...(args.genre && isGameGenre(args.genre) ? { controlsHint: controlsHint(args.genre, args.language || 'en') } : {}) },
    }, ctx);
    return path.join(ws.exportDir, 'web');
  }

  private nodeFn(jobId: string, ctx: Ctx) {
    const p = { projectId: jobId, scenePath: MAIN };
    const node = (parentPath: string, type: string, name: string, properties?: Props, transform?: Props) =>
      this.tool('engine.node_add', { ...p, parentPath, type, name, ...(properties ? { properties } : {}), ...(transform ? { transform } : {}) }, ctx);
    const attach = (nodePath: string, id: VettedScriptId, vars?: Props) =>
      this.tool('engine.script_attach', { ...p, nodePath, scriptPath: scriptRes(id), ...(vars ? { vars } : {}) }, ctx);
    return { node, attach };
  }

  // ---------------------------------------------------------------- arena3d

  private async addArenaScene(plan: GamePlan, seed: string, jobId: string, language: 'en' | 'fa', ctx: Ctx, room: ArenaRoom = designArenaRoom(plan, seed)): Promise<void> {
    if (this.look) return this.addArenaScenePro(plan, seed, jobId, language, ctx, this.look, room);
    const { node, attach } = this.nodeFn(jobId, ctx);
    const A = plan.arenaSize;
    const { colors } = plan;

    await node('.', 'WorldEnvironment', 'Environment', {
      environment: { environment: { background: colors.sky, ambient: colors.light, ambientEnergy: 0.55, fog: plan.fog, fogColor: colors.sky, fogDensity: 0.012, glow: true } },
    });
    await node('.', 'DirectionalLight3D', 'Sun', { light_color: { color: colors.light }, light_energy: 1.1, shadow_enabled: false }, { rotationDegrees: [-55, 35, 0] });
    await node('.', 'CSGBox3D', 'Floor', { size: [A, 1, A], use_collision: true, material: { material: { color: colors.floor, roughness: 0.9 } } }, { position: [0, -0.5, 0] });
    // Sealed shell: thick walls overlapping at every corner (room design: containment).
    for (const w of room.shell) {
      await node('.', 'CSGBox3D', w.name, { size: w.size, use_collision: true, material: { material: { color: colors.wall } } }, { position: w.pos });
    }

    const layout = room;
    await node('.', 'Node3D', 'Obstacles');
    for (let i = 0; i < layout.obstacles.length; i += 1) {
      const o = layout.obstacles[i];
      await node('Obstacles', 'CSGBox3D', `Block${i + 1}`, { size: o.size, use_collision: true, material: { material: { color: colors.obstacle, roughness: 0.6 } } }, { position: o.pos });
    }

    await node('.', 'CharacterBody3D', 'Player', undefined, { position: [0, 1.2, 0] });
    await node('Player', 'CollisionShape3D', 'Shape', { shape: { shape: { kind: 'capsule', radius: 0.4, height: 1.6 } } });
    await node('Player', 'MeshInstance3D', 'Body', { mesh: { mesh: { kind: 'capsule', radius: 0.4, height: 1.6, material: { color: colors.player, roughness: 0.4 } } } });
    await attach('Player', 'player_3d', { move_speed: plan.playerSpeed, jump_velocity: plan.jumpVelocity });

    await node('.', 'Camera3D', 'Camera', { fov: 60, current: true }, { position: [0, 9, 11] });
    await attach('Camera', 'follow_camera_3d', { target_path: { nodePath: '../Player' } });

    await node('.', 'Node3D', 'Items');
    const itemMesh = ((): Props => {
      const material = { color: colors.item, emission: colors.item, emissionEnergy: 1.4, roughness: 0.3 };
      switch (plan.itemShape) {
        case 'sphere': return { kind: 'sphere', radius: 0.35, material };
        case 'box': return { kind: 'box', size: [0.55, 0.55, 0.55], material };
        case 'prism': return { kind: 'prism', size: [0.6, 0.7, 0.3], material };
        default: return { kind: 'torus', inner: 0.18, outer: 0.42, material };
      }
    })();
    for (let i = 0; i < layout.items.length; i += 1) {
      const name = `Item${i + 1}`;
      await node('Items', 'Area3D', name, undefined, { position: layout.items[i] });
      await node(`Items/${name}`, 'CollisionShape3D', 'Shape', { shape: { shape: { kind: 'sphere', radius: 0.7 } } });
      await node(`Items/${name}`, 'MeshInstance3D', 'Mesh', { mesh: { mesh: itemMesh } });
      await attach(`Items/${name}`, 'collectible_3d');
    }

    await node('.', 'CanvasLayer', 'HUD');
    await attach('HUD', 'hud', { rtl: language === 'fa', persian_digits: false });
    await node('HUD', 'Label', 'Score', { ...hudCorner(language === 'fa' ? 'right' : 'left', 900), text: `${plan.itemLabel}  0 / ${plan.collectibleCount}`, ...LABEL_STYLE });
    await node('.', 'Node', 'Game');
    await attach('Game', 'game_manager', {
      hud_label_path: { nodePath: '../HUD/Score' }, player_path: { nodePath: '../Player' },
      item_label: plan.itemLabel, win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'وقت تمام شد!' : "Time's up!"),
      time_limit_seconds: plan.timeLimitSeconds, restart_hint: uiWords(language).restart,
    });
    const reach = A / 2 + 2;
    await this.addSoakProbe(jobId, ctx, 'arena3d', [-reach, -25, -reach], [reach, 60, reach], 0.3);
  }

  /**
   * arena3d with the pro CC0 look: Poly Haven sky + AgX/glow/SSAO/fog, ambientCG PBR floor and walls,
   * Kenney animated hero and models (obstacles keep exact box collision; the model is only the visual),
   * a ring of decoration props outside the walls, particles, camera shake and Kenney sound effects.
   * Same gameplay nodes and vetted logic scripts as the classic scene, so the self-test is unchanged.
   */
  private async addArenaScenePro(plan: GamePlan, seed: string, jobId: string, language: 'en' | 'fa', ctx: Ctx, look: ResolvedLook, room: ArenaRoom = designArenaRoom(plan, seed)): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const A = plan.arenaSize;
    const { colors } = plan;
    let state = hashString(`decor:${baseSeedOf(seed)}`) || 1;
    const rand = (): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };

    await node('.', 'WorldEnvironment', 'Environment', {
      environment: { environment: { background: colors.sky, ambient: colors.light, ambientEnergy: 0.6, glow: true } },
    });
    await node('.', 'DirectionalLight3D', 'Sun', { light_color: { color: mixHex(colors.light, '#ffffff', 0.6) }, light_energy: look.light.sunEnergy, shadow_enabled: true }, { rotationDegrees: [-52, 38, 0] });
    await node('.', 'Node3D', 'Ground');
    await node('Ground', 'CSGBox3D', 'Floor', { size: [A, 1, A], use_collision: true, material: { material: { color: colors.floor, roughness: 0.9 } } }, { position: [0, -0.5, 0] });
    await node('Ground', 'CSGBox3D', 'Outer', { size: [A * 4, 1, A * 4], material: { material: { color: colors.floor, roughness: 0.95 } } }, { position: [0, -0.56, 0] });
    await node('.', 'Node3D', 'Walls');
    for (const w of room.shell) {
      await node('Walls', 'CSGBox3D', w.name, { size: w.size, use_collision: true, material: { material: { color: colors.wall } } }, { position: w.pos });
    }

    const layout = room;
    const obstacleSlots = ['obstacle_a', 'obstacle_b', 'obstacle_c'];
    await node('.', 'Node3D', 'Obstacles');
    for (let i = 0; i < layout.obstacles.length; i += 1) {
      const o = layout.obstacles[i];
      const name = `Block${i + 1}`;
      await node('Obstacles', 'StaticBody3D', name, undefined, { position: o.pos });
      await node(`Obstacles/${name}`, 'CollisionShape3D', 'Shape', { shape: { shape: { kind: 'box', size: o.size } } });
      await node(`Obstacles/${name}`, 'Node3D', 'Visual');
      await attach(`Obstacles/${name}/Visual`, 'pro_model_3d', {
        slot: obstacleSlots[i % 3], fit_size: o.size, stretch: true, y_offset: -o.size[1] / 2, yaw_degrees: i % 2 === 0 ? 0 : 180,
      });
    }

    await node('.', 'CharacterBody3D', 'Player', undefined, { position: [0, 1.2, 0] });
    await node('Player', 'CollisionShape3D', 'Shape', { shape: { shape: { kind: 'capsule', radius: 0.4, height: 1.6 } } });
    await node('Player', 'Node3D', 'Visual');
    const anims = heroAnims(look);
    await attach('Player/Visual', 'pro_model_3d', {
      slot: 'hero', fit_size: [0, 1.75, 0], y_offset: -0.8, animate: true, face_motion: true,
      anim_idle: anims.idle || 'idle', anim_run: anims.run || 'sprint', anim_walk: anims.walk || 'walk', anim_jump: anims.jump || 'jump', anim_fall: anims.fall || 'fall', anim_die: anims.die || 'die',
    });
    await attach('Player', 'player_3d', { move_speed: plan.playerSpeed, jump_velocity: plan.jumpVelocity });

    await node('.', 'Camera3D', 'Camera', { fov: 55, current: true, far: 400 }, { position: [0, 8, 10] });
    await attach('Camera', 'follow_camera_3d', { target_path: { nodePath: '../Player' }, offset: [0, 8, 10], smoothing: 4.5 });

    await node('.', 'Node3D', 'Items');
    for (let i = 0; i < layout.items.length; i += 1) {
      const name = `Item${i + 1}`;
      await node('Items', 'Area3D', name, undefined, { position: layout.items[i] });
      await node(`Items/${name}`, 'CollisionShape3D', 'Shape', { shape: { shape: { kind: 'sphere', radius: 0.7 } } });
      await node(`Items/${name}`, 'Node3D', 'Visual');
      await attach(`Items/${name}/Visual`, 'pro_model_3d', { slot: 'pickup', fit_size: [0.9, 0.9, 0.9], y_offset: -0.45 });
      await attach(`Items/${name}`, 'collectible_3d');
    }

    // Decoration ring outside the walls (visual only, no collision). Room design: declared radial
    // symmetry as two sparse families offset by one sector (A = prop_a/prop_b inner ring,
    // B = prop_c/prop_d outer ring), every prop on the ground and facing the room.
    await node('.', 'Node3D', 'Decor');
    const propSlots = [['prop_a', 'prop_b'], ['prop_c', 'prop_d']];
    const propLooks = [[0, 1], [2, 3]];
    for (let i = 0; i < room.decor.length; i += 1) {
      const d = room.decor[i];
      const k = Math.floor(i / 2) % 2;
      const h = propHeight(look.props[propLooks[d.family][k]], rand());
      await node('Decor', 'Node3D', `Prop${i + 1}`, undefined, { position: d.pos });
      await attach(`Decor/Prop${i + 1}`, 'pro_model_3d', { slot: propSlots[d.family][k], fit_size: [0, h, 0], yaw_degrees: d.yawDegrees });
    }

    await node('.', 'CanvasLayer', 'HUD');
    await attach('HUD', 'hud', { rtl: language === 'fa', persian_digits: false });
    await node('HUD', 'Label', 'Score', { ...hudCorner(language === 'fa' ? 'right' : 'left', 900), text: `${plan.itemLabel}  0 / ${plan.collectibleCount}`, ...LABEL_STYLE });
    await node('.', 'Node', 'Game');
    await attach('Game', 'game_manager', {
      hud_label_path: { nodePath: '../HUD/Score' }, player_path: { nodePath: '../Player' },
      item_label: plan.itemLabel, win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'وقت تمام شد!' : "Time's up!"),
      time_limit_seconds: plan.timeLimitSeconds, restart_hint: uiWords(language).restart,
    });
    await this.addProWorld(jobId, ctx, plan, look, { groundUv: 0.22, wallUv: 0.5, shadowDistance: Math.max(40, A * 1.4), skyRotation: Math.round(rand() * 360) });
    await this.addProFx(jobId, ctx, plan, this.mediaSpec, '../Player');
    const reach = A / 2 + 2;
    await this.addSoakProbe(jobId, ctx, 'arena3d', [-reach, -25, -reach], [reach, 60, reach], 0.3);
  }

  // ------------------------------------------------------------ shared 2D

  private async addBackdrop(plan: GamePlan, prompt: string, seed: string, jobId: string, ctx: Ctx): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const { colors } = plan;
    const theme = THEMES.find((th) => JSON.stringify(th.colors) === JSON.stringify(colors)) || themeForPrompt(prompt);
    await node('.', 'CanvasLayer', 'Backdrop', { layer: -10 });
    await node('Backdrop', 'Node2D', 'Sky');
    await attach('Backdrop/Sky', 'backdrop_2d', {
      sky_top: { color: colors.sky }, sky_bottom: { color: mixHex(colors.sky, colors.light, 0.3) },
      far_color: { color: mixHex(colors.sky, colors.wall, 0.45) }, detail_color: { color: mixHex(colors.light, colors.sky, 0.2, 0.85) },
      style: theme.backdrop, seed_value: (crypto.createHash('sha256').update(seed).digest().readUInt32BE(0) % 1000000) + 1, parallax: 0.25,
    });
  }

  private async addHud(plan: GamePlan, language: 'en' | 'fa', jobId: string, ctx: Ctx, buttons: HudButton[], top = 56, width = 620): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const fa = language === 'fa';
    await node('.', 'CanvasLayer', 'HUD', { layer: 5 });
    await attach('HUD', 'hud', { rtl: fa, persian_digits: fa });
    await node('HUD', 'Label', 'Score', { ...hudCorner(fa ? 'right' : 'left', width, top), text: '', ...LABEL_STYLE });
    await node('HUD', 'Label', 'Status', { ...hudCorner(fa ? 'left' : 'right', width, top), text: '', ...LABEL_STYLE });
    await node('HUD', 'Label', 'Message', {
      anchor_left: 0, anchor_right: 1, anchor_top: 0.5, anchor_bottom: 0.5, offset_left: 40, offset_right: -40, offset_top: -110, offset_bottom: 110,
      horizontal_alignment: 1, vertical_alignment: 1, autowrap_mode: 3, text: '', ...LABEL_STYLE, 'theme_override_font_sizes/font_size': 46,
      'theme_override_constants/outline_size': 10,
    });
    const tint = { color: mixHex(plan.colors.light, '#ffffff', 0.5, 0.9) };
    for (const button of buttons) {
      await node('HUD', 'Control', button.name, button.box);
      await attach(`HUD/${button.name}`, 'touch_button', { action: button.action, icon: button.icon, tint });
    }
  }

  // --------------------------------------------------- platformer2d / runner2d

  private async addSideScene(plan: GamePlan, level: SideLevel, prompt: string, jobId: string, language: 'en' | 'fa', ctx: Ctx, seed: string): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const { colors } = plan;
    const ph = level.physics;
    const words = uiWords(language);
    const runner = level.genre === 'runner2d';
    await this.addBackdrop(plan, prompt, seed, jobId, ctx);

    await node('.', 'Node2D', 'Level');
    const accent = mixHex(colors.floor, colors.light, 0.45);
    for (let i = 0; i < level.platforms.length; i += 1) {
      const r = level.platforms[i];
      const name = `Platform${i + 1}`;
      await node('Level', 'StaticBody2D', name, { position: [r.x + r.w / 2, r.y + r.h / 2] });
      await node(`Level/${name}`, 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'rect2d', size: [r.w, r.h] } } });
      await attach(`Level/${name}`, 'block_2d', { size: [r.w, r.h], color: { color: colors.floor }, accent: { color: accent }, style: 'platform' });
    }
    for (let i = 0; i < level.hazards.length; i += 1) {
      const h = level.hazards[i];
      const name = `Hazard${i + 1}`;
      await node('Level', 'Area2D', name, { position: [h.x + h.w / 2, h.y + h.h / 2] });
      await node(`Level/${name}`, 'CollisionShape2D', 'Shape', {
        position: [0, HAZARD_INSET.top / 2], shape: { shape: { kind: 'rect2d', size: [Math.max(4, h.w - 2 * HAZARD_INSET.x), Math.max(4, h.h - HAZARD_INSET.top)] } },
      });
      await attach(`Level/${name}`, 'hazard_2d', { size: [h.w, h.h], color: { color: colors.obstacle }, style: h.style });
    }
    for (let i = 0; i < level.items.length; i += 1) {
      const it = level.items[i];
      const name = `Item${i + 1}`;
      await node('Level', 'Area2D', name, { position: [it.x, it.y] });
      await node(`Level/${name}`, 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'circle2d', radius: ITEM_RADIUS } } });
      await attach(`Level/${name}`, 'pickup_2d', { radius: ITEM_RADIUS, color: { color: colors.item }, shape: plan.itemShape });
    }
    // Invisible wall left of the first platform: the player cannot run off the start of the world
    // (found by the soak test; the autopilot only ever moves right, so the validated layout is unchanged).
    const first = level.platforms[0];
    await node('Level', 'StaticBody2D', 'LeftWall', { position: [first.x - 10, level.worldBottom - 2500] });
    await node('Level/LeftWall', 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'rect2d', size: [20, 5000] } } });
    const g = level.goal;
    await node('Level', 'Area2D', 'Goal', { position: [g.x + g.w / 2, g.y + g.h / 2] });
    await node('Level/Goal', 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'rect2d', size: [g.w, g.h] } } });
    await attach('Level/Goal', 'goal_2d', { height: g.h, color: { color: colors.item } });

    await node('.', 'CharacterBody2D', 'Player', { position: [level.spawn.x, level.spawn.y] });
    await node('Player', 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'rect2d', size: [ph.bodyW, ph.bodyH] } } });
    await attach('Player', 'player_side_2d', {
      run_speed: ph.runSpeed, jump_velocity: ph.jumpVelocity, gravity: ph.gravity, auto_run: runner,
      body_size: [ph.bodyW, ph.bodyH], color: { color: colors.player }, fall_limit: level.fallLimit,
    });
    const limits = sideWorld(level).cameraLimits;
    await node('Player', 'Camera2D', 'Camera', {
      position: runner ? [300, -80] : [120, -80], enabled: true, position_smoothing_enabled: true, position_smoothing_speed: 6,
      limit_left: limits.left, limit_right: limits.right, limit_bottom: limits.bottom,
    });

    const buttons = runner
      ? [{ name: 'TouchJump', action: 'ui_accept', icon: 'jump', box: touchBox('right', 40, 40, 150) }]
      : [
        { name: 'TouchLeft', action: 'ui_left', icon: 'left', box: touchBox('left', 30, 40, 130) },
        { name: 'TouchRight', action: 'ui_right', icon: 'right', box: touchBox('left', 180, 40, 130) },
        { name: 'TouchJump', action: 'ui_accept', icon: 'jump', box: touchBox('right', 40, 40, 150) },
      ];
    await this.addHud(plan, language, jobId, ctx, buttons);

    await node('.', 'Node', 'Game');
    await attach('Game', 'side_game_2d', {
      mode: runner ? 'runner' : 'platformer',
      player_path: { nodePath: '../Player' }, hud_path: { nodePath: '../HUD' },
      score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      item_label: plan.itemLabel, win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'باختی!' : 'Game over'),
      lives_word: words.lives, time_word: words.time, distance_word: words.distance, meter_word: words.meter, restart_hint: words.restart,
      lives: plan.lives, time_limit_seconds: runner ? 0 : plan.timeLimitSeconds,
      start_x: level.startX, finish_x: level.finishX, px_per_meter: RUNNER_PX_PER_METER,
      edge_lookahead: ph.edgeLookahead, hazard_lookahead: ph.hazardLookahead,
    });
    const world = sideWorld(level).cameraLimits;
    await this.addSoakProbe(jobId, ctx, level.genre, [world.left - 200, -4000, -1], [world.right + 400, level.fallLimit + 400, 1], 6);
  }

  // --------------------------------------------------------------- runner3d

  private async addRunner3dScene(plan: GamePlan, track: RunnerTrack, prompt: string, jobId: string, language: 'en' | 'fa', ctx: Ctx): Promise<void> {
    if (this.look) return this.addRunner3dScenePro(plan, track, jobId, language, ctx, this.look);
    const { node, attach } = this.nodeFn(jobId, ctx);
    const { colors } = plan;
    const ph = track.physics;
    const words = uiWords(language);
    const width = ph.laneCount * ph.laneWidth;
    const length = track.distance + 80;
    const centerZ = 30 - length / 2;
    let state = hashString(`deco:${jobId}:${plan.title}`) || 1;
    const rand = (): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };

    await node('.', 'WorldEnvironment', 'Environment', {
      environment: { environment: { background: colors.sky, ambient: colors.light, ambientEnergy: 0.6, fog: true, fogColor: colors.sky, fogDensity: plan.fog ? 0.03 : 0.015, glow: true } },
    });
    await node('.', 'DirectionalLight3D', 'Sun', { light_color: { color: colors.light }, light_energy: 1.15, shadow_enabled: false }, { rotationDegrees: [-50, 25, 0] });

    await node('.', 'Node3D', 'Track');
    await node('Track', 'CSGBox3D', 'Road', { size: [width + 1.2, 0.4, length], material: { material: { color: colors.floor, roughness: 0.85 } } }, { position: [0, -0.2, centerZ] });
    for (let i = 1; i < ph.laneCount; i += 1) {
      const x = (i - ph.laneCount / 2) * ph.laneWidth;
      await node('Track', 'CSGBox3D', `Stripe${i}`, { size: [0.08, 0.02, length], material: { material: { color: mixHex(colors.floor, colors.light, 0.6), emission: colors.light, emissionEnergy: 0.3 } } }, { position: [x, 0.01, centerZ] });
    }
    for (const [name, x] of [['RailLeft', -(width / 2 + 0.8)], ['RailRight', width / 2 + 0.8]] as Array<[string, number]>) {
      await node('Track', 'CSGBox3D', name, { size: [0.4, 0.5, length], material: { material: { color: colors.wall, roughness: 0.6 } } }, { position: [x, 0.25, centerZ] });
    }
    // Scenery pillars along both sides (decoration only).
    const pillars = Math.min(14, Math.floor(track.distance / 30));
    for (let i = 0; i < pillars; i += 1) {
      const z = -10 - i * (track.distance / Math.max(1, pillars));
      const h = 2 + rand() * 5;
      const side = i % 2 === 0 ? -1 : 1;
      await node('Track', 'CSGBox3D', `Pillar${i + 1}`, { size: [1.2, h, 1.2], material: { material: { color: mixHex(colors.wall, colors.sky, 0.25), roughness: 0.7 } } }, { position: [side * (width / 2 + 3 + rand() * 3), h / 2, Math.round(z * 100) / 100] });
    }
    // Finish gate.
    const finishZ = -track.distance;
    const gate = { color: colors.item, emission: colors.item, emissionEnergy: 1.2 };
    await node('Track', 'CSGBox3D', 'FinishLeft', { size: [0.4, 4, 0.4], material: { material: gate } }, { position: [-(width / 2 + 0.6), 2, finishZ] });
    await node('Track', 'CSGBox3D', 'FinishRight', { size: [0.4, 4, 0.4], material: { material: gate } }, { position: [width / 2 + 0.6, 2, finishZ] });
    await node('Track', 'CSGBox3D', 'FinishBar', { size: [width + 1.6, 0.5, 0.4], material: { material: gate } }, { position: [0, 4, finishZ] });
    await node('Track', 'CSGBox3D', 'FinishLine', { size: [width + 1.2, 0.03, 0.8], material: { material: { color: '#ffffff', emission: '#ffffff', emissionEnergy: 0.6 } } }, { position: [0, 0.02, finishZ] });

    await node('.', 'Node3D', 'Obstacles');
    const SIZE: Record<string, { size: [number, number, number]; y: number }> = {
      block: { size: [ph.laneWidth - 0.3, 1.9, 0.6], y: 0.95 },
      low: { size: [ph.laneWidth - 0.3, 0.7, 0.6], y: 0.35 },
      high: { size: [ph.laneWidth - 0.3, 0.7, 0.6], y: 1.45 },
    };
    let n = 0;
    for (const row of track.rows) {
      for (const o of row.obstacles) {
        n += 1;
        const spec = SIZE[o.kind];
        const color = o.kind === 'block' ? colors.obstacle : o.kind === 'low' ? mixHex(colors.obstacle, colors.light, 0.3) : mixHex(colors.obstacle, colors.wall, 0.5);
        await node('Obstacles', 'CSGBox3D', `Obstacle${n}`, { size: spec.size, material: { material: { color, roughness: 0.5 } } }, { position: [laneX(ph, o.lane), spec.y, o.z] });
        await attach(`Obstacles/Obstacle${n}`, 'runner_obstacle', { kind: o.kind, depth: 0.6 });
      }
    }

    await node('.', 'Node3D', 'Coins');
    const material = { color: colors.item, emission: colors.item, emissionEnergy: 1.4, roughness: 0.3 };
    const coinMesh: Props = plan.itemShape === 'sphere' ? { kind: 'sphere', radius: 0.3, material }
      : plan.itemShape === 'box' ? { kind: 'box', size: [0.45, 0.45, 0.45], material }
        : plan.itemShape === 'prism' ? { kind: 'prism', size: [0.5, 0.6, 0.25], material }
          : { kind: 'torus', inner: 0.16, outer: 0.38, material };
    for (let i = 0; i < track.coins.length; i += 1) {
      const c = track.coins[i];
      await node('Coins', 'MeshInstance3D', `Coin${i + 1}`, { mesh: { mesh: coinMesh } }, { position: [laneX(ph, c.lane), c.y, c.z] });
      await attach(`Coins/Coin${i + 1}`, 'runner_pickup');
    }

    await node('.', 'Node3D', 'Player');
    await node('Player', 'Node3D', 'Body');
    await node('Player/Body', 'MeshInstance3D', 'Torso', { mesh: { mesh: { kind: 'capsule', radius: 0.38, height: 1.3, material: { color: colors.player, roughness: 0.4 } } } }, { position: [0, 0.65, 0] });
    await node('Player/Body', 'MeshInstance3D', 'Head', { mesh: { mesh: { kind: 'sphere', radius: 0.26, material: { color: mixHex(colors.player, '#ffffff', 0.35), roughness: 0.4 } } } }, { position: [0, 1.5, 0] });
    await attach('Player', 'runner_player_3d', {
      forward_speed: ph.forwardSpeed, max_speed: ph.maxSpeed, speed_gain: ph.speedGain, lane_width: ph.laneWidth, lane_count: ph.laneCount,
      lane_change_speed: ph.laneChangeSpeed, jump_velocity: ph.jumpVelocity, gravity: ph.gravity, slide_time: ph.slideTime,
    });
    await node('.', 'Camera3D', 'Camera', { fov: 65, current: true, far: 220 }, { position: [0, 3.6, 6.5] });
    await attach('Camera', 'follow_camera_3d', { target_path: { nodePath: '../Player' }, offset: [0, 3.6, 6.5], smoothing: 9 });

    await this.addHud(plan, language, jobId, ctx, []);
    await node('.', 'Node', 'Game');
    await attach('Game', 'runner_manager', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, message_label_path: { nodePath: '../HUD/Message' },
      player_path: { nodePath: '../Player' }, finish_z: finishZ,
      item_label: plan.itemLabel, win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'برخورد کردی!' : 'You crashed!'),
      distance_word: words.distance, meter_word: words.meter, restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): random lane changes, jumps and slides, restarting through the real end-screen path after each crash or finish.
    const reachX = width / 2 + 3;
    await this.addSoakProbe(jobId, ctx, 'runner3d', [-reachX, -3, -(track.distance + 60)], [reachX, 40, 30], 0.3);
    void prompt;
  }

  /**
   * runner3d with the pro CC0 look. Obstacles stay Node3D + vetted runner_obstacle (hit test by position,
   * identical headless and in the browser); the CC0 model under each one is only its visual, fitted to the
   * same box the classic scene drew. The hero is a Kenney animated character (run / jump / crouch on slide / die).
   */
  private async addRunner3dScenePro(plan: GamePlan, track: RunnerTrack, jobId: string, language: 'en' | 'fa', ctx: Ctx, look: ResolvedLook): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const { colors } = plan;
    const ph = track.physics;
    const words = uiWords(language);
    const width = ph.laneCount * ph.laneWidth;
    const length = track.distance + 80;
    const centerZ = 30 - length / 2;
    let state = hashString(`deco:${jobId}:${plan.title}`) || 1;
    const rand = (): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
    const r2 = (v: number): number => Math.round(v * 100) / 100;

    await node('.', 'WorldEnvironment', 'Environment', {
      environment: { environment: { background: colors.sky, ambient: colors.light, ambientEnergy: 0.6, glow: true } },
    });
    await node('.', 'DirectionalLight3D', 'Sun', { light_color: { color: mixHex(colors.light, '#ffffff', 0.6) }, light_energy: look.light.sunEnergy, shadow_enabled: true }, { rotationDegrees: [-48, 30, 0] });

    // The field around the track takes the theme's ground texture; the road and its rails take the wall texture.
    await node('.', 'Node3D', 'Ground');
    await node('Ground', 'CSGBox3D', 'Field', { size: [width + 80, 0.4, length + 120], material: { material: { color: colors.floor } } }, { position: [0, -0.32, centerZ] });
    await node('.', 'Node3D', 'Walls');
    await node('Walls', 'CSGBox3D', 'Road', { size: [width + 1.2, 0.4, length], material: { material: { color: colors.floor, roughness: 0.85 } } }, { position: [0, -0.2, centerZ] });
    for (const [name, x] of [['RailLeft', -(width / 2 + 0.8)], ['RailRight', width / 2 + 0.8]] as Array<[string, number]>) {
      await node('Walls', 'CSGBox3D', name, { size: [0.5, 0.6, length], material: { material: { color: colors.wall, roughness: 0.6 } } }, { position: [x, 0.3, centerZ] });
    }
    await node('.', 'Node3D', 'Track');
    for (let i = 1; i < ph.laneCount; i += 1) {
      const x = (i - ph.laneCount / 2) * ph.laneWidth;
      await node('Track', 'CSGBox3D', `Stripe${i}`, { size: [0.08, 0.02, length], material: { material: { color: mixHex(colors.floor, colors.light, 0.7), emission: colors.light, emissionEnergy: 0.5 } } }, { position: [x, 0.01, centerZ] });
    }
    // Decoration props on both sides of the road (visual only).
    await node('.', 'Node3D', 'Decor');
    const propSlots = ['prop_a', 'prop_b', 'prop_c', 'prop_d'];
    const decor = Math.min(40, Math.floor(track.distance / 9));
    for (let i = 0; i < decor; i += 1) {
      const z = 20 - i * ((track.distance + 40) / Math.max(1, decor)) - rand() * 4;
      const side = i % 2 === 0 ? -1 : 1;
      const h = propHeight(look.props[i % 4], rand());
      await node('Decor', 'Node3D', `Prop${i + 1}`, undefined, { position: [r2(side * (width / 2 + 2.6 + rand() * 6)), 0, r2(z)] });
      await attach(`Decor/Prop${i + 1}`, 'pro_model_3d', { slot: propSlots[i % 4], fit_size: [0, h, 0], yaw_degrees: Math.round(rand() * 360) });
    }
    // Finish gate (emissive: the glow pass makes it shine).
    const finishZ = -track.distance;
    const gate = { color: colors.item, emission: colors.item, emissionEnergy: 2.2 };
    await node('Track', 'CSGBox3D', 'FinishLeft', { size: [0.4, 4, 0.4], material: { material: gate } }, { position: [-(width / 2 + 0.6), 2, finishZ] });
    await node('Track', 'CSGBox3D', 'FinishRight', { size: [0.4, 4, 0.4], material: { material: gate } }, { position: [width / 2 + 0.6, 2, finishZ] });
    await node('Track', 'CSGBox3D', 'FinishBar', { size: [width + 1.6, 0.5, 0.4], material: { material: gate } }, { position: [0, 4, finishZ] });
    await node('Track', 'CSGBox3D', 'FinishLine', { size: [width + 1.2, 0.03, 0.8], material: { material: { color: '#ffffff', emission: '#ffffff', emissionEnergy: 1.2 } } }, { position: [0, 0.02, finishZ] });

    await node('.', 'Node3D', 'Obstacles');
    const SPEC: Record<string, { size: [number, number, number]; y: number; slot: string; stretch: boolean }> = {
      block: { size: [ph.laneWidth - 0.3, 1.9, 0.9], y: 0, slot: 'obstacle_a', stretch: false },
      low: { size: [ph.laneWidth - 0.3, 0.7, 0.6], y: 0, slot: 'obstacle_b', stretch: true },
      high: { size: [ph.laneWidth - 0.3, 0.6, 0.5], y: 1.15, slot: 'obstacle_c', stretch: true },
    };
    let n = 0;
    for (const row of track.rows) {
      for (const o of row.obstacles) {
        n += 1;
        const spec = SPEC[o.kind];
        const name = `Obstacle${n}`;
        await node('Obstacles', 'Node3D', name, undefined, { position: [laneX(ph, o.lane), 0, o.z] });
        await attach(`Obstacles/${name}`, 'runner_obstacle', { kind: o.kind, depth: 0.6 });
        await node(`Obstacles/${name}`, 'Node3D', 'Visual', undefined, { position: [0, spec.y, 0] });
        await attach(`Obstacles/${name}/Visual`, 'pro_model_3d', { slot: spec.slot, fit_size: spec.size, stretch: spec.stretch });
        if (o.kind === 'high') {
          // Two posts carry the bar the hero slides under.
          for (const [post, dx] of [['PostL', -(ph.laneWidth / 2 - 0.2)], ['PostR', ph.laneWidth / 2 - 0.2]] as Array<[string, number]>) {
            await node(`Obstacles/${name}`, 'CSGCylinder3D', post, { radius: 0.07, height: 1.75, sides: 8, material: { material: { color: colors.wall, metallic: 0.6, roughness: 0.35 } } }, { position: [dx, 0.875, 0] });
          }
        }
      }
    }

    await node('.', 'Node3D', 'Coins');
    for (let i = 0; i < track.coins.length; i += 1) {
      const c = track.coins[i];
      await node('Coins', 'Node3D', `Coin${i + 1}`, undefined, { position: [laneX(ph, c.lane), c.y, c.z] });
      await node(`Coins/Coin${i + 1}`, 'Node3D', 'Visual');
      await attach(`Coins/Coin${i + 1}/Visual`, 'pro_model_3d', { slot: 'pickup', fit_size: [0.7, 0.7, 0.7], y_offset: -0.35 });
      await attach(`Coins/Coin${i + 1}`, 'runner_pickup');
    }

    await node('.', 'Node3D', 'Player');
    await node('Player', 'Node3D', 'Body');
    const anims = heroAnims(look);
    await node('Player/Body', 'Node3D', 'Visual');
    await attach('Player/Body/Visual', 'pro_model_3d', {
      slot: 'hero', fit_size: [0, 1.75, 0], animate: true, face_motion: true, yaw_degrees: 180,
      anim_idle: anims.idle || 'idle', anim_run: anims.run || 'sprint', anim_walk: anims.walk || 'walk', anim_jump: anims.jump || 'jump', anim_fall: anims.fall || 'fall', anim_die: anims.die || 'die',
    });
    await attach('Player', 'runner_player_3d', {
      forward_speed: ph.forwardSpeed, max_speed: ph.maxSpeed, speed_gain: ph.speedGain, lane_width: ph.laneWidth, lane_count: ph.laneCount,
      lane_change_speed: ph.laneChangeSpeed, jump_velocity: ph.jumpVelocity, gravity: ph.gravity, slide_time: ph.slideTime,
    });
    await node('.', 'Camera3D', 'Camera', { fov: 62, current: true, far: 300 }, { position: [0, 3.4, 6.8] });
    await attach('Camera', 'follow_camera_3d', { target_path: { nodePath: '../Player' }, offset: [0, 3.4, 6.8], smoothing: 9 });

    await this.addHud(plan, language, jobId, ctx, []);
    await node('.', 'Node', 'Game');
    await attach('Game', 'runner_manager', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, message_label_path: { nodePath: '../HUD/Message' },
      player_path: { nodePath: '../Player' }, finish_z: finishZ,
      item_label: plan.itemLabel, win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'برخورد کردی!' : 'You crashed!'),
      distance_word: words.distance, meter_word: words.meter, restart_hint: words.restart,
    });
    await this.addProWorld(jobId, ctx, plan, look, { groundUv: 0.3, wallUv: 0.6, shadowDistance: 45, skyRotation: Math.round(rand() * 360) });
    await this.addProFx(jobId, ctx, plan, this.mediaSpec, '../Player');
    const reachX = width / 2 + 3;
    await this.addSoakProbe(jobId, ctx, 'runner3d', [-reachX, -3, -(track.distance + 60)], [reachX, 40, 30], 0.3);
  }

  // ------------------------------------------------------ topdown_shooter2d

  private async addShooterScene(plan: GamePlan, arena: ShooterArena, prompt: string, jobId: string, language: 'en' | 'fa', ctx: Ctx, seed: string): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const { colors } = plan;
    const words = uiWords(language);
    const tun = arena.tuning;
    await this.addBackdrop(plan, prompt, seed, jobId, ctx);

    await node('.', 'Node2D', 'Level');
    const walls = shooterWalls(arena);
    const blocks: Array<{ r: typeof walls[number]; style: string; color: string }> = [
      ...walls.map((r) => ({ r, style: 'wall', color: colors.wall })),
      ...arena.obstacles.map((r) => ({ r, style: 'crate', color: colors.obstacle })),
    ];
    for (let i = 0; i < blocks.length; i += 1) {
      const { r, style, color } = blocks[i];
      const name = `${style === 'wall' ? 'Wall' : 'Block'}${i + 1}`;
      await node('Level', 'StaticBody2D', name, { position: [r.x + r.w / 2, r.y + r.h / 2] });
      await node(`Level/${name}`, 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'rect2d', size: [r.w, r.h] } } });
      await attach(`Level/${name}`, 'block_2d', { size: [r.w, r.h], color: { color }, accent: { color: mixHex(color, colors.light, 0.5) }, style });
    }
    await node('.', 'Node2D', 'Spawns');
    for (let i = 0; i < arena.spawns.length; i += 1) {
      await node('Spawns', 'Node2D', `Spawn${i + 1}`, { position: [arena.spawns[i].x, arena.spawns[i].y] });
    }
    await node('.', 'CharacterBody2D', 'Player', { position: [arena.playerSpawn.x, arena.playerSpawn.y] });
    await node('Player', 'CollisionShape2D', 'Shape', { shape: { shape: { kind: 'circle2d', radius: arena.playerRadius } } });
    await attach('Player', 'player_top_2d', { move_speed: tun.moveSpeed, radius: arena.playerRadius, color: { color: colors.player } });
    await node('.', 'Camera2D', 'Camera', { position: [arena.arena.x + arena.arena.w / 2, arena.arena.y + arena.arena.h / 2 - 20], enabled: true });

    await node('.', 'Node2D', 'Game', { z_index: 5 });
    await this.addHud(plan, language, jobId, ctx, [
      { name: 'TouchUp', action: 'ui_up', icon: 'up', box: touchBox('left', 120, 200, 90) },
      { name: 'TouchLeft', action: 'ui_left', icon: 'left', box: touchBox('left', 25, 110, 90) },
      { name: 'TouchRight', action: 'ui_right', icon: 'right', box: touchBox('left', 215, 110, 90) },
      { name: 'TouchDown', action: 'ui_down', icon: 'down', box: touchBox('left', 120, 20, 90) },
      { name: 'TouchFire', action: 'sina_fire', icon: 'fire', box: touchBox('right', 40, 50, 150) },
    ]);
    await attach('Game', 'shooter_game_2d', {
      player_path: { nodePath: '../Player' }, hud_path: { nodePath: '../HUD' },
      score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      spawns_path: { nodePath: '../Spawns' },
      arena_pos: [arena.arena.x, arena.arena.y], arena_size: [arena.arena.w, arena.arena.h], cell: arena.cell,
      waves: arena.waves, first_wave: tun.firstWave, wave_growth: tun.waveGrowth, spawn_interval: tun.spawnInterval,
      enemy_speed: tun.enemySpeed, enemy_hp: tun.enemyHp, enemy_radius: tun.enemyRadius,
      enemy_color: { color: colors.obstacle === colors.wall ? mixHex(colors.obstacle, '#ff3050', 0.6) : mixHex(colors.obstacle, '#ff3050', 0.35) },
      bullet_color: { color: colors.item },
      player_health: tun.playerHealth, fire_interval: tun.fireInterval, bullet_speed: tun.bulletSpeed,
      win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'باختی!' : 'Game over'),
      score_word: words.score, wave_word: words.wave, health_word: words.health, restart_hint: words.restart,
    });
    const a = arena.arena;
    await this.addSoakProbe(jobId, ctx, 'topdown_shooter2d', [a.x - 40, a.y - 40, -1], [a.x + a.w + 40, a.y + a.h + 40, 1], 6);
  }
}
