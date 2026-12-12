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
import { EngineLayer } from '../../engine';
import { ASSET_MANIFEST_RES, LIBRARY_ASSETS } from '../../engine/catalog/assets';
import { Diagnostic, LIBRARY_ASSET_IDS, LibraryAssetId, ToolResult, VettedScriptId } from '../../engine/types';
import { extractJson } from '../../website/v2/llmJson';
import {
  GAME_GENRES, GameGenre, GamePlan, GamePromptInput, PLAN_SYSTEM_PROMPT, detectGameLanguage, gamePlanSchema, heuristicPlan, layoutPositions, planUserPrompt,
  themeForPrompt,
} from './gamePlan';
import {
  HAZARD_INSET, ITEM_RADIUS, RUNNER_PX_PER_METER, ShooterArena, SideLevel, generateShooterArena, generateSideLevel, shooterWalls, sideWorld,
} from './levels2d';
import { controlsHint, uiWords } from './uiText';
import { BuildScore, PromptMatch, buildScore, promptMatchForBuild } from './buildScore';
import { SoakReport, evaluateSoak, soakSeconds, soakSeed } from './soak';
import { THEMES, genreSignal } from './gamePlan';
import { readPromptIntent } from './promptIntent';

export const GODOT_GAME_ENGINE = 'godot4';
export type TextGenerate = (args: { system: string; prompt: string; temperature?: number; maxOutputTokens?: number }) => Promise<string>;
export type BuildReport = (percentage: number, stage: string) => Promise<void> | void;

export class GodotBuildError extends Error {
  readonly retryable = false;
  /** Stored on the failed job (job.error.details): build score and soak report when known. */
  details?: Record<string, unknown>;
  constructor(public readonly code: string, message: string, public readonly diagnostics: Diagnostic[] = []) {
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
}

export interface GodotGameBuildResult {
  plan: GamePlan;
  layout: GameLayoutSummary;
  planSource: 'model' | 'keywords' | 'edit';
  planProvider?: string;
  language: 'en' | 'fa';
  engineVersion: string | null;
  projectFiles: Record<string, string>;
  export: Record<string, unknown>;
  selfTest: { passed: boolean; markers: string[]; durationMs?: number; peakRssMb?: number };
  soak: SoakReport;
  buildScore: BuildScore;
  packageZip: { sha256: string; sizeBytes: number };
  timings: Record<string, number>;
  toolCalls: number;
  diagnostics: Diagnostic[];
  warnings: string[];
}

const MAIN = 'res://scenes/main.tscn';

/** Vetted scripts each genre copies into its project. */
export const GENRE_SCRIPTS: Record<GameGenre, VettedScriptId[]> = {
  arena3d: ['player_3d', 'follow_camera_3d', 'collectible_3d', 'spinner_3d', 'game_manager', 'hud', 'soak_probe'],
  platformer2d: ['hud', 'touch_button', 'backdrop_2d', 'block_2d', 'pickup_2d', 'hazard_2d', 'goal_2d', 'player_side_2d', 'side_game_2d', 'soak_probe'],
  runner2d: ['hud', 'touch_button', 'backdrop_2d', 'block_2d', 'pickup_2d', 'hazard_2d', 'goal_2d', 'player_side_2d', 'side_game_2d', 'soak_probe'],
  topdown_shooter2d: ['hud', 'touch_button', 'backdrop_2d', 'block_2d', 'player_top_2d', 'shooter_game_2d', 'soak_probe'],
};

/** arena3d keeps the script paths E1 games were built with. */
const LEGACY_SCRIPT_PATHS: Partial<Record<VettedScriptId, string>> = {
  player_3d: 'res://scripts/player.gd', follow_camera_3d: 'res://scripts/follow_camera.gd', collectible_3d: 'res://scripts/collectible.gd',
  spinner_3d: 'res://scripts/spinner.gd', game_manager: 'res://scripts/game_manager.gd',
};
const scriptRes = (id: VettedScriptId): string => LEGACY_SCRIPT_PATHS[id] || `res://scripts/${id}.gd`;

type Ctx = { userId: string; jobId: string; deadline: number };
type Props = Record<string, unknown>;

/** Mix two #RRGGBB colours (t = 0 → a, 1 → b), with an optional alpha (0..1). */
export function mixHex(a: string, b: string, t: number, alpha?: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const hex = pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
  return `#${hex}${alpha === undefined ? '' : Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
}

const LABEL_STYLE: Props = {
  'theme_override_font_sizes/font_size': 30, 'theme_override_colors/font_color': { color: '#ffffff' },
  'theme_override_colors/font_outline_color': { color: '#000000' }, 'theme_override_constants/outline_size': 6,
};

/** A HUD label pinned to the top-left or top-right corner (anchors, so it follows any screen shape). */
function hudCorner(side: 'left' | 'right', width: number): Props {
  return side === 'left'
    ? { anchor_left: 0, anchor_right: 0, anchor_top: 0, anchor_bottom: 0, offset_left: 24, offset_right: 24 + width, offset_top: 56, offset_bottom: 104, horizontal_alignment: 0 }
    : { anchor_left: 1, anchor_right: 1, anchor_top: 0, anchor_bottom: 0, offset_left: -24 - width, offset_right: -24, offset_top: 56, offset_bottom: 104, horizontal_alignment: 2 };
}

/** Touch button box anchored to a bottom corner. x/y are offsets from that corner (y measured up). */
function touchBox(corner: 'left' | 'right', x: number, y: number, size: number): Props {
  const top = { anchor_top: 1, anchor_bottom: 1, offset_top: -y - size, offset_bottom: -y };
  return corner === 'left'
    ? { anchor_left: 0, anchor_right: 0, offset_left: x, offset_right: x + size, ...top }
    : { anchor_left: 1, anchor_right: 1, offset_left: -x - size, offset_right: -x, ...top };
}

export class GodotGameBuilder {
  private toolCalls = 0;

  constructor(private readonly engine: EngineLayer) {}

  async plan(input: GamePromptInput, generate?: { fn: TextGenerate; provider: string }): Promise<{ plan: GamePlan; source: 'model' | 'keywords'; provider?: string; warning?: string }> {
    const keywordPlan = (): GamePlan => heuristicPlan(input.prompt, input.language === 'auto' ? undefined : input.language);
    if (generate) {
      try {
        const text = await generate.fn({ system: PLAN_SYSTEM_PROMPT, prompt: planUserPrompt(input.prompt), temperature: 0.6, maxOutputTokens: 900 });
        const parsed = gamePlanSchema.safeParse(extractJson(text));
        if (parsed.success) {
          // The model must respect what the prompt rules out ("without enemies" is never a shooter).
          if (genreSignal(input.prompt).excluded.includes(parsed.data.genre)) {
            return { plan: keywordPlan(), source: 'keywords', warning: `Model plan chose ${parsed.data.genre}, which the prompt rules out; keyword planner used.` };
          }
          const intent = readPromptIntent(input.prompt);
          const plan = { ...parsed.data };
          if (intent.negated.has('hazards')) plan.hazards = false;
          if (intent.negated.has('timer')) plan.timeLimitSeconds = 0;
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
    if (this.toolCalls > 400) throw new GodotBuildError('BUDGET_EXCEEDED', 'Engine tool-call budget exhausted');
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
    /** Edit jobs: the plan is already decided (no planner, no model). */
    planOverride?: { plan: GamePlan; source: 'edit'; warnings?: string[] };
    /** Layout seed (edit jobs keep their parent's seed so the level stays familiar). */
    seed?: string;
    /** Edit jobs: game language from the parent. */
    language?: 'en' | 'fa';
    /** Prompt-match check for the build score (default: the prompt vs the plan). */
    promptMatch?: (plan: GamePlan, layout: GameLayoutSummary) => PromptMatch;
  }): Promise<GodotGameBuildResult> {
    const { jobId, userId, input } = args;
    const report = args.report || (() => undefined);
    const ctx: Ctx = { userId, jobId, deadline: Date.now() + (args.timeBudgetMs ?? 10 * 60 * 1000) };
    const timings: Record<string, number> = {};
    const warnings: string[] = [];
    const t = (): number => Date.now();
    let mark = t();
    const lap = (label: string): void => { const now = t(); timings[label] = now - mark; mark = now; };

    await report(15, 'planning_game');
    const planned: { plan: GamePlan; source: 'model' | 'keywords' | 'edit'; provider?: string; warning?: string } = args.planOverride
      ? { plan: args.planOverride.plan, source: 'edit' }
      : await this.plan(input, args.generate);
    if (planned.warning) warnings.push(planned.warning);
    if (args.planOverride?.warnings) warnings.push(...args.planOverride.warnings);
    const plan = planned.plan;
    const language = args.language || (input.language === 'auto' ? detectGameLanguage(input.prompt) : input.language);
    lap('planMs');
    const scoreFor = (layoutSummary: GameLayoutSummary | undefined, builds: boolean, soakClean: boolean): BuildScore => buildScore(builds, soakClean,
      args.promptMatch && layoutSummary ? args.promptMatch(plan, layoutSummary) : promptMatchForBuild(input.prompt, plan, layoutSummary, language));
    const failWith = (error: GodotBuildError, layoutSummary?: GameLayoutSummary, soak?: SoakReport): GodotBuildError => {
      error.details = { buildScore: scoreFor(layoutSummary, false, false), plan, ...(soak ? { soak } : {}) };
      return error;
    };

    // Seeded layout first: a layout that cannot be validated fails before Godot starts.
    const seed = args.seed || `${jobId}:${plan.title}`;
    let side: SideLevel | null = null;
    let arena: ShooterArena | null = null;
    try {
      if (plan.genre === 'platformer2d' || plan.genre === 'runner2d') side = generateSideLevel(plan, seed);
      if (plan.genre === 'topdown_shooter2d') arena = generateShooterArena(plan, seed);
    } catch (error) {
      throw failWith(new GodotBuildError('LAYOUT_INVALID', (error as Error).message));
    }
    if (side && side.genre === 'platformer2d' && side.platforms.length < plan.levelLength) warnings.push(`Level shortened to ${side.platforms.length} platforms to fit the self-test time budget.`);
    if (side && side.items.length < side.requestedItems) warnings.push(`Placed ${side.items.length} of ${side.requestedItems} collectibles (no more safe spots on this level).`);
    if (arena && arena.waves < plan.waves) warnings.push(`Waves reduced to ${arena.waves} to fit the self-test time budget.`);
    lap('layoutMs');
    const layout: GameLayoutSummary = side
      ? { genre: plan.genre, seed, platforms: side.platforms.length, hazards: side.hazards.length, collectibles: side.items.length, referenceFrames: side.referenceFrames }
      : arena
        ? { genre: plan.genre, seed, obstacles: arena.obstacles.length, spawns: arena.spawns.length, waves: arena.waves, estimatedFrames: arena.estimatedFrames }
        : { genre: plan.genre, seed, collectibles: plan.collectibleCount };

    // Fresh project per job (a retried job starts clean).
    const ws = this.engine.godot.workspace({ userId }, jobId);
    if (ws.exists()) ws.remove();

    await report(25, 'creating_godot_project');
    await this.tool('engine.project_create', { projectId: jobId, template: plan.genre === 'arena3d' ? 'empty_3d' : 'empty_2d', name: plan.title }, ctx);
    for (const template of GENRE_SCRIPTS[plan.genre]) {
      await this.tool('engine.script_from_template', { projectId: jobId, template, path: scriptRes(template) }, ctx);
    }
    await this.tool('engine.asset_from_library', { projectId: jobId, asset: 'font_vazirmatn' }, ctx);
    lap('projectMs');

    await report(40, 'building_scene');
    if (side) await this.addSideScene(plan, side, input.prompt, jobId, language, ctx, seed);
    else if (arena) await this.addShooterScene(plan, arena, input.prompt, jobId, language, ctx, seed);
    else await this.addArenaScene(plan, jobId, language, ctx, seed);
    lap('sceneMs');

    await report(55, 'checking_scripts');
    await this.tool('engine.script_check', { projectId: jobId }, ctx);
    lap('scriptCheckMs');

    await report(65, 'running_headless_self_test');
    const frames = side ? Math.min(3600, side.referenceFrames + 900) : arena ? 3600 : 1800;
    const run = await this.tool('engine.run_headless', { projectId: jobId, frames, fixedFps: 60, timeoutMs: plan.genre === 'arena3d' ? 30000 : 60000, selfTest: true }, ctx);
    const markers = ((run.data as any)?.markers || []) as string[];
    const passed = markers.some((m) => m.startsWith('SINA_AUTOTEST_PASS'));
    if (!passed) {
      const failure = markers.find((m) => m.startsWith('SINA_AUTOTEST_FAIL'));
      const what = plan.genre === 'arena3d' ? 'not all pickups could be collected' : failure ? failure.replace('SINA_AUTOTEST_FAIL ', '') : 'the autopilot did not finish';
      throw failWith(new GodotBuildError('SELF_TEST_FAILED', `The generated ${plan.genre} game did not pass its headless self-test (${what}).`, [
        { severity: 'error', source: 'test', message: `markers: ${markers.join(' | ') || 'none'}` },
      ]), layout);
    }
    lap('selfTestMs');

    await report(80, 'exporting_web_build');
    const exported = await this.tool('engine.export_web', {
      projectId: jobId,
      page: { title: plan.title, subtitle: plan.tagline || undefined, language, controlsHint: controlsHint(plan.genre, language) },
    }, ctx);
    lap('exportMs');

    // Soak gate: play the exported pack with seeded random + scripted inputs; only a clean soak completes the job.
    await report(86, 'soak_testing');
    const soak = await this.soak(jobId, ctx);
    lap('soakMs');
    if (!soak.clean) {
      throw failWith(new GodotBuildError('SOAK_FAILED', `The ${plan.genre} game failed its soak test: ${soak.reason}.`, [
        { severity: 'error', source: 'test', message: `soak seed ${soak.seed}: ${soak.reason}` },
      ]), layout, soak);
    }

    await report(92, 'packaging_project');
    const pkg = await this.tool('engine.project_package', { projectId: jobId }, ctx);
    lap('packageMs');

    const projectFiles: Record<string, string> = {};
    for (const file of ws.listFiles()) {
      if (/\.(tscn|gd|godot|tres|json|txt)$/.test(file.res) && file.size <= 256 * 1024) projectFiles[file.res] = fs.readFileSync(file.abs, 'utf8');
    }
    logger.info(`[GodotGameBuilder] ${jobId} built ${plan.genre} "${plan.title}" (${this.toolCalls} tool calls, plan=${planned.source})`);
    return {
      plan,
      layout,
      planSource: planned.source,
      planProvider: planned.provider,
      language,
      engineVersion: this.engine.godot.engineVersion(),
      projectFiles,
      export: exported.data as Record<string, unknown>,
      selfTest: { passed, markers, durationMs: (run.data as any)?.durationMs, peakRssMb: (run.data as any)?.peakRssMb },
      soak,
      buildScore: scoreFor(layout, true, soak.clean),
      packageZip: { sha256: (pkg.data as any).sha256, sizeBytes: (pkg.data as any).sizeBytes },
      timings,
      toolCalls: this.toolCalls,
      diagnostics: [...(run.diagnostics || []), ...(exported.diagnostics || [])].filter((d) => d.severity !== 'info'),
      warnings,
    };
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
    await this.tool('engine.export_web', {
      projectId: jobId,
      page: { title: args.title, subtitle: args.subtitle, language: args.language, ...(args.genre && (GAME_GENRES as readonly string[]).includes(args.genre) ? { controlsHint: controlsHint(args.genre, args.language || 'en') } : {}) },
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

  private async addArenaScene(plan: GamePlan, jobId: string, language: 'en' | 'fa', ctx: Ctx, seed: string): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const A = plan.arenaSize;
    const { colors } = plan;

    await node('.', 'WorldEnvironment', 'Environment', {
      environment: { environment: { background: colors.sky, ambient: colors.light, ambientEnergy: 0.55, fog: plan.fog, fogColor: colors.sky, fogDensity: 0.012, glow: true } },
    });
    await node('.', 'DirectionalLight3D', 'Sun', { light_color: { color: colors.light }, light_energy: 1.1, shadow_enabled: false }, { rotationDegrees: [-55, 35, 0] });
    await node('.', 'CSGBox3D', 'Floor', { size: [A, 1, A], use_collision: true, material: { material: { color: colors.floor, roughness: 0.9 } } }, { position: [0, -0.5, 0] });
    const walls: Array<[string, [number, number, number], [number, number, number]]> = [
      ['WallNorth', [0, 1, -A / 2], [A, 2, 1]], ['WallSouth', [0, 1, A / 2], [A, 2, 1]],
      ['WallWest', [-A / 2, 1, 0], [1, 2, A]], ['WallEast', [A / 2, 1, 0], [1, 2, A]],
    ];
    for (const [name, position, size] of walls) {
      await node('.', 'CSGBox3D', name, { size, use_collision: true, material: { material: { color: colors.wall } } }, { position });
    }

    const layout = layoutPositions(plan, seed);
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
      time_limit_seconds: plan.timeLimitSeconds,
    });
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

  private async addHud(plan: GamePlan, language: 'en' | 'fa', jobId: string, ctx: Ctx, buttons: Array<{ name: string; action: string; icon: string; box: Props }>): Promise<void> {
    const { node, attach } = this.nodeFn(jobId, ctx);
    const fa = language === 'fa';
    await node('.', 'CanvasLayer', 'HUD', { layer: 5 });
    await attach('HUD', 'hud', { rtl: fa, persian_digits: fa });
    await node('HUD', 'Label', 'Score', { ...hudCorner(fa ? 'right' : 'left', 620), text: '', ...LABEL_STYLE });
    await node('HUD', 'Label', 'Status', { ...hudCorner(fa ? 'left' : 'right', 620), text: '', ...LABEL_STYLE });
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
