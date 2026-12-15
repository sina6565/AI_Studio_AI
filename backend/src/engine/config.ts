/**
 * Engine tool layer configuration (all from env; no secrets involved).
 *
 *   GODOT_BIN                  path to the pinned Godot 4.7.2 binary (auto-detected under GODOT_HOME, /opt/godot)
 *   GODOT_WEB_DIR              extracted web_nothreads_release template (godot.js / godot.wasm …)
 *   GODOT_WEB_TEMPLATE_ZIP     the template zip itself (only for ENGINE_EXPORT_MODE=editor)
 *   GODOT_ENGINE_ENABLED       "false" turns the Godot path off even when the binary exists
 *   GODOT_ALLOW_MODEL_SCRIPTS  "true" lets the agent write its own GDScript (default false)
 *   ENGINE_WORK_ROOT           per-project workspaces (default <tmp>/sina-engine)
 *   ENGINE_RUNNER_DIR          tools/godot-engine-runner (auto-detected)
 *   ENGINE_RUN_TIMEOUT_MS      default per-run wall clock (20000)
 *   ENGINE_MAX_CONCURRENCY     Godot processes at once (default 1, 512 MB hosts)
 *   ENGINE_SANDBOX             auto | bwrap | prlimit | none (default auto)
 *   ENGINE_EXPORT_MODE         pack (default, ~90 MB RSS) | editor (official exporter, ~650 MB RSS)
 *   ENGINE_RLIMIT_AS_MB        address-space limit per Godot process (default 4096)
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

export const GODOT_PINNED_VERSION = '4.7.2.stable';

export interface EngineConfig {
  godotBin: string | null;
  webDir: string | null;
  webTemplateZip: string | null;
  enabled: boolean;
  allowModelScripts: boolean;
  workRoot: string;
  runnerDir: string | null;
  runTimeoutMs: number;
  maxConcurrency: number;
  sandbox: 'auto' | 'bwrap' | 'prlimit' | 'none';
  exportMode: 'pack' | 'editor';
  rlimitAsMb: number;
}

function firstExisting(candidates: Array<string | undefined>, check: (p: string) => boolean): string | null {
  for (const candidate of candidates) {
    if (candidate && check(candidate)) return path.resolve(candidate);
  }
  return null;
}

const isFile = (p: string): boolean => { try { return fs.statSync(p).isFile(); } catch { return false; } };

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= min && value <= max ? Math.floor(value) : fallback;
}

export function loadEngineConfig(env: NodeJS.ProcessEnv = process.env): EngineConfig {
  const godotHome = env.GODOT_HOME;
  const godotBin = firstExisting([
    env.GODOT_BIN,
    godotHome && path.join(godotHome, 'bin', 'godot'),
    '/opt/godot/bin/godot',
  ], isFile);
  const webDir = firstExisting([
    env.GODOT_WEB_DIR,
    godotHome && path.join(godotHome, 'web'),
    '/opt/godot/web',
  ], (p) => isFile(path.join(p, 'godot.wasm')) && isFile(path.join(p, 'godot.js')));
  const webTemplateZip = firstExisting([
    env.GODOT_WEB_TEMPLATE_ZIP,
    godotHome && path.join(godotHome, 'templates', 'web_nothreads_release.zip'),
    '/opt/godot/templates/web_nothreads_release.zip',
  ], isFile);
  const runnerDir = firstExisting([
    env.ENGINE_RUNNER_DIR,
    path.resolve(__dirname, '../../../tools/godot-engine-runner'),
    path.resolve(__dirname, '../../godot-engine-runner'),
    path.resolve(process.cwd(), 'godot-engine-runner'),
    path.resolve(process.cwd(), '../tools/godot-engine-runner'),
    path.resolve(process.cwd(), 'tools/godot-engine-runner'),
  ], (p) => isFile(path.join(p, 'sina', 'sina_ops.gd')));
  const sandbox = (['auto', 'bwrap', 'prlimit', 'none'] as const).find((mode) => mode === env.ENGINE_SANDBOX) || 'auto';
  return {
    godotBin,
    webDir,
    webTemplateZip,
    enabled: env.GODOT_ENGINE_ENABLED !== 'false',
    allowModelScripts: env.GODOT_ALLOW_MODEL_SCRIPTS === 'true',
    workRoot: path.resolve(env.ENGINE_WORK_ROOT || path.join(os.tmpdir(), 'sina-engine')),
    runnerDir,
    runTimeoutMs: intEnv('ENGINE_RUN_TIMEOUT_MS', 20000, 1000, 120000),
    maxConcurrency: intEnv('ENGINE_MAX_CONCURRENCY', 1, 1, 8),
    sandbox,
    exportMode: env.ENGINE_EXPORT_MODE === 'editor' ? 'editor' : 'pack',
    rlimitAsMb: intEnv('ENGINE_RLIMIT_AS_MB', 4096, 512, 65536),
  };
}

/** True when the Godot path can produce playable web builds. */
export function godotWebReady(config: EngineConfig): boolean {
  if (!config.enabled || !config.godotBin || !config.runnerDir) return false;
  return config.exportMode === 'editor' ? !!config.webTemplateZip && !!config.webDir : !!config.webDir;
}
