/**
 * Spawns the pinned Godot binary for one engine operation.
 *
 * Layers (docs §8.2–8.3):
 * - scrubbed environment (HOME / XDG_* inside the job dir, fixed PATH, no SINA secrets)
 * - prlimit: address space, CPU seconds, file size, open files
 * - optional bubblewrap: no network, private /tmp and /proc, read-only engine,
 *   only the job directory writable ("--unshare-all --die-with-parent")
 * - wall-clock timeout, then SIGKILL of the whole process group
 * - stdout/stderr capped at 2 MB; peak RSS sampled from /proc
 * - a global concurrency gate so a 512 MB host never runs two engines at once by default
 */
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import logger from '../../../utils/logger';
import { EngineConfig } from '../../config';

export const OUTPUT_CAP_BYTES = 2 * 1024 * 1024;

export interface RunRequest {
  /** Arguments after the binary, e.g. ['--headless', '--path', ws, ...]. */
  args: string[];
  /** The job directory: the only writable path inside the sandbox. */
  jobDir: string;
  homeDir: string;
  timeoutMs: number;
  /** Fail instead of running when bwrap isolation is not available. */
  requireIsolation?: boolean;
  /** Extra read-only paths the process needs (e.g. web template zip). */
  readOnlyPaths?: string[];
}

export interface RunResult {
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  durationMs: number;
  peakRssMb?: number;
  output: string;
  truncated: boolean;
  sandbox: 'bwrap' | 'prlimit' | 'none';
}

export class IsolationUnavailableError extends Error {
  readonly code = 'ISOLATION_UNAVAILABLE';
  constructor() {
    super('Model-authored scripts need the bwrap sandbox (no network, job-dir-only filesystem), which is not available on this host.');
  }
}

let bwrapProbe: { ok: boolean; path?: string; detail?: string } | null = null;

function which(binary: string): string | null {
  for (const dir of ['/usr/bin', '/bin', '/usr/local/bin', '/usr/sbin']) {
    const candidate = path.join(dir, binary);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return null;
}

/** Root-level entries to expose read-only inside bwrap (handles merged-/usr symlinks). */
function systemBinds(): string[] {
  const args: string[] = ['--ro-bind', '/usr', '/usr'];
  for (const entry of ['/lib', '/lib64', '/lib32', '/bin', '/sbin']) {
    try {
      const stat = fs.lstatSync(entry);
      if (stat.isSymbolicLink()) args.push('--symlink', fs.readlinkSync(entry), entry);
      else if (stat.isDirectory()) args.push('--ro-bind', entry, entry);
    } catch {
      // not present on this system
    }
  }
  if (fs.existsSync('/etc/ld.so.cache')) args.push('--ro-bind', '/etc/ld.so.cache', '/etc/ld.so.cache');
  return args;
}

export function probeBwrap(force = false): { ok: boolean; path?: string; detail?: string } {
  if (bwrapProbe && !force) return bwrapProbe;
  const bwrap = which('bwrap');
  if (!bwrap) {
    bwrapProbe = { ok: false, detail: 'bwrap not installed' };
    return bwrapProbe;
  }
  const probe = spawnSync(bwrap, ['--unshare-all', '--die-with-parent', ...systemBinds(), '--proc', '/proc', '--dev', '/dev',
    '--tmpfs', '/tmp', '/bin/sh', '-c', 'exit 0'], { timeout: 5000, encoding: 'utf8' });
  bwrapProbe = probe.status === 0
    ? { ok: true, path: bwrap }
    : { ok: false, path: bwrap, detail: (probe.stderr || probe.error?.message || `exit ${probe.status}`).trim().slice(0, 300) };
  return bwrapProbe;
}

class Gate {
  private active = 0;
  private waiters: Array<() => void> = [];
  constructor(private readonly limit: number) {}
  async acquire(): Promise<() => void> {
    if (this.active >= this.limit) await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.active += 1;
    return () => {
      this.active -= 1;
      const next = this.waiters.shift();
      if (next) next();
    };
  }
}

export class GodotRunner {
  private readonly gate: Gate;

  constructor(private readonly config: EngineConfig) {
    this.gate = new Gate(config.maxConcurrency);
  }

  get binary(): string {
    if (!this.config.godotBin) throw new Error('GODOT_BIN is not configured');
    return this.config.godotBin;
  }

  /** Which isolation a run would get right now. */
  isolationMode(): 'bwrap' | 'prlimit' | 'none' {
    const mode = this.config.sandbox;
    if (mode === 'none') return 'none';
    if (mode === 'bwrap' || mode === 'auto') {
      if (probeBwrap().ok) return 'bwrap';
      if (mode === 'bwrap') return 'none';
    }
    return which('prlimit') ? 'prlimit' : 'none';
  }

  version(): string | null {
    if (!this.config.godotBin) return null;
    const result = spawnSync(this.config.godotBin, ['--headless', '--version'], {
      timeout: 15000, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: '/tmp' },
    });
    const match = String(result.stdout || '').match(/^\s*(\d+\.\d+(?:\.\d+)?\.[a-z0-9]+)/m);
    return match ? match[1] : null;
  }

  private env(homeDir: string): NodeJS.ProcessEnv {
    return {
      HOME: homeDir,
      XDG_DATA_HOME: path.join(homeDir, '.local', 'share'),
      XDG_CONFIG_HOME: path.join(homeDir, '.config'),
      XDG_CACHE_HOME: path.join(homeDir, '.cache'),
      PATH: '/usr/bin:/bin',
      LANG: 'C.UTF-8',
    };
  }

  private command(req: RunRequest, isolation: 'bwrap' | 'prlimit' | 'none'): { file: string; args: string[] } {
    const binary = this.binary;
    // CPU seconds are summed over all engine threads, so allow several cores worth.
    const cpuSeconds = Math.ceil(req.timeoutMs / 1000) * 4 + 5;
    const prlimit = which('prlimit');
    const limits = prlimit
      ? [prlimit, `--as=${this.config.rlimitAsMb * 1024 * 1024}`, `--cpu=${cpuSeconds}`, `--fsize=${50 * 1024 * 1024}`, '--nofile=256', '--']
      : [];
    if (isolation === 'bwrap') {
      const bwrap = probeBwrap().path!;
      const engineDir = path.dirname(binary);
      const roBinds = [engineDir, ...(req.readOnlyPaths || [])]
        .filter((p, index, all) => all.indexOf(p) === index && fs.existsSync(p))
        .flatMap((p) => ['--ro-bind', p, p]);
      const env = this.env(req.homeDir);
      const envArgs = Object.entries(env).flatMap(([key, value]) => ['--setenv', key, String(value)]);
      const args = [
        '--unshare-all', '--die-with-parent', '--new-session', '--clearenv', ...envArgs,
        ...systemBinds(), '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
        ...roBinds, '--bind', req.jobDir, req.jobDir, '--chdir', req.jobDir,
        ...limits, binary, ...req.args,
      ];
      return { file: bwrap, args };
    }
    if (isolation === 'prlimit' && limits.length) return { file: limits[0], args: [...limits.slice(1), binary, ...req.args] };
    return { file: binary, args: req.args };
  }

  async run(req: RunRequest): Promise<RunResult> {
    const isolation = this.isolationMode();
    if (req.requireIsolation && isolation !== 'bwrap') throw new IsolationUnavailableError();
    for (const dir of [req.homeDir, path.join(req.homeDir, '.local', 'share'), path.join(req.homeDir, '.config'), path.join(req.homeDir, '.cache')]) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const release = await this.gate.acquire();
    try {
      return await this.spawnOnce(req, isolation);
    } finally {
      release();
    }
  }

  private spawnOnce(req: RunRequest, isolation: 'bwrap' | 'prlimit' | 'none'): Promise<RunResult> {
    const { file, args } = this.command(req, isolation);
    const started = Date.now();
    return new Promise((resolve) => {
      const child = spawn(file, args, {
        cwd: req.jobDir,
        env: this.env(req.homeDir),
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const chunks: Buffer[] = [];
      let bytes = 0;
      let truncated = false;
      let timedOut = false;
      let peakKb = 0;
      const collect = (data: Buffer): void => {
        if (bytes >= OUTPUT_CAP_BYTES) { truncated = true; return; }
        const room = OUTPUT_CAP_BYTES - bytes;
        const slice = data.length > room ? data.subarray(0, room) : data;
        if (slice.length < data.length) truncated = true;
        chunks.push(slice);
        bytes += slice.length;
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);
      const killGroup = (): void => {
        try { if (child.pid) process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
      };
      const sampleRss = (): void => {
        if (!child.pid) return;
        const pids = [child.pid];
        try {
          const children = fs.readFileSync(`/proc/${child.pid}/task/${child.pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean);
          pids.push(...children.map(Number));
          for (const pid of children) {
            try {
              pids.push(...fs.readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number));
            } catch { /* gone */ }
          }
        } catch { /* /proc unavailable */ }
        for (const pid of pids) {
          try {
            const match = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmHWM:\s+(\d+)/);
            if (match) peakKb = Math.max(peakKb, Number(match[1]));
          } catch { /* gone */ }
        }
      };
      const sampler = setInterval(sampleRss, 100);
      const timer = setTimeout(() => {
        timedOut = true;
        killGroup();
      }, req.timeoutMs);
      const finish = (code: number | null, signal: NodeJS.Signals | null, errorText?: string): void => {
        clearTimeout(timer);
        clearInterval(sampler);
        killGroup();
        let output = Buffer.concat(chunks).toString('utf8');
        if (errorText) output += `\nERROR: ${errorText}`;
        if (timedOut) output += `\nERROR: Engine run timed out after ${req.timeoutMs} ms and was killed`;
        resolve({
          exitCode: code,
          signal: signal || null,
          timedOut,
          durationMs: Date.now() - started,
          peakRssMb: peakKb ? Math.round(peakKb / 1024) : undefined,
          output,
          truncated,
          sandbox: isolation,
        });
      };
      child.on('error', (error) => finish(null, null, `Failed to start the engine: ${error.message}`));
      child.on('close', (code, signal) => finish(code, signal));
    }).then((result) => {
      const r = result as RunResult;
      logger.debug?.(`[GodotRunner] ${r.sandbox} exit=${r.exitCode} ${r.durationMs}ms rss=${r.peakRssMb ?? '?'}MB`);
      return r;
    });
  }
}
