/**
 * game_build job with a one-line prompt.
 *
 * Godot path (binary + web template present): GodotGameBuilder → playable web
 * build served under the preview route. Otherwise the caller keeps the
 * existing scene-viewer game builder as the fallback (see Orchestrator).
 */
import { IProvider } from '../../providers/interfaces/IProvider';
import { Router } from '../../routing/Router';
import { getEngineLayer, EngineLayer } from '../../engine';
import { GameSpec } from '../types';
import { gamePreviewBasePath } from './artifacts';
import { GODOT_GAME_ENGINE, GodotBuildError, GodotGameBuilder, TextGenerate, BuildReport } from './GodotGameBuilder';
import { GamePromptInput, gamePromptInputSchema, heuristicPlan } from './gamePlan';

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
  const builder = new GodotGameBuilder(layer);
  const result = await builder.build({ jobId: args.jobId, userId: args.userId, input, generate, report: args.report });
  const { verify, ...exportInfo } = result.export as any;
  return {
    id: args.jobId,
    url: '',
    format: 'text/html',
    size: Number(exportInfo.sizeBytes || 0),
    metadata: {
      engine: GODOT_GAME_ENGINE,
      engineVersion: result.engineVersion,
      prompt: input.prompt,
      language: result.language,
      title: result.plan.title,
      genre: result.plan.genre,
      plan: result.plan,
      layout: result.layout,
      planSource: result.planSource,
      planProvider: result.planProvider,
      preview: { basePath: gamePreviewBasePath(args.jobId), urlEndpoint: `/v1/game/${args.jobId}/preview-url` },
      artifact: { runtime: 'godot4-web', entry: 'index.html', ownBytes: exportInfo.sizeBytes, sharedEngineBytes: exportInfo.sharedEngineBytes, exportMode: exportInfo.mode },
      selfTest: result.selfTest,
      exportCheck: { exitCode: verify?.exitCode, durationMs: verify?.durationMs, peakRssMb: verify?.peakRssMb },
      packageZip: result.packageZip,
      timings: result.timings,
      toolCalls: result.toolCalls,
      repairs: result.repairs,
      sandbox: exportInfo.sandbox,
      warnings: result.warnings,
      files: result.projectFiles,
    },
  };
}
