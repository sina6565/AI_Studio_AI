/**
 * Godot 4 (headless, server-side) adapter for the SINA engine tool contract.
 *
 * Scene edits are queued and applied in ONE engine launch (sina_ops.gd) when an
 * observing tool runs (scene_tree_get, script_check, run_headless, export_web,
 * project_package, ops_flush). Every launch goes through GodotRunner (scrubbed
 * env, limits, optional bwrap, timeout).
 */
import fs from 'fs';
import path from 'path';
import { createZip } from '../../../website/v2/zip';
import { EngineConfig, GODOT_PINNED_VERSION } from '../../config';
import { ASSET_MANIFEST_RES, LIBRARY_ASSETS, LIBRARY_BINARY_SHA256 } from '../../catalog/assets';
import { ASSET3D_SLOTS, LIBRARY3D, LIBRARY3D_MANIFEST_RES, LIBRARY3D_SHA256, slotFiles } from '../../catalog/library3d';
import { MEDIA_MANIFEST_RES, generateGameMedia } from '../../../game/media';
import { AllowedNodeType, propertyKind } from '../../catalog/nodeTypes';
import { EngineAdapter } from '../EngineAdapter';
import {
  Diagnostic, EngineCallContext, EngineError, EngineToolInput, EngineToolName, ENGINE_TOOL_NAMES, PropertyValue,
  ToolResult, VETTED_SCRIPT_IDS, VettedScriptId,
} from '../../types';
import { encodeProperties, encodeScriptVar } from '../../values';
import { ProjectWorkspace, sha256 } from '../../workspace/ProjectWorkspace';
import { GodotRunner, IsolationUnavailableError, RunResult } from './GodotRunner';
import { excerpt, hasErrors, parseGodotLog } from './logParser';
import { GodotOp, OpResult, OpsResultDocument, SceneTreeNode } from './opsSchema';
import { getProjectSetting, isAllowedSetting, setProjectSetting } from './projectFile';
import { lintGdScript } from './scriptPolicy';
import { SHARED_ENGINE_FILES, renderExportPresets, renderGamePage } from './webPage';

interface QueuedOp {
  tool: EngineToolName;
  op: GodotOp;
}

const PACKABLE_TEXT_EXT = new Set(['.tscn', '.tres', '.gd', '.json', '.txt']);
/** Raw binaries the low-memory packer may include, and only when byte-identical to a vetted library asset. */
const PACKABLE_LIBRARY_EXT = new Set(['.ttf']);
const ASSET_EXT_NEEDING_IMPORT = new Set(['.png', '.jpg', '.webp', '.ogg', '.wav', '.glb']);
/** Binaries SINA's own media generator writes (engine.media_generate); packed raw when their hash matches what the adapter wrote. */
const PACKABLE_MEDIA_EXT = new Set(['.png', '.wav']);
/** Binaries of SINA's CC0 3D library (engine.asset3d_place), packed raw only when their hash is in the catalog. */
const PACKABLE_LIBRARY3D_EXT = new Set(['.glb', '.jpg', '.ogg']);

function fail(code: string, message: string, diagnostics?: Diagnostic[]): ToolResult {
  return { ok: false, error: { code, message }, ...(diagnostics?.length ? { diagnostics } : {}) };
}

export class GodotAdapter implements EngineAdapter {
  readonly id = 'godot4' as const;
  readonly capabilities = new Set<EngineToolName>(ENGINE_TOOL_NAMES);
  readonly runner: GodotRunner;
  private readonly queues = new Map<string, QueuedOp[]>();
  private cachedVersion: string | null | undefined;

  constructor(private readonly config: EngineConfig) {
    this.runner = new GodotRunner(config);
  }

  async health(): Promise<{ ok: boolean; engineVersion?: string; detail?: string }> {
    if (!this.config.enabled) return { ok: false, detail: 'GODOT_ENGINE_ENABLED=false' };
    if (!this.config.godotBin) return { ok: false, detail: 'Godot binary not found (set GODOT_BIN or run tools/godot-engine-runner/scripts/fetch-godot.sh)' };
    if (!this.config.runnerDir) return { ok: false, detail: 'tools/godot-engine-runner not found (set ENGINE_RUNNER_DIR)' };
    const version = this.engineVersion();
    if (!version) return { ok: false, detail: 'Godot binary did not report a version' };
    if (version !== GODOT_PINNED_VERSION) return { ok: false, engineVersion: version, detail: `Expected pinned Godot ${GODOT_PINNED_VERSION}` };
    return { ok: true, engineVersion: version };
  }

  engineVersion(): string | null {
    if (this.cachedVersion === undefined) this.cachedVersion = this.runner.version();
    return this.cachedVersion;
  }

  workspace(ctx: EngineCallContext, projectId: string): ProjectWorkspace {
    return new ProjectWorkspace(this.config.workRoot, ctx.userId, projectId);
  }

  private existing(ctx: EngineCallContext, projectId: string): ProjectWorkspace {
    const ws = this.workspace(ctx, projectId);
    if (!ws.exists()) throw new EngineError('PROJECT_NOT_FOUND', `Project ${projectId} does not exist`);
    return ws;
  }

  private queueKey(ws: ProjectWorkspace): string {
    return `${ws.userId}/${ws.projectId}`;
  }

  private enqueue(ws: ProjectWorkspace, tool: EngineToolName, op: GodotOp): number {
    const key = this.queueKey(ws);
    const queue = this.queues.get(key) || [];
    if (queue.length >= 500) throw new EngineError('QUEUE_FULL', 'Too many pending scene edits; flush first');
    queue.push({ tool, op });
    this.queues.set(key, queue);
    return queue.length;
  }

  private pendingScenes(ws: ProjectWorkspace): Set<string> {
    const pending = new Set<string>();
    for (const item of this.queues.get(this.queueKey(ws)) || []) if (item.op.op === 'scene_create') pending.add(item.op.path);
    return pending;
  }

  private sceneExists(ws: ProjectWorkspace, scenePath: string): boolean {
    return fs.existsSync(ws.resolveRes(scenePath)) || this.pendingScenes(ws).has(scenePath);
  }

  /** Copy SINA's own engine scripts into res://.sina/ (always overwritten, never agent-writable). */
  private installSinaScripts(ws: ProjectWorkspace): void {
    const target = path.join(ws.projectDir, '.sina');
    fs.mkdirSync(target, { recursive: true });
    for (const file of ['sina_ops.gd', 'sina_pack.gd']) {
      fs.copyFileSync(path.join(this.config.runnerDir!, 'sina', file), path.join(target, file));
    }
    // Keep the engine from importing/packing our tooling.
    fs.writeFileSync(path.join(target, '.gdignore'), '');
  }

  private needsIsolation(ws: ProjectWorkspace): boolean {
    return ws.untrustedScripts().length > 0;
  }

  private async godot(ws: ProjectWorkspace, args: string[], timeoutMs: number, readOnlyPaths: string[] = []): Promise<RunResult> {
    this.installSinaScripts(ws);
    return this.runner.run({
      args: ['--headless', '--path', ws.projectDir, ...args],
      jobDir: ws.dir,
      homeDir: ws.homeDir,
      timeoutMs,
      requireIsolation: this.needsIsolation(ws),
      readOnlyPaths,
    });
  }

  private saveLog(ws: ProjectWorkspace, label: string, output: string): string {
    const file = path.join(ws.runDir, `${Date.now()}-${label}.log`);
    fs.mkdirSync(ws.runDir, { recursive: true });
    fs.writeFileSync(file, output);
    return path.relative(ws.dir, file);
  }

  /** Apply queued scene edits (plus optional extra ops) in a single engine launch. */
  private async flush(ws: ProjectWorkspace, extra: GodotOp[] = []): Promise<{ diagnostics: Diagnostic[]; results: OpResult[]; extraResults: OpResult[]; ok: boolean }> {
    const key = this.queueKey(ws);
    const queued = this.queues.get(key) || [];
    this.queues.delete(key);
    const ops = [...queued.map((item) => item.op), ...extra];
    if (!ops.length) return { diagnostics: [], results: [], extraResults: [], ok: true };
    fs.mkdirSync(ws.runDir, { recursive: true });
    const inFile = path.join(ws.runDir, 'ops.json');
    const outFile = path.join(ws.runDir, 'result.json');
    fs.rmSync(outFile, { force: true });
    fs.writeFileSync(inFile, JSON.stringify({ version: 1, ops }));
    const run = await this.godot(ws, ['--script', 'res://.sina/sina_ops.gd', '--', '--in', inFile, '--out', outFile], this.config.runTimeoutMs);
    const diagnostics = parseGodotLog(run.output).filter((d) => d.severity !== 'info');
    let doc: OpsResultDocument | null = null;
    try {
      doc = JSON.parse(fs.readFileSync(outFile, 'utf8')) as OpsResultDocument;
    } catch {
      diagnostics.push({ severity: 'error', source: 'engine', message: `Scene edit batch did not produce a result (exit ${run.exitCode}${run.timedOut ? ', timed out' : ''})` });
    }
    const results = doc?.results || [];
    results.forEach((result) => {
      const tool = result.i < queued.length ? queued[result.i].tool : 'engine.ops_flush';
      if (!result.ok) {
        diagnostics.push({ severity: 'error', source: 'engine', message: `${tool} (op ${result.i}): ${result.error || (result.rejected || []).map((r) => `${r.key}: ${r.reason}`).join('; ')}` });
      }
    });
    if (doc?.error) diagnostics.push({ severity: 'error', source: 'engine', message: doc.error });
    return {
      diagnostics,
      results: results.filter((result) => result.i < queued.length),
      extraResults: results.filter((result) => result.i >= queued.length),
      ok: !!doc && !hasErrors(diagnostics),
    };
  }

  async call<N extends EngineToolName>(name: N, input: EngineToolInput<N>, ctx: EngineCallContext): Promise<ToolResult> {
    if (!this.config.godotBin || !this.config.runnerDir) return fail('ENGINE_UNAVAILABLE', 'Godot is not installed on this server');
    try {
      return await this.dispatch(name, input as any, ctx);
    } catch (error) {
      if (error instanceof EngineError) return fail(error.code, error.message);
      if (error instanceof IsolationUnavailableError) return fail(error.code, error.message);
      throw error;
    }
  }

  private async dispatch(name: EngineToolName, input: any, ctx: EngineCallContext): Promise<ToolResult> {
    switch (name) {
      case 'engine.project_create': return this.projectCreate(input, ctx);
      case 'engine.project_inspect': return this.projectInspect(input, ctx);
      case 'engine.project_settings_set': return this.projectSettingsSet(input, ctx);
      case 'engine.scene_create': return this.sceneCreate(input, ctx);
      case 'engine.node_add': return this.nodeAdd(input, ctx);
      case 'engine.node_set_properties': return this.nodeSetProperties(input, ctx);
      case 'engine.node_remove': return this.nodeRemove(input, ctx);
      case 'engine.scene_tree_get': return this.sceneTreeGet(input, ctx);
      case 'engine.script_write': return this.scriptWrite(input, ctx);
      case 'engine.script_from_template': return this.scriptFromTemplate(input, ctx);
      case 'engine.script_attach': return this.scriptAttach(input, ctx);
      case 'engine.asset_from_library': return this.assetFromLibrary(input, ctx);
      case 'engine.asset3d_place': return this.asset3dPlace(input, ctx);
      case 'engine.media_generate': return this.mediaGenerate(input, ctx);
      case 'engine.script_check': return this.scriptCheck(input, ctx);
      case 'engine.run_headless': return this.runHeadless(input, ctx);
      case 'engine.test_run': return this.testRun(input, ctx);
      case 'engine.export_web': return this.exportWeb(input, ctx);
      case 'engine.project_package': return this.projectPackage(input, ctx);
      case 'engine.ops_flush': return this.opsFlush(input, ctx);
      default: return fail('UNSUPPORTED_CAPABILITY', `Godot adapter does not support ${name}`);
    }
  }

  // ---------- project ----------

  private async projectCreate(input: EngineToolInput<'engine.project_create'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.workspace(ctx, input.projectId);
    if (ws.exists()) return fail('PROJECT_EXISTS', `Project ${input.projectId} already exists`);
    const templateDir = path.join(this.config.runnerDir!, 'templates', input.template);
    if (!fs.existsSync(templateDir)) return fail('TEMPLATE_NOT_FOUND', `Template ${input.template} is missing`);
    ws.ensureDirs();
    fs.cpSync(templateDir, ws.projectDir, { recursive: true });
    const projectFile = path.join(ws.projectDir, 'project.godot');
    fs.writeFileSync(projectFile, setProjectSetting(fs.readFileSync(projectFile, 'utf8'), 'application/config/name', input.name));
    ws.writeMeta({ trustedScripts: {}, createdAt: new Date().toISOString(), template: input.template });
    const mainScene = getProjectSetting(fs.readFileSync(projectFile, 'utf8'), 'application/run/main_scene') || 'res://scenes/main.tscn';
    return {
      ok: true,
      data: { projectId: input.projectId, engineVersion: this.engineVersion(), mainScene, files: ws.listFiles().map((f) => f.res) },
    };
  }

  private async projectInspect(input: EngineToolInput<'engine.project_inspect'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const files = ws.listFiles();
    const text = fs.readFileSync(path.join(ws.projectDir, 'project.godot'), 'utf8');
    return {
      ok: true,
      data: {
        name: getProjectSetting(text, 'application/config/name'),
        mainScene: getProjectSetting(text, 'application/run/main_scene'),
        scenes: files.filter((f) => f.res.endsWith('.tscn')).map((f) => f.res),
        scripts: files.filter((f) => f.res.endsWith('.gd')).map((f) => f.res),
        resources: files.filter((f) => !f.res.endsWith('.tscn') && !f.res.endsWith('.gd') && f.res !== 'res://project.godot').map((f) => f.res),
        untrustedScripts: ws.untrustedScripts(),
        pendingOps: (this.queues.get(this.queueKey(ws)) || []).length,
        sizeBytes: files.reduce((sum, f) => sum + f.size, 0),
        fileCount: files.length,
      },
    };
  }

  private async projectSettingsSet(input: EngineToolInput<'engine.project_settings_set'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const projectFile = path.join(ws.projectDir, 'project.godot');
    let text = fs.readFileSync(projectFile, 'utf8');
    const applied: string[] = [];
    const rejected: Array<{ key: string; reason: string }> = [];
    for (const [key, value] of Object.entries(input.settings)) {
      if (!isAllowedSetting(key)) { rejected.push({ key, reason: 'setting not in allowlist' }); continue; }
      if (key === 'application/run/main_scene' && (typeof value !== 'string' || !ProjectWorkspace.isValidResPath(value) || !value.endsWith('.tscn'))) {
        rejected.push({ key, reason: 'main scene must be a res:// .tscn path' });
        continue;
      }
      text = setProjectSetting(text, key, value);
      applied.push(key);
    }
    fs.writeFileSync(projectFile, text);
    return { ok: rejected.length === 0, data: { applied, rejected } };
  }

  // ---------- scene edits (queued) ----------

  private async sceneCreate(input: EngineToolInput<'engine.scene_create'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (this.sceneExists(ws, input.path)) return fail('SCENE_EXISTS', `${input.path} already exists`);
    ws.checkQuota(0, true, true);
    const pending = this.enqueue(ws, 'engine.scene_create', { op: 'scene_create', path: input.path, rootType: input.rootType, rootName: input.rootName });
    return { ok: true, data: { path: input.path, queued: true, pendingOps: pending } };
  }

  private async nodeAdd(input: EngineToolInput<'engine.node_add'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (!this.sceneExists(ws, input.scenePath)) return fail('SCENE_NOT_FOUND', `${input.scenePath} does not exist`);
    const properties: Record<string, PropertyValue> = { ...(input.properties || {}) };
    if (input.transform) {
      const type = input.type as AllowedNodeType;
      const map: Array<[keyof NonNullable<typeof input.transform>, string]> = [['position', 'position'], ['rotationDegrees', 'rotation_degrees'], ['scale', 'scale']];
      for (const [field, property] of map) {
        const value = input.transform[field];
        if (!value) continue;
        if (propertyKind(type, property) !== 'vec3') return fail('SCHEMA', `${input.type} has no 3D ${property}`);
        properties[property] = value;
      }
    }
    const { props, rejected } = encodeProperties(input.type, properties);
    if (rejected.length) {
      return fail('PROPERTY_REJECTED', 'Some properties are not allowed', rejected.map((r) => ({ severity: 'error', source: 'schema', message: `${r.key}: ${r.reason}` })));
    }
    const nodePath = input.parentPath === '.' ? input.name : `${input.parentPath}/${input.name}`;
    const pending = this.enqueue(ws, 'engine.node_add', { op: 'node_add', scene: input.scenePath, parent: input.parentPath, type: input.type, name: input.name, props });
    return { ok: true, data: { nodePath, queued: true, pendingOps: pending } };
  }

  private async nodeSetProperties(input: EngineToolInput<'engine.node_set_properties'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (!this.sceneExists(ws, input.scenePath)) return fail('SCENE_NOT_FOUND', `${input.scenePath} does not exist`);
    // The node type is only known to the engine, so check keys against every allowed type
    // here and let the engine reject a key the concrete node does not have.
    const nodeType = await this.lookupNodeType(ws, input.scenePath, input.nodePath);
    if (!nodeType) return fail('NODE_NOT_FOUND', `${input.nodePath} not found in ${input.scenePath}`);
    const { props, rejected } = encodeProperties(nodeType, input.properties);
    const applied = Object.keys(props);
    if (applied.length) this.enqueue(ws, 'engine.node_set_properties', { op: 'node_set', scene: input.scenePath, node: input.nodePath, props });
    return { ok: rejected.length === 0, data: { applied, rejected, queued: applied.length > 0 } };
  }

  /** Type of a node: from the pending queue when just added, otherwise from the saved scene. */
  private async lookupNodeType(ws: ProjectWorkspace, scenePath: string, nodePath: string): Promise<AllowedNodeType | null> {
    const queue = this.queues.get(this.queueKey(ws)) || [];
    for (const item of [...queue].reverse()) {
      const op = item.op;
      if (op.op === 'node_add' && op.scene === scenePath && (op.parent === '.' ? op.name : `${op.parent}/${op.name}`) === nodePath) return op.type as AllowedNodeType;
      if (op.op === 'scene_create' && op.path === scenePath && nodePath === '.') return op.rootType as AllowedNodeType;
    }
    const flushed = await this.flush(ws, [{ op: 'tree_get', scene: scenePath, depth: 16 }]);
    const tree = flushed.extraResults[0]?.tree;
    const find = (node: SceneTreeNode | undefined): SceneTreeNode | undefined => {
      if (!node) return undefined;
      if (node.path === nodePath) return node;
      for (const child of node.children) {
        const hit = find(child);
        if (hit) return hit;
      }
      return undefined;
    };
    const hit = find(tree);
    return hit ? (hit.type as AllowedNodeType) : null;
  }

  private async nodeRemove(input: EngineToolInput<'engine.node_remove'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (input.nodePath === '.') return fail('SCHEMA', 'The scene root cannot be removed');
    if (!this.sceneExists(ws, input.scenePath)) return fail('SCENE_NOT_FOUND', `${input.scenePath} does not exist`);
    const pending = this.enqueue(ws, 'engine.node_remove', { op: 'node_remove', scene: input.scenePath, node: input.nodePath });
    return { ok: true, data: { queued: true, pendingOps: pending } };
  }

  // ---------- scripts ----------

  private templateSource(id: VettedScriptId): string {
    return fs.readFileSync(path.join(this.config.runnerDir!, 'vetted', `${id}.gd`), 'utf8');
  }

  /** Exported variable names declared in a vetted template. */
  templateVars(id: VettedScriptId): string[] {
    return [...this.templateSource(id).matchAll(/^@export var ([A-Za-z_][A-Za-z0-9_]*)/gm)].map((m) => m[1]);
  }

  private async scriptWrite(input: EngineToolInput<'engine.script_write'>, ctx: EngineCallContext): Promise<ToolResult> {
    if (!this.config.allowModelScripts) {
      return fail('MODEL_SCRIPTS_DISABLED', 'Model-authored GDScript is disabled on this server (GODOT_ALLOW_MODEL_SCRIPTS=false). Use engine.script_from_template.');
    }
    const ws = this.existing(ctx, input.projectId);
    const violations = lintGdScript(input.source, input.path);
    if (violations.length) return { ok: false, data: { path: input.path, policy: { ok: false, violations } }, diagnostics: violations, error: { code: 'SCRIPT_POLICY', message: 'Script was not saved: it breaks the SINA script policy' } };
    if (this.runner.isolationMode() !== 'bwrap') {
      return fail('ISOLATION_UNAVAILABLE', 'Model-authored scripts can only run inside the bwrap sandbox, which is not available on this host.');
    }
    ws.writeText(input.path, input.source);
    const meta = ws.readMeta();
    delete meta.trustedScripts[input.path];
    ws.writeMeta(meta);
    return { ok: true, data: { path: input.path, policy: { ok: true, violations: [] } } };
  }

  private async scriptFromTemplate(input: EngineToolInput<'engine.script_from_template'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (!(VETTED_SCRIPT_IDS as readonly string[]).includes(input.template)) return fail('TEMPLATE_NOT_FOUND', 'Unknown script template');
    const source = this.templateSource(input.template);
    ws.writeText(input.path, source);
    const meta = ws.readMeta();
    meta.trustedScripts[input.path] = sha256(source);
    ws.writeMeta(meta);
    return { ok: true, data: { path: input.path, template: input.template, vars: this.templateVars(input.template) } };
  }

  private async scriptAttach(input: EngineToolInput<'engine.script_attach'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (!this.sceneExists(ws, input.scenePath)) return fail('SCENE_NOT_FOUND', `${input.scenePath} does not exist`);
    const scriptAbs = ws.resolveRes(input.scriptPath);
    if (!fs.existsSync(scriptAbs)) return fail('SCRIPT_NOT_FOUND', `${input.scriptPath} does not exist`);
    const vars: Record<string, unknown> = {};
    const rejected: Array<{ key: string; reason: string }> = [];
    for (const [key, value] of Object.entries(input.vars || {})) {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key) || key === 'script') { rejected.push({ key, reason: 'invalid variable name' }); continue; }
      const encoded = encodeScriptVar(value);
      if (encoded.ok) vars[key] = encoded.value;
      else rejected.push({ key, reason: encoded.reason });
    }
    if (rejected.length) return fail('PROPERTY_REJECTED', 'Some script variables are not allowed', rejected.map((r) => ({ severity: 'error', source: 'schema', message: `${r.key}: ${r.reason}` })));
    const pending = this.enqueue(ws, 'engine.script_attach', { op: 'script_attach', scene: input.scenePath, node: input.nodePath, script: input.scriptPath, vars });
    return { ok: true, data: { nodePath: input.nodePath, scriptPath: input.scriptPath, queued: true, pendingOps: pending } };
  }

  // ---------- vetted assets ----------

  /** Copy a pinned, licence-checked library asset (e.g. the Vazirmatn font) into the project. */
  private async assetFromLibrary(input: EngineToolInput<'engine.asset_from_library'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const asset = LIBRARY_ASSETS[input.asset];
    if (!asset) return fail('ASSET_NOT_FOUND', 'Unknown library asset');
    const contents = asset.files.map((file) => ({ file, data: fs.readFileSync(path.join(this.config.runnerDir!, 'assets', file.source)) }));
    for (const { file, data } of contents) {
      if (sha256(data) !== file.sha256) return fail('ASSET_INTEGRITY', `${file.source} does not match its pinned SHA-256`);
    }
    ws.checkQuota(contents.reduce((sum, c) => sum + c.data.length, 0), true);
    for (const { file, data } of contents) {
      const abs = ws.resolveRes(file.res);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, data);
    }
    let manifest: { assets: Record<string, unknown> } = { assets: {} };
    try {
      manifest = JSON.parse(fs.readFileSync(ws.resolveRes(ASSET_MANIFEST_RES), 'utf8'));
    } catch { /* first asset */ }
    manifest.assets[asset.id] = { title: asset.title, license: asset.license, origin: asset.origin, files: asset.files.map((f) => f.res) };
    ws.writeText(ASSET_MANIFEST_RES, JSON.stringify(manifest, null, 2) + '\n');
    return { ok: true, data: { asset: asset.id, files: asset.files.map((f) => f.res), license: asset.license } };
  }

  /**
   * Copy one CC0 3D library asset (catalog id) into a fixed slot under res://assets3d/ and record it
   * in res://assets3d/sina_assets3d.json, so a stored game can place it again when it is restored.
   */
  private async asset3dPlace(input: EngineToolInput<'engine.asset3d_place'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const asset = LIBRARY3D[input.asset];
    if (!asset) return fail('ASSET_NOT_FOUND', 'Unknown 3D library asset');
    if (asset.kind !== ASSET3D_SLOTS[input.slot]) return fail('ASSET_SLOT_MISMATCH', `${asset.id} (${asset.kind}) cannot fill slot ${input.slot}`);
    const files = slotFiles(asset, input.slot);
    const contents = files.map((file) => ({ file, data: fs.readFileSync(path.join(this.config.runnerDir!, 'assets', file.source)) }));
    for (const { file, data } of contents) {
      if (sha256(data) !== file.sha256) return fail('ASSET_INTEGRITY', `${file.source} does not match its pinned SHA-256`);
    }
    ws.checkQuota(contents.reduce((sum, c) => sum + c.data.length, 0), true);
    for (const { file, data } of contents) {
      const abs = ws.resolveRes(file.res);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, data);
    }
    let manifest: { license: string; slots: Record<string, unknown> } = { license: 'CC0-1.0 (SINA 3D asset library)', slots: {} };
    try {
      manifest = JSON.parse(fs.readFileSync(ws.resolveRes(LIBRARY3D_MANIFEST_RES), 'utf8'));
    } catch { /* first placement */ }
    manifest.slots[input.slot] = { asset: asset.id, title: asset.title, license: asset.license, source: asset.source, files: files.map((f) => f.res) };
    ws.writeText(LIBRARY3D_MANIFEST_RES, JSON.stringify(manifest, null, 2) + '\n', true);
    return { ok: true, data: { asset: asset.id, slot: input.slot, files: files.map((f) => f.res), bytes: files.reduce((n, f) => n + f.bytes, 0), license: asset.license } };
  }

  /**
   * SINA procedural media: generate sound effects, the music loop and sprites
   * with SINA's own code (no bytes come from the caller) into res://media/ plus
   * the manifest the vetted sina_media.gd template reads. The hash of every
   * file is recorded in meta.json (outside the project), so the packer can
   * prove each binary it ships was written here.
   */
  private async mediaGenerate(input: EngineToolInput<'engine.media_generate'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const { projectId: _projectId, ...params } = input;
    const { files, manifest } = generateGameMedia(params);
    const manifestText = JSON.stringify(manifest, null, 2) + '\n';
    ws.checkQuota(files.reduce((sum, f) => sum + f.data.length, 0) + manifestText.length, true);
    const mediaDir = ws.resolveRes('res://media');
    fs.rmSync(mediaDir, { recursive: true, force: true });
    for (const file of files) {
      const abs = ws.resolveRes(file.res);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, file.data);
    }
    ws.writeText(MEDIA_MANIFEST_RES, manifestText, true);
    const meta = ws.readMeta();
    meta.generatedMedia = Object.fromEntries(files.map((f) => [f.res, f.sha256]));
    ws.writeMeta(meta);
    return {
      ok: true,
      data: {
        manifest: MEDIA_MANIFEST_RES,
        files: files.map((f) => ({ path: f.res, kind: f.kind, name: f.name, bytes: f.data.length, sha256: f.sha256 })),
        totalBytes: files.reduce((sum, f) => sum + f.data.length, 0),
        music: manifest.music,
        mood: params.mood,
      },
    };
  }

  // ---------- observing tools ----------

  private async opsFlush(input: EngineToolInput<'engine.ops_flush'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const flushed = await this.flush(ws);
    return { ok: flushed.ok, data: { applied: flushed.results.filter((r) => r.ok).length, failed: flushed.results.filter((r) => !r.ok).length }, diagnostics: flushed.diagnostics };
  }

  private async sceneTreeGet(input: EngineToolInput<'engine.scene_tree_get'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (!this.sceneExists(ws, input.scenePath)) return fail('SCENE_NOT_FOUND', `${input.scenePath} does not exist`);
    const flushed = await this.flush(ws, [{ op: 'tree_get', scene: input.scenePath, depth: input.depth }]);
    const tree = flushed.extraResults[0]?.tree;
    return { ok: !!tree && flushed.ok, data: tree ? { tree } : undefined, diagnostics: flushed.diagnostics };
  }

  private async scriptCheck(input: EngineToolInput<'engine.script_check'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const flushed = await this.flush(ws);
    const paths = input.paths?.length ? input.paths : ws.listFiles().filter((f) => f.res.endsWith('.gd')).map((f) => f.res);
    const diagnostics: Diagnostic[] = [...flushed.diagnostics];
    for (const scriptPath of paths) {
      if (!fs.existsSync(ws.resolveRes(scriptPath))) {
        diagnostics.push({ severity: 'error', source: 'engine', file: scriptPath, message: 'Script not found' });
        continue;
      }
      const run = await this.godot(ws, ['--check-only', '--script', scriptPath], this.config.runTimeoutMs);
      const found = parseGodotLog(run.output).filter((d) => d.severity !== 'info');
      if (run.exitCode !== 0 && !hasErrors(found)) {
        found.push({ severity: 'error', source: 'engine', file: scriptPath, message: `Script check failed (exit ${run.exitCode}${run.timedOut ? ', timed out' : ''})` });
      }
      diagnostics.push(...found.map((d) => ({ ...d, file: d.file || scriptPath })));
    }
    return { ok: !hasErrors(diagnostics), data: { checked: paths.length }, diagnostics };
  }

  private async runHeadless(input: EngineToolInput<'engine.run_headless'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const flushed = await this.flush(ws);
    if (!flushed.ok) return { ok: false, error: { code: 'SCENE_EDITS_FAILED', message: 'Queued scene edits failed' }, diagnostics: flushed.diagnostics };
    const soak = input.soak;
    const args: string[] = [];
    if (soak?.exportedPack) {
      const pck = path.join(ws.exportDir, 'web', 'index.pck');
      if (!fs.existsSync(pck)) return fail('EXPORT_MISSING', 'Soak on the exported pack needs engine.export_web first');
      args.push('--main-pack', pck);
    }
    // A soak run may restart the scene; leave headroom over the probe's own frame target.
    const frames = soak ? Math.min(3600, soak.frames + 600) : input.frames;
    args.push('--quit-after', String(frames));
    if (input.fixedFps || soak) args.push('--fixed-fps', String(input.fixedFps || 60));
    if (input.scenePath) {
      if (!fs.existsSync(ws.resolveRes(input.scenePath))) return fail('SCENE_NOT_FOUND', `${input.scenePath} does not exist`);
      args.push(input.scenePath);
    }
    if (input.selfTest) args.push('--', '--sina-autotest');
    else if (soak) {
      args.push('--', '--sina-soak', `--sina-soak-seed=${soak.seed}`, `--sina-soak-frames=${soak.frames}`);
      // The server engine always runs headless (dummy renderer, no framebuffer): screenshots are skipped there.
      if (soak.screenshots) args.push('--sina-soak-shots');
      this.clearSoakShots(ws);
    }
    const run = await this.godot(ws, args, input.timeoutMs);
    const diagnostics = parseGodotLog(run.output);
    // Cap chatty markers (a soak restarts the scene many times) but never drop the probe's own verdict lines.
    const allMarkers = run.output.split('\n').map((line) => line.trim()).filter((line) => /^SINA_[A-Z_]+/.test(line));
    let chatty = 0;
    const markers = allMarkers.filter((line) => /^SINA_SOAK_/.test(line) || chatty++ < 80);
    const logArtifact = this.saveLog(ws, soak ? 'soak' : 'run', run.output);
    const ok = !run.timedOut && run.exitCode === 0 && !hasErrors(diagnostics);
    return {
      ok,
      data: {
        exitCode: run.exitCode, timedOut: run.timedOut, durationMs: run.durationMs, peakRssMb: run.peakRssMb,
        sandbox: run.sandbox, logArtifact, logExcerpt: excerpt(run.output), markers,
        ...(soak ? { screenshots: this.collectSoakShots(ws) } : {}),
      },
      diagnostics: diagnostics.filter((d) => d.severity !== 'info'),
    };
  }

  /** PNGs the soak probe wrote under user:// (only with a real renderer). */
  private soakShotFiles(ws: ProjectWorkspace): string[] {
    const found: string[] = [];
    const walk = (dir: string, depth: number): void => {
      if (depth > 6 || !fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(abs, depth + 1);
        else if (/^sina_soak_\d+\.png$/.test(entry.name)) found.push(abs);
      }
    };
    walk(ws.homeDir, 0);
    return found.slice(0, 5);
  }

  private clearSoakShots(ws: ProjectWorkspace): void {
    for (const file of this.soakShotFiles(ws)) fs.rmSync(file, { force: true });
  }

  private collectSoakShots(ws: ProjectWorkspace): string[] {
    const out = path.join(ws.exportDir, 'soak');
    const files = this.soakShotFiles(ws);
    if (!files.length) return [];
    fs.mkdirSync(out, { recursive: true });
    return files.map((file) => {
      const dest = path.join(out, path.basename(file));
      fs.copyFileSync(file, dest);
      return path.relative(ws.dir, dest);
    });
  }

  /** engine.test_run: one headless run plus basic assertions over its markers, parsed diagnostics and resources. */
  private async testRun(input: EngineToolInput<'engine.test_run'>, ctx: EngineCallContext): Promise<ToolResult> {
    const run = await this.runHeadless({
      projectId: input.projectId, scenePath: input.scenePath, frames: input.frames, fixedFps: input.fixedFps, timeoutMs: input.timeoutMs, selfTest: input.selfTest,
    }, ctx);
    if (!run.data) return run;
    const data = run.data as Record<string, any>;
    const markers: string[] = data.markers || [];
    const diagnostics = run.diagnostics || [];
    const errors = diagnostics.filter((d) => d.severity === 'error');
    const warnings = diagnostics.filter((d) => d.severity === 'warning');
    const a = input.assertions;
    const checks: Array<{ name: string; ok: boolean; detail?: string }> = [];
    if (a.mustExitCleanly) checks.push({ name: 'exit', ok: data.exitCode === 0 && !data.timedOut, detail: `exit ${data.exitCode}${data.timedOut ? ', timed out' : ''}` });
    checks.push({ name: 'errors', ok: errors.length <= a.maxErrors, detail: `${errors.length} error(s), max ${a.maxErrors}` });
    if (a.maxWarnings !== undefined) checks.push({ name: 'warnings', ok: warnings.length <= a.maxWarnings, detail: `${warnings.length} warning(s), max ${a.maxWarnings}` });
    if (a.maxPeakRssMb !== undefined && typeof data.peakRssMb === 'number') checks.push({ name: 'peakRssMb', ok: data.peakRssMb <= a.maxPeakRssMb, detail: `${data.peakRssMb} MB, max ${a.maxPeakRssMb}` });
    for (const prefix of a.expectMarkers) checks.push({ name: `expect ${prefix}`, ok: markers.some((m) => m.startsWith(prefix)) });
    for (const prefix of a.forbidMarkers) {
      const hit = markers.find((m) => m.startsWith(prefix));
      checks.push({ name: `forbid ${prefix}`, ok: !hit, ...(hit ? { detail: hit } : {}) });
    }
    const passed = checks.every((c) => c.ok);
    return {
      ok: passed,
      data: { ...data, passed, checks, errorCount: errors.length, warningCount: warnings.length },
      diagnostics,
      ...(passed ? {} : { error: { code: 'TEST_FAILED', message: `test_run failed: ${checks.filter((c) => !c.ok).map((c) => c.name).join(', ')}` } }),
    };
  }

  private async exportWeb(input: EngineToolInput<'engine.export_web'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    if (!this.config.webDir) return fail('WEB_TEMPLATE_MISSING', 'Godot web export template is not installed (GODOT_WEB_DIR)');
    const flushed = await this.flush(ws);
    if (!flushed.ok) return { ok: false, error: { code: 'SCENE_EDITS_FAILED', message: 'Queued scene edits failed' }, diagnostics: flushed.diagnostics };
    const webDir = path.join(ws.exportDir, 'web');
    fs.rmSync(webDir, { recursive: true, force: true });
    fs.mkdirSync(webDir, { recursive: true });
    const pck = path.join(webDir, 'index.pck');
    const files = ws.listFiles();
    let run: RunResult;
    if (this.config.exportMode === 'editor') {
      if (!this.config.webTemplateZip) return fail('WEB_TEMPLATE_MISSING', 'GODOT_WEB_TEMPLATE_ZIP is required for ENGINE_EXPORT_MODE=editor');
      const editorOut = path.join(ws.exportDir, 'editor');
      fs.rmSync(editorOut, { recursive: true, force: true });
      fs.mkdirSync(editorOut, { recursive: true });
      fs.writeFileSync(path.join(ws.projectDir, 'export_presets.cfg'), renderExportPresets(this.config.webTemplateZip, path.join(editorOut, 'index.html')));
      run = await this.godot(ws, ['--export-release', 'Web', path.join(editorOut, 'index.html')], Math.max(this.config.runTimeoutMs, 120000), [this.config.webTemplateZip]);
      if (fs.existsSync(path.join(editorOut, 'index.pck'))) fs.copyFileSync(path.join(editorOut, 'index.pck'), pck);
    } else {
      const generated = ws.readMeta().generatedMedia || {};
      const isGeneratedMedia = (f: { res: string; abs: string }): boolean => PACKABLE_MEDIA_EXT.has(path.extname(f.res).toLowerCase())
        && f.res.startsWith('res://media/') && generated[f.res] === sha256(fs.readFileSync(f.abs));
      // CC0 3D library files placed by engine.asset3d_place: packed raw (the vetted pro_* templates decode them at runtime).
      const isLibrary3d = (f: { res: string; abs: string }): boolean => PACKABLE_LIBRARY3D_EXT.has(path.extname(f.res).toLowerCase())
        && f.res.startsWith('res://assets3d/') && LIBRARY3D_SHA256.has(sha256(fs.readFileSync(f.abs)));
      const needsImport = files.filter((f) => ASSET_EXT_NEEDING_IMPORT.has(path.extname(f.res).toLowerCase()) && !isGeneratedMedia(f) && !isLibrary3d(f));
      if (needsImport.length) {
        return fail('ASSETS_NEED_EDITOR_EXPORT', `Binary assets (${needsImport.slice(0, 3).map((f) => f.res).join(', ')}) need ENGINE_EXPORT_MODE=editor`);
      }
      const unvetted = files.filter((f) => PACKABLE_LIBRARY_EXT.has(path.extname(f.res).toLowerCase()) && !LIBRARY_BINARY_SHA256.has(sha256(fs.readFileSync(f.abs))));
      if (unvetted.length) return fail('ASSET_NOT_VETTED', `Only SINA library assets can be packed: ${unvetted.slice(0, 3).map((f) => f.res).join(', ')}`);
      const packList = files.filter((f) => f.res === 'res://project.godot' || PACKABLE_TEXT_EXT.has(path.extname(f.res).toLowerCase())
        || PACKABLE_LIBRARY_EXT.has(path.extname(f.res).toLowerCase()) || isGeneratedMedia(f) || isLibrary3d(f)).map((f) => f.res);
      const listFile = path.join(ws.runDir, 'pack-list.txt');
      fs.writeFileSync(listFile, packList.join('\n') + '\n');
      const classCache = path.join(ws.runDir, 'global_script_class_cache.cfg');
      fs.writeFileSync(classCache, 'list=[]\n');
      run = await this.godot(ws, ['--script', 'res://.sina/sina_pack.gd', '--', '--out', pck, '--list', listFile, '--class-cache', classCache], this.config.runTimeoutMs);
    }
    const diagnostics = parseGodotLog(run.output).filter((d) => d.severity !== 'info');
    const logArtifact = this.saveLog(ws, 'export', run.output);
    if (!fs.existsSync(pck) || run.exitCode !== 0) {
      diagnostics.push({ severity: 'error', source: 'engine', message: `Web export failed (exit ${run.exitCode}${run.timedOut ? ', timed out' : ''})` });
      return { ok: false, error: { code: 'EXPORT_FAILED', message: 'Web export failed' }, data: { logArtifact, logExcerpt: excerpt(run.output) }, diagnostics };
    }

    // Validate the exported pack exactly as the browser will load it: boot it headless.
    const verify = await this.godot(ws, ['--main-pack', pck, '--quit-after', '30'], this.config.runTimeoutMs);
    const verifyDiagnostics = parseGodotLog(verify.output).filter((d) => d.severity !== 'info');
    const projectText = fs.readFileSync(path.join(ws.projectDir, 'project.godot'), 'utf8');
    const wasmSize = fs.statSync(path.join(this.config.webDir, 'godot.wasm')).size;
    const html = renderGamePage({
      title: input.page?.title || getProjectSetting(projectText, 'application/config/name') || 'SINA Game',
      subtitle: input.page?.subtitle,
      language: input.page?.language,
      controlsHint: input.page?.controlsHint,
      pckSize: fs.statSync(pck).size,
      wasmSize,
    });
    fs.writeFileSync(path.join(webDir, 'index.html'), html);
    const own = fs.readdirSync(webDir).map((file) => ({ file, size: fs.statSync(path.join(webDir, file)).size }));
    return {
      ok: verify.exitCode === 0 && !hasErrors(verifyDiagnostics),
      data: {
        mode: this.config.exportMode,
        dir: path.relative(ws.dir, webDir),
        files: [...own.map((f) => f.file), ...SHARED_ENGINE_FILES],
        sizeBytes: own.reduce((sum, f) => sum + f.size, 0),
        sharedEngineBytes: wasmSize,
        exportDurationMs: run.durationMs,
        exportPeakRssMb: run.peakRssMb,
        verify: { exitCode: verify.exitCode, durationMs: verify.durationMs, peakRssMb: verify.peakRssMb, logExcerpt: excerpt(verify.output) },
        logArtifact,
        sandbox: run.sandbox,
      },
      diagnostics: [...diagnostics, ...verifyDiagnostics],
    };
  }

  private async projectPackage(input: EngineToolInput<'engine.project_package'>, ctx: EngineCallContext): Promise<ToolResult> {
    const ws = this.existing(ctx, input.projectId);
    const flushed = await this.flush(ws);
    const files = ws.listFiles();
    const slug = (getProjectSetting(fs.readFileSync(path.join(ws.projectDir, 'project.godot'), 'utf8'), 'application/config/name') || 'sina-game')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'sina-game';
    const readme = `# ${slug}\n\nGodot ${GODOT_PINNED_VERSION} project generated by SINA AI STUDIO.\nOpen this folder in the Godot ${GODOT_PINNED_VERSION.replace('.stable', '')} editor (standard build), or run:\n\n    godot --path .\n\nGodot Engine is MIT licensed: https://godotengine.org/license/\n`;
    const entries = [
      ...files.map((f) => ({ path: `${slug}/${f.res.slice('res://'.length)}`, content: fs.readFileSync(f.abs) })),
      { path: `${slug}/README.md`, content: readme },
    ];
    const zip = createZip(entries);
    const zipPath = path.join(ws.exportDir, 'project.zip');
    fs.mkdirSync(ws.exportDir, { recursive: true });
    fs.writeFileSync(zipPath, zip);
    return {
      ok: flushed.ok,
      data: {
        artifact: path.relative(ws.dir, zipPath), sha256: sha256(zip), sizeBytes: zip.length,
        manifest: files.map((f) => ({ path: f.res, size: f.size })),
      },
      diagnostics: flushed.diagnostics,
    };
  }
}
