/**
 * One prompt → playable Godot 4 web game, built only through the SINA engine
 * tools (ToolRegistry), the same contract the E2 agent will use.
 *
 * Stages: plan (LLM data or keyword planner) → project_create → vetted scripts
 * → scene nodes → script_check → run_headless (self-test proves the game is
 * winnable) → export_web (pack + headless boot check) → project_package.
 * A failed gate fails the build honestly with the engine's diagnostics.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import logger from '../../utils/logger';
import { EngineLayer } from '../../engine';
import { Diagnostic, ToolResult } from '../../engine/types';
import { extractJson } from '../../website/v2/llmJson';
import {
  GamePlan, GamePromptInput, PLAN_SYSTEM_PROMPT, detectGameLanguage, gamePlanSchema, heuristicPlan, layoutPositions, planUserPrompt,
} from './gamePlan';

export const GODOT_GAME_ENGINE = 'godot4';
export type TextGenerate = (args: { system: string; prompt: string; temperature?: number; maxOutputTokens?: number }) => Promise<string>;
export type BuildReport = (percentage: number, stage: string) => Promise<void> | void;

export class GodotBuildError extends Error {
  readonly retryable = false;
  constructor(public readonly code: string, message: string, public readonly diagnostics: Diagnostic[] = []) {
    super(message);
    this.name = 'GodotBuildError';
  }
}

export interface GodotGameBuildResult {
  plan: GamePlan;
  planSource: 'model' | 'keywords';
  planProvider?: string;
  language: 'en' | 'fa';
  engineVersion: string | null;
  projectFiles: Record<string, string>;
  export: Record<string, unknown>;
  selfTest: { passed: boolean; markers: string[]; durationMs?: number; peakRssMb?: number };
  packageZip: { sha256: string; sizeBytes: number };
  timings: Record<string, number>;
  toolCalls: number;
  diagnostics: Diagnostic[];
  warnings: string[];
}

const MAIN = 'res://scenes/main.tscn';

export class GodotGameBuilder {
  private toolCalls = 0;

  constructor(private readonly engine: EngineLayer) {}

  async plan(input: GamePromptInput, generate?: { fn: TextGenerate; provider: string }): Promise<{ plan: GamePlan; source: 'model' | 'keywords'; provider?: string; warning?: string }> {
    if (generate) {
      try {
        const text = await generate.fn({ system: PLAN_SYSTEM_PROMPT, prompt: planUserPrompt(input.prompt), temperature: 0.6, maxOutputTokens: 700 });
        const parsed = gamePlanSchema.safeParse(extractJson(text));
        if (parsed.success) return { plan: parsed.data, source: 'model', provider: generate.provider };
        return { plan: heuristicPlan(input.prompt), source: 'keywords', warning: `Model plan rejected (${parsed.error.issues[0]?.message || 'invalid'}); keyword planner used.` };
      } catch (error) {
        return { plan: heuristicPlan(input.prompt), source: 'keywords', warning: `Model plan failed (${(error as Error).message.slice(0, 120)}); keyword planner used.` };
      }
    }
    return { plan: heuristicPlan(input.prompt), source: 'keywords' };
  }

  private async tool(name: string, input: Record<string, unknown>, ctx: { userId: string; jobId: string; deadline: number }): Promise<ToolResult> {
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
  }): Promise<GodotGameBuildResult> {
    const { jobId, userId, input } = args;
    const report = args.report || (() => undefined);
    const ctx = { userId, jobId, deadline: Date.now() + (args.timeBudgetMs ?? 10 * 60 * 1000) };
    const timings: Record<string, number> = {};
    const warnings: string[] = [];
    const t = (): number => Date.now();
    let mark = t();
    const lap = (label: string): void => { const now = t(); timings[label] = now - mark; mark = now; };

    await report(15, 'planning_game');
    const planned = await this.plan(input, args.generate);
    if (planned.warning) warnings.push(planned.warning);
    const plan = planned.plan;
    const language = input.language === 'auto' ? detectGameLanguage(input.prompt) : input.language;
    lap('planMs');

    // Fresh project per job (a retried job starts clean).
    const ws = this.engine.godot.workspace({ userId }, jobId);
    if (ws.exists()) ws.remove();

    await report(25, 'creating_godot_project');
    await this.tool('engine.project_create', { projectId: jobId, template: 'empty_3d', name: plan.title }, ctx);
    for (const [template, file] of [
      ['player_3d', 'res://scripts/player.gd'], ['follow_camera_3d', 'res://scripts/follow_camera.gd'],
      ['collectible_3d', 'res://scripts/collectible.gd'], ['spinner_3d', 'res://scripts/spinner.gd'], ['game_manager', 'res://scripts/game_manager.gd'],
    ] as const) {
      await this.tool('engine.script_from_template', { projectId: jobId, template, path: file }, ctx);
    }
    lap('projectMs');

    await report(40, 'building_scene');
    await this.addScene(plan, jobId, ctx);
    lap('sceneMs');

    await report(55, 'checking_scripts');
    await this.tool('engine.script_check', { projectId: jobId }, ctx);
    lap('scriptCheckMs');

    await report(65, 'running_headless_self_test');
    const run = await this.tool('engine.run_headless', { projectId: jobId, frames: 1800, fixedFps: 60, timeoutMs: 30000, selfTest: true }, ctx);
    const markers = ((run.data as any)?.markers || []) as string[];
    const passed = markers.some((m) => m.startsWith('SINA_AUTOTEST_PASS'));
    if (!passed) {
      throw new GodotBuildError('SELF_TEST_FAILED', 'The generated game did not pass its headless self-test (not all pickups could be collected).', [
        { severity: 'error', source: 'test', message: `markers: ${markers.join(' | ') || 'none'}` },
      ]);
    }
    lap('selfTestMs');

    await report(80, 'exporting_web_build');
    const exported = await this.tool('engine.export_web', {
      projectId: jobId,
      page: { title: plan.title, subtitle: plan.tagline || undefined, language },
    }, ctx);
    lap('exportMs');

    await report(92, 'packaging_project');
    const pkg = await this.tool('engine.project_package', { projectId: jobId }, ctx);
    lap('packageMs');

    const projectFiles: Record<string, string> = {};
    for (const file of ws.listFiles()) {
      if (/\.(tscn|gd|godot|tres|json|txt)$/.test(file.res) && file.size <= 256 * 1024) projectFiles[file.res] = fs.readFileSync(file.abs, 'utf8');
    }
    logger.info(`[GodotGameBuilder] ${jobId} built "${plan.title}" (${this.toolCalls} tool calls, plan=${planned.source})`);
    return {
      plan,
      planSource: planned.source,
      planProvider: planned.provider,
      language,
      engineVersion: this.engine.godot.engineVersion(),
      projectFiles,
      export: exported.data as Record<string, unknown>,
      selfTest: { passed, markers, durationMs: (run.data as any)?.durationMs, peakRssMb: (run.data as any)?.peakRssMb },
      packageZip: { sha256: (pkg.data as any).sha256, sizeBytes: (pkg.data as any).sizeBytes },
      timings,
      toolCalls: this.toolCalls,
      diagnostics: [...(run.diagnostics || []), ...(exported.diagnostics || [])].filter((d) => d.severity !== 'info'),
      warnings,
    };
  }

  /** Rebuild the web export of a finished job from its stored project files (no LLM). */
  async restoreExport(args: { jobId: string; userId: string; projectFiles: Record<string, string>; title: string; subtitle?: string; language?: 'en' | 'fa' }): Promise<string> {
    const { jobId, userId } = args;
    const ws = this.engine.godot.workspace({ userId }, jobId);
    const ctx = { userId, jobId, deadline: Date.now() + 120000 };
    if (ws.exists()) ws.remove();
    ws.ensureDirs();
    for (const [res, content] of Object.entries(args.projectFiles)) {
      const abs = ws.resolveRes(res);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
    // Stored files were produced by this builder; vetted scripts are recognised by hash.
    const meta = ws.readMeta();
    const runner = this.engine.config.runnerDir!;
    const vetted = new Map<string, string>();
    for (const file of fs.readdirSync(path.join(runner, 'vetted'))) vetted.set(fs.readFileSync(path.join(runner, 'vetted', file), 'utf8'), file);
    for (const [res, content] of Object.entries(args.projectFiles)) {
      if (res.endsWith('.gd') && vetted.has(content)) meta.trustedScripts[res] = crypto.createHash('sha256').update(content).digest('hex');
    }
    ws.writeMeta(meta);
    await this.tool('engine.export_web', { projectId: jobId, page: { title: args.title, subtitle: args.subtitle, language: args.language } }, ctx);
    return path.join(ws.exportDir, 'web');
  }

  private async addScene(plan: GamePlan, jobId: string, ctx: { userId: string; jobId: string; deadline: number }): Promise<void> {
    const p = { projectId: jobId, scenePath: MAIN };
    const node = (parentPath: string, type: string, name: string, properties?: Record<string, unknown>, transform?: Record<string, unknown>) =>
      this.tool('engine.node_add', { ...p, parentPath, type, name, ...(properties ? { properties } : {}), ...(transform ? { transform } : {}) }, ctx);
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

    const layout = layoutPositions(plan, `${jobId}:${plan.title}`);
    await node('.', 'Node3D', 'Obstacles');
    for (let i = 0; i < layout.obstacles.length; i += 1) {
      const o = layout.obstacles[i];
      await node('Obstacles', 'CSGBox3D', `Block${i + 1}`, { size: o.size, use_collision: true, material: { material: { color: colors.obstacle, roughness: 0.6 } } }, { position: o.pos });
    }

    await node('.', 'CharacterBody3D', 'Player', undefined, { position: [0, 1.2, 0] });
    await node('Player', 'CollisionShape3D', 'Shape', { shape: { shape: { kind: 'capsule', radius: 0.4, height: 1.6 } } });
    await node('Player', 'MeshInstance3D', 'Body', { mesh: { mesh: { kind: 'capsule', radius: 0.4, height: 1.6, material: { color: colors.player, roughness: 0.4 } } } });
    await this.tool('engine.script_attach', { ...p, nodePath: 'Player', scriptPath: 'res://scripts/player.gd', vars: { move_speed: plan.playerSpeed, jump_velocity: plan.jumpVelocity } }, ctx);

    await node('.', 'Camera3D', 'Camera', { fov: 60, current: true }, { position: [0, 9, 11] });
    await this.tool('engine.script_attach', { ...p, nodePath: 'Camera', scriptPath: 'res://scripts/follow_camera.gd', vars: { target_path: { nodePath: '../Player' } } }, ctx);

    await node('.', 'Node3D', 'Items');
    const itemMesh = ((): Record<string, unknown> => {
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
      await this.tool('engine.script_attach', { ...p, nodePath: `Items/${name}`, scriptPath: 'res://scripts/collectible.gd' }, ctx);
    }

    await node('.', 'CanvasLayer', 'HUD');
    await node('HUD', 'Label', 'Score', {
      position: [24, 56], size: [900, 48], text: `${plan.itemLabel}  0 / ${plan.collectibleCount}`,
      'theme_override_font_sizes/font_size': 30, 'theme_override_colors/font_color': { color: '#ffffff' },
      'theme_override_colors/font_outline_color': { color: '#000000' }, 'theme_override_constants/outline_size': 6,
    });
    await node('.', 'Node', 'Game');
    await this.tool('engine.script_attach', {
      ...p, nodePath: 'Game', scriptPath: 'res://scripts/game_manager.gd',
      vars: {
        hud_label_path: { nodePath: '../HUD/Score' }, player_path: { nodePath: '../Player' },
        item_label: plan.itemLabel, win_text: plan.winText, time_limit_seconds: plan.timeLimitSeconds,
      },
    }, ctx);
  }
}
