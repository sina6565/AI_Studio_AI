/**
 * SINA engine tool layer: engine-neutral tool contract (E1).
 * See docs/GAME_ENGINE_MCP_DESIGN.md §6. Every tool input is validated with
 * the zod schemas below before an adapter sees it.
 */
import { z } from 'zod';
import { ALLOWED_NODE_TYPES } from './catalog/nodeTypes';
import { ASSET3D_SLOTS, ASSET3D_SLOT_NAMES, Asset3dSlot, LIBRARY3D, LIBRARY3D_IDS } from './catalog/library3d';

export type EngineId = 'godot4' | 'web_r3f' | 'web_phaser' | 'external_editor';

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  message: string;
  file?: string;
  line?: number;
  nodePath?: string;
  source: 'engine' | 'policy' | 'schema' | 'test';
}

export interface ToolResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  diagnostics?: Diagnostic[];
  error?: { code: string; message: string };
}

const ID = /^[A-Za-z0-9-]{1,64}$/;
export const RES_PATH = /^res:\/\/(?!\.sina\/|\.godot\/|addons\/)[A-Za-z0-9_\-/.]{1,200}$/;
export const NODE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export const NODE_PATH = /^(\.|[A-Za-z_][A-Za-z0-9_]{0,63}(\/[A-Za-z_][A-Za-z0-9_]{0,63}){0,15})$/;
const HEX_COLOR = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const resPath = z.string().regex(RES_PATH, 'must be a res:// path outside .sina/, .godot/ and addons/')
  .refine((value) => !value.split('/').includes('..'), 'must not contain ..');
export const scenePath = resPath.refine((value) => value.endsWith('.tscn'), 'must end with .tscn');
export const scriptPath = resPath.refine((value) => value.endsWith('.gd'), 'must end with .gd');
export const projectId = z.string().regex(ID, 'invalid project id');
const finite = z.number().finite().gte(-1e6).lte(1e6);
export const vec2 = z.tuple([finite, finite]);
export const vec3 = z.tuple([finite, finite, finite]);
export const hexColor = z.string().regex(HEX_COLOR, 'color must be #RRGGBB or #RRGGBBAA');

const materialSpec = z.object({
  color: hexColor,
  emission: hexColor.optional(),
  emissionEnergy: z.number().min(0).max(16).optional(),
  metallic: z.number().min(0).max(1).optional(),
  roughness: z.number().min(0).max(1).optional(),
}).strict();

const positive = z.number().finite().gt(0).lte(1000);

export const shape3dSpec = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('box'), size: vec3 }).strict(),
  z.object({ kind: z.literal('sphere'), radius: positive }).strict(),
  z.object({ kind: z.literal('capsule'), radius: positive, height: positive }).strict(),
  z.object({ kind: z.literal('cylinder'), radius: positive, height: positive }).strict(),
]);
export const shape2dSpec = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rect2d'), size: vec2 }).strict(),
  z.object({ kind: z.literal('circle2d'), radius: positive }).strict(),
]);
export const meshSpec = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('box'), size: vec3, material: materialSpec.optional() }).strict(),
  z.object({ kind: z.literal('sphere'), radius: positive, material: materialSpec.optional() }).strict(),
  z.object({ kind: z.literal('capsule'), radius: positive, height: positive, material: materialSpec.optional() }).strict(),
  z.object({ kind: z.literal('cylinder'), radius: positive, height: positive, material: materialSpec.optional() }).strict(),
  z.object({ kind: z.literal('torus'), inner: positive, outer: positive, material: materialSpec.optional() }).strict(),
  z.object({ kind: z.literal('prism'), size: vec3, material: materialSpec.optional() }).strict(),
]);
export const environmentSpec = z.object({
  background: hexColor,
  ambient: hexColor.optional(),
  ambientEnergy: z.number().min(0).max(16).optional(),
  fog: z.boolean().optional(),
  fogColor: hexColor.optional(),
  fogDensity: z.number().min(0).max(1).optional(),
  glow: z.boolean().optional(),
}).strict();

/** A property value as the agent writes it (decoded per property kind). */
export const propertyValue = z.union([
  z.number().finite(),
  z.boolean(),
  z.string().max(2000),
  z.array(finite).min(2).max(3),
  z.object({ color: hexColor }).strict(),
  z.object({ resource: resPath }).strict(),
  z.object({ nodePath: z.string().regex(/^[A-Za-z0-9_./]{1,200}$/) }).strict(),
  z.object({ shape: z.union([shape3dSpec, shape2dSpec]) }).strict(),
  z.object({ mesh: meshSpec }).strict(),
  z.object({ material: materialSpec }).strict(),
  z.object({ environment: environmentSpec }).strict(),
]);
export type PropertyValue = z.infer<typeof propertyValue>;
export const propertyMap = z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_/]{0,80}$/), propertyValue)
  .refine((value) => Object.keys(value).length <= 64, 'at most 64 properties per call');

export const transformSpec = z.object({
  position: vec3.optional(),
  rotationDegrees: vec3.optional(),
  scale: vec3.optional(),
}).strict();

export const TEMPLATE_IDS = ['empty_3d', 'empty_2d'] as const;
export const VETTED_SCRIPT_IDS = [
  // arena3d
  'player_3d', 'follow_camera_3d', 'collectible_3d', 'spinner_3d', 'game_manager',
  // shared 2D / HUD
  'hud', 'touch_button', 'backdrop_2d', 'block_2d', 'pickup_2d', 'hazard_2d', 'goal_2d',
  // platformer2d + runner2d
  'player_side_2d', 'side_game_2d',
  // topdown_shooter2d
  'player_top_2d', 'shooter_game_2d',
  // runner3d (3D lane runner)
  'runner_player_3d', 'runner_obstacle', 'runner_pickup', 'runner_manager',
  // match3 (puzzle)
  'match3_game',
  // flyer2d (endless flyer)
  'flyer_game',
  // quiz (trivia, Persian-friendly)
  'quiz_game',
  // racing2d (top-down racing)
  'racing_game',
  // tower_defense2d
  'td_game',
  // slide_puzzle
  'slide_game',
  // maze
  'maze_game',
  // memory_pairs
  'memory_game',
  // soak-test probe (Phase 2 soak gate; inert unless the game runs with --sina-soak)
  'soak_probe',
  // procedural media player (sound effects, looping music, sprites; reads res://media/sina_media.json)
  'sina_media',
  // "pro" 3D look (CC0 library: sky/PBR/post-processing, runtime glTF models + animations, particles/shake/CC0 sfx)
  'pro_world_3d', 'pro_model_3d', 'pro_fx_3d',
] as const;

/**
 * Vetted binary assets SINA may copy into a project (license-checked, pinned
 * by SHA-256 in engine/catalog/assets.ts). Agents cannot write binary files.
 */
export const LIBRARY_ASSET_IDS = ['font_vazirmatn'] as const;
export type LibraryAssetId = (typeof LIBRARY_ASSET_IDS)[number];
export type VettedScriptId = (typeof VETTED_SCRIPT_IDS)[number];

export const toolSchemas = {
  'engine.project_create': z.object({
    projectId,
    engine: z.literal('godot4').default('godot4'),
    template: z.enum(TEMPLATE_IDS),
    name: z.string().trim().min(1).max(80),
  }).strict(),
  'engine.project_inspect': z.object({ projectId }).strict(),
  'engine.project_settings_set': z.object({
    projectId,
    settings: z.record(z.string(), z.union([z.string().max(200), z.number().finite(), z.boolean()])),
  }).strict(),
  'engine.scene_create': z.object({
    projectId, path: scenePath, rootType: z.enum(ALLOWED_NODE_TYPES), rootName: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/),
  }).strict(),
  'engine.node_add': z.object({
    projectId,
    scenePath,
    parentPath: z.string().regex(NODE_PATH).default('.'),
    type: z.enum(ALLOWED_NODE_TYPES),
    name: z.string().regex(NODE_NAME),
    properties: propertyMap.optional(),
    transform: transformSpec.optional(),
  }).strict(),
  'engine.node_set_properties': z.object({
    projectId, scenePath, nodePath: z.string().regex(NODE_PATH), properties: propertyMap,
  }).strict(),
  'engine.node_remove': z.object({ projectId, scenePath, nodePath: z.string().regex(NODE_PATH) }).strict(),
  'engine.scene_tree_get': z.object({ projectId, scenePath, depth: z.number().int().min(1).max(16).default(6) }).strict(),
  'engine.script_write': z.object({ projectId, path: scriptPath, source: z.string().min(1).max(512 * 1024) }).strict(),
  'engine.script_from_template': z.object({ projectId, template: z.enum(VETTED_SCRIPT_IDS), path: scriptPath }).strict(),
  'engine.asset_from_library': z.object({ projectId, asset: z.enum(LIBRARY_ASSET_IDS) }).strict(),
  /**
   * Copy one asset of SINA's vetted CC0 3D library (catalog id only, never a URL or a path) into a
   * fixed project slot under res://assets3d/. The asset's kind must match the slot (e.g. a character
   * for "hero", a sky for "sky"); files are checked against their pinned SHA-256.
   */
  'engine.asset3d_place': z.object({
    projectId,
    asset: z.enum(LIBRARY3D_IDS),
    slot: z.enum(ASSET3D_SLOT_NAMES as [Asset3dSlot, ...Asset3dSlot[]]),
  }).strict().refine((v) => LIBRARY3D[v.asset].kind === ASSET3D_SLOTS[v.slot], 'asset kind does not fit this slot'),
  /**
   * SINA procedural media (sound effects, a looping music track, 2D pixel-art
   * sprites) generated by SINA's own code from a seed into res://media/. The
   * caller passes only parameters, never bytes; the adapter records the hash
   * of every file it wrote, and only those binaries may be packed.
   */
  'engine.media_generate': z.object({
    projectId,
    seed: z.string().regex(/^[A-Za-z0-9_:.\-]{1,200}$/),
    genre: z.string().regex(/^[a-z0-9_]{1,40}$/),
    mood: z.enum(['happy', 'calm', 'tense', 'epic', 'spooky']),
    sfx: z.boolean(),
    music: z.boolean(),
    sprites: z.boolean(),
    musicVolume: z.number().min(0).max(1),
    sfxVolume: z.number().min(0).max(1),
    palette: z.object({ player: hexColor, item: hexColor, obstacle: hexColor, floor: hexColor, wall: hexColor, sky: hexColor, light: hexColor }).strict(),
    itemShape: z.enum(['sphere', 'torus', 'box', 'prism']),
  }).strict(),
  'engine.script_attach': z.object({
    projectId,
    scenePath,
    nodePath: z.string().regex(NODE_PATH),
    scriptPath,
    vars: propertyMap.optional(),
  }).strict(),
  'engine.script_check': z.object({ projectId, paths: z.array(scriptPath).max(200).optional() }).strict(),
  'engine.run_headless': z.object({
    projectId,
    scenePath: scenePath.optional(),
    frames: z.number().int().min(1).max(3600).default(300),
    fixedFps: z.union([z.literal(30), z.literal(60)]).optional(),
    timeoutMs: z.number().int().min(1000).max(60000).default(20000),
    selfTest: z.boolean().default(false),
    /**
     * Soak test: run the game (by default the exported web pack, exactly as the
     * browser loads it) with the vetted soak probe's seeded random + scripted
     * inputs. Exclusive with selfTest.
     */
    soak: z.object({
      seed: z.number().int().min(1).max(2147483647),
      frames: z.number().int().min(60).max(3000),
      exportedPack: z.boolean().default(true),
      screenshots: z.boolean().default(false),
    }).strict().optional(),
  }).strict().refine((v) => !(v.selfTest && v.soak), 'selfTest and soak are exclusive'),
  /**
   * Run the game headless and check basic assertions on the run (E2). A Godot
   * runtime error usually still exits 0, so "no errors" is checked from the
   * parsed log, not the exit code.
   */
  'engine.test_run': z.object({
    projectId,
    scenePath: scenePath.optional(),
    frames: z.number().int().min(1).max(3600).default(600),
    fixedFps: z.union([z.literal(30), z.literal(60)]).default(60),
    timeoutMs: z.number().int().min(1000).max(60000).default(30000),
    selfTest: z.boolean().default(true),
    assertions: z.object({
      /** Each entry must prefix at least one SINA_* marker line (e.g. "SINA_AUTOTEST_PASS"). */
      expectMarkers: z.array(z.string().regex(/^SINA_[A-Z_]+( [ -~]{0,80})?$/)).max(10).default([]),
      /** No marker line may start with any of these. */
      forbidMarkers: z.array(z.string().regex(/^SINA_[A-Z_]+( [ -~]{0,80})?$/)).max(10).default(['SINA_AUTOTEST_FAIL']),
      maxErrors: z.number().int().min(0).max(100).default(0),
      maxWarnings: z.number().int().min(0).max(1000).optional(),
      maxPeakRssMb: z.number().int().min(16).max(4096).optional(),
      mustExitCleanly: z.boolean().default(true),
    }).strict().prefault({}),
  }).strict(),
  'engine.export_web': z.object({
    projectId,
    preset: z.literal('web_default').default('web_default'),
    page: z.object({
      title: z.string().trim().min(1).max(80),
      subtitle: z.string().trim().max(200).optional(),
      language: z.enum(['en', 'fa']).optional(),
      controlsHint: z.string().trim().max(200).optional(),
    }).strict().optional(),
  }).strict(),
  'engine.project_package': z.object({ projectId }).strict(),
  'engine.ops_flush': z.object({ projectId }).strict(),
} as const;

export type EngineToolName = keyof typeof toolSchemas;
export type EngineToolInput<N extends EngineToolName> = z.infer<(typeof toolSchemas)[N]>;
export const ENGINE_TOOL_NAMES = Object.keys(toolSchemas) as EngineToolName[];

/** Tools that edit scenes; the Godot adapter queues them and flushes in one engine launch. */
export const MUTATING_SCENE_TOOLS: ReadonlySet<EngineToolName> = new Set<EngineToolName>([
  'engine.scene_create', 'engine.node_add', 'engine.node_set_properties', 'engine.node_remove', 'engine.script_attach',
]);

export interface EngineCallContext {
  userId: string;
  jobId?: string;
  /** Absolute epoch ms after which the call must not start new engine work. */
  deadline?: number;
}

export class EngineError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'EngineError';
  }
}
