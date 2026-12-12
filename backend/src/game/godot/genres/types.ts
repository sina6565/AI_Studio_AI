/**
 * Contract between the Godot game builder and one genre's scene code.
 *
 * A GenreBuilder turns a validated data plan into a seeded, validated layout
 * (prepare — pure TypeScript, throws when the layout cannot be proven sound),
 * then into scene nodes through SceneApi (which only calls SINA engine tools:
 * engine.node_add / engine.script_attach / engine.project_settings_set with
 * vetted templates), and says how long its headless self-test may run.
 */
import type { VettedScriptId } from '../../../engine/types';
import type { GamePlan } from '../gamePlan';

export type Props = Record<string, unknown>;

export interface HudButton { name: string; action: string; icon: string; box: Props }

export interface SceneApi {
  plan: GamePlan;
  /** Layout seed of this attempt (changes on every repair). */
  seed: string;
  prompt: string;
  jobId: string;
  language: 'en' | 'fa';
  node(parentPath: string, type: string, name: string, properties?: Props, transform?: Props): Promise<unknown>;
  attach(nodePath: string, id: VettedScriptId, vars?: Props): Promise<unknown>;
  /** Allowlisted project.godot settings (engine.project_settings_set). */
  settings(values: Record<string, string | number | boolean>): Promise<void>;
  /** Themed parallax sky / scenery layer behind a 2D game. */
  backdrop(): Promise<void>;
  /** HUD layer (font, RTL, Score/Status/Message labels) plus on-screen touch buttons. */
  hud(buttons: HudButton[], options?: { top?: number; width?: number }): Promise<void>;
}

export interface GenreSelfTest { frames: number; timeoutMs: number }

export interface GenreBuilder<L = any> {
  /** Seeded layout from the plan. Throw to fail the attempt with LAYOUT_INVALID (the repair loop can then change the plan). */
  prepare(plan: GamePlan, seed: string, warn: (text: string) => void, language: 'en' | 'fa'): L;
  /** Build the main scene through the engine tools. */
  scene(api: SceneApi, layout: L): Promise<void>;
  /** Numbers about the layout reported on the job (rows, waves, gates, ...). */
  summary(layout: L, plan: GamePlan): Record<string, number>;
  /** Headless self-test budget (frames at 60 fps, wall-clock timeout). */
  selfTest(layout: L, plan: GamePlan): GenreSelfTest;
}
