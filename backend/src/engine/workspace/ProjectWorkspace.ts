/**
 * Per-project engine workspace on local disk.
 *
 *   <workRoot>/<userId>/<projectId>/
 *     project/   the Godot project root (the only path ever passed to --path)
 *     home/      HOME / XDG dirs for the engine process
 *     run/       ops.json, result.json, file lists
 *     export/    web build output
 *     meta.json  trusted (vetted) script hashes
 *
 * Every agent path is a res:// path. It is normalised, must stay inside
 * project/, and must not touch protected locations.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { EngineError, RES_PATH } from '../types';

export const PROJECT_QUOTA = { maxBytes: 50 * 1024 * 1024, maxFiles: 500, maxScriptBytes: 512 * 1024, maxScenes: 64 };

const ALLOWED_WRITE_EXT = new Set(['.tscn', '.tres', '.gd', '.png', '.jpg', '.webp', '.ogg', '.wav', '.glb', '.json', '.txt']);
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;
/** assets3d/ holds SINA's CC0 3D library files and their manifest; only engine.asset3d_place writes there. */
const PROTECTED_PREFIXES = ['.sina/', '.godot/', 'addons/', 'assets3d/'];
const PROTECTED_FILES = new Set(['project.godot', 'export_presets.cfg']);

export interface WorkspaceMeta {
  trustedScripts: Record<string, string>;
  /** res:// path → SHA-256 of each binary engine.media_generate wrote (the only generated binaries the packer ships). */
  generatedMedia?: Record<string, string>;
  createdAt: string;
  template?: string;
}

export function sha256(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export class ProjectWorkspace {
  readonly dir: string;
  readonly projectDir: string;
  readonly homeDir: string;
  readonly runDir: string;
  readonly exportDir: string;

  constructor(workRoot: string, readonly userId: string, readonly projectId: string) {
    if (!SAFE_ID.test(userId)) throw new EngineError('INVALID_USER', 'Invalid user id');
    if (!SAFE_ID.test(projectId)) throw new EngineError('INVALID_PROJECT', 'Invalid project id');
    const root = path.resolve(workRoot);
    const dir = path.resolve(root, path.basename(userId), path.basename(projectId));
    if (!dir.startsWith(root + path.sep)) throw new EngineError('INVALID_PROJECT', 'Invalid project path');
    this.dir = dir;
    this.projectDir = path.join(dir, 'project');
    this.homeDir = path.join(dir, 'home');
    this.runDir = path.join(dir, 'run');
    this.exportDir = path.join(dir, 'export');
  }

  exists(): boolean {
    return fs.existsSync(path.join(this.projectDir, 'project.godot'));
  }

  ensureDirs(): void {
    for (const d of [this.projectDir, this.homeDir, this.runDir, this.exportDir]) fs.mkdirSync(d, { recursive: true });
  }

  /** Map a res:// path to an absolute path inside project/ (read access). */
  resolveRes(resPath: string): string {
    if (typeof resPath !== 'string' || !resPath.startsWith('res://') || resPath.includes('\0')) {
      throw new EngineError('INVALID_PATH', `Not a res:// path: ${resPath}`);
    }
    const relative = resPath.slice('res://'.length);
    if (relative.split('/').some((segment) => segment === '..')) throw new EngineError('INVALID_PATH', 'Path must not contain ..');
    const absolute = path.resolve(this.projectDir, relative);
    if (absolute !== this.projectDir && !absolute.startsWith(this.projectDir + path.sep)) {
      throw new EngineError('INVALID_PATH', 'Path escapes the project');
    }
    return absolute;
  }

  /** Map a res:// path for writing by an agent: protected locations and file types are refused. */
  resolveWritable(resPath: string): string {
    if (!RES_PATH.test(resPath)) throw new EngineError('INVALID_PATH', `Path not allowed: ${resPath}`);
    const relative = resPath.slice('res://'.length);
    if (PROTECTED_FILES.has(relative) || PROTECTED_PREFIXES.some((prefix) => relative.startsWith(prefix))) {
      throw new EngineError('PROTECTED_PATH', `Path is protected: ${resPath}`);
    }
    if (!ALLOWED_WRITE_EXT.has(path.extname(relative).toLowerCase())) {
      throw new EngineError('FILE_TYPE_NOT_ALLOWED', `File type not allowed: ${resPath}`);
    }
    return this.resolveRes(resPath);
  }

  toRes(absolute: string): string {
    return 'res://' + path.relative(this.projectDir, absolute).split(path.sep).join('/');
  }

  /** All project files (excluding .godot/ and .sina/), as res:// paths. */
  listFiles(): Array<{ res: string; abs: string; size: number }> {
    const out: Array<{ res: string; abs: string; size: number }> = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name);
        const rel = path.relative(this.projectDir, abs).split(path.sep).join('/');
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          if (rel === '.godot' || rel === '.sina') continue;
          walk(abs);
        } else if (entry.isFile()) {
          out.push({ res: 'res://' + rel, abs, size: fs.statSync(abs).size });
        }
      }
    };
    if (fs.existsSync(this.projectDir)) walk(this.projectDir);
    return out.sort((a, b) => a.res.localeCompare(b.res));
  }

  /** Throw when writing `extraBytes` more (in a new file when `newFile`) would break a quota. */
  checkQuota(extraBytes: number, newFile: boolean, isScene = false): void {
    const files = this.listFiles();
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (total + extraBytes > PROJECT_QUOTA.maxBytes) throw new EngineError('QUOTA_EXCEEDED', 'Project size quota (50 MB) exceeded');
    if (newFile && files.length + 1 > PROJECT_QUOTA.maxFiles) throw new EngineError('QUOTA_EXCEEDED', 'Project file quota (500) exceeded');
    if (isScene && files.filter((file) => file.res.endsWith('.tscn')).length + 1 > PROJECT_QUOTA.maxScenes) {
      throw new EngineError('QUOTA_EXCEEDED', 'Scene quota (64) exceeded');
    }
  }

  writeText(resPath: string, content: string, trusted = false): void {
    const abs = trusted ? this.resolveRes(resPath) : this.resolveWritable(resPath);
    const isNew = !fs.existsSync(abs);
    this.checkQuota(Buffer.byteLength(content), isNew, resPath.endsWith('.tscn') && isNew);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }

  readMeta(): WorkspaceMeta {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.dir, 'meta.json'), 'utf8')) as WorkspaceMeta;
    } catch {
      return { trustedScripts: {}, createdAt: new Date().toISOString() };
    }
  }

  writeMeta(meta: WorkspaceMeta): void {
    fs.writeFileSync(path.join(this.dir, 'meta.json'), JSON.stringify(meta, null, 2));
  }

  /** Scripts whose content is not a SINA vetted template (i.e. model-authored or edited). */
  untrustedScripts(): string[] {
    const meta = this.readMeta();
    return this.listFiles()
      .filter((file) => file.res.endsWith('.gd'))
      .filter((file) => meta.trustedScripts[file.res] !== sha256(fs.readFileSync(file.abs)))
      .map((file) => file.res);
  }

  sizeBytes(): number {
    return this.listFiles().reduce((sum, file) => sum + file.size, 0);
  }

  remove(): void {
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  static isValidResPath(value: string): boolean {
    return RES_PATH.test(value) && !value.split('/').includes('..');
  }
}
