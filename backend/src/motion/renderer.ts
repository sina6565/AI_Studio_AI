/**
 * SINA AI STUDIO - Motion graphics renderer (original SINA code).
 *
 * Writes a composition folder and runs the HyperFrames CLI (Apache-2.0,
 * https://github.com/heygen-com/hyperframes) as a separate process to turn it
 * into an MP4, then mixes the soundtrack in with ffmpeg. Nothing is linked into
 * the backend: both tools are optional executables, found on PATH or via env.
 * HyperFrames telemetry is switched off (DO_NOT_TRACK=1) on every run.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { Composition, FONT_FILE } from './composer';

export const HYPERFRAMES_PINNED_VERSION = '0.10.62';

export interface MotionConfig {
  enabled: boolean;
  hyperframesBin: string;
  browserPath?: string;
  ffmpegBin: string;
  timeoutMs: number;
  quality: 'draft' | 'looks' | 'delivery';
  workers: number;
  storageDir: string;
  fontPath?: string;
}

const truthy = (value: unknown) => /^(1|true|yes|on)$/i.test(String(value ?? '').trim());

export function findMotionFont(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const candidates = [
    env.MOTION_FONT_PATH,
    env.ENGINE_RUNNER_DIR ? path.join(env.ENGINE_RUNNER_DIR, 'assets/fonts', FONT_FILE) : undefined,
    path.resolve(__dirname, '../../../tools/godot-engine-runner/assets/fonts', FONT_FILE),
    path.resolve(__dirname, '../../godot-engine-runner/assets/fonts', FONT_FILE),
    path.resolve(process.cwd(), 'godot-engine-runner/assets/fonts', FONT_FILE),
    path.resolve(process.cwd(), '../tools/godot-engine-runner/assets/fonts', FONT_FILE),
  ].filter((value): value is string => Boolean(value));
  return candidates.find((candidate) => fs.existsSync(candidate));
}

export function motionConfigFromEnv(env: NodeJS.ProcessEnv = process.env): MotionConfig {
  const quality = String(env.MOTION_RENDER_QUALITY || 'draft').toLowerCase();
  return {
    enabled: truthy(env.MOTION_GRAPHICS_ENABLED),
    hyperframesBin: String(env.HYPERFRAMES_BIN || 'hyperframes').trim(),
    browserPath: env.HYPERFRAMES_BROWSER_PATH?.trim() || undefined,
    ffmpegBin: String(env.FFMPEG_PATH || 'ffmpeg').trim(),
    timeoutMs: Math.min(900_000, Math.max(30_000, Number(env.MOTION_RENDER_TIMEOUT_MS) || 300_000)),
    quality: (['draft', 'looks', 'delivery'].includes(quality) ? quality : 'draft') as MotionConfig['quality'],
    workers: Math.min(4, Math.max(1, Number(env.MOTION_RENDER_WORKERS) || 1)),
    storageDir: path.resolve(env.MOTION_STORAGE_DIR || path.join(env.STORAGE_PATH || os.tmpdir(), 'motion')),
    fontPath: findMotionFont(env),
  };
}

/** Environment for the child processes: telemetry off, no skill installs, our browser. */
export function childEnv(cfg: MotionConfig, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return {
    ...base,
    DO_NOT_TRACK: '1',
    HYPERFRAMES_SKIP_SKILLS: '1',
    ...(cfg.browserPath ? { HYPERFRAMES_BROWSER_PATH: cfg.browserPath } : {}),
  };
}

export function buildRenderArgs(projectDir: string, outFile: string, cfg: Pick<MotionConfig, 'quality' | 'workers'>, fps: number): string[] {
  return ['render', projectDir, '-o', outFile, '-q', cfg.quality, '-f', String(fps), '-w', String(cfg.workers), '--format', 'mp4', '--quiet'];
}

/**
 * ffmpeg: loop the soundtrack under the video, soften it (low-pass + lower
 * level), fade in/out, AAC, and move the index to the front for streaming.
 */
export function buildMuxArgs(videoFile: string, audioFile: string, outFile: string, durationSec: number): string[] {
  const d = Math.max(1, Math.round(durationSec * 100) / 100);
  const fadeOut = Math.max(0, Math.round((d - 1.5) * 100) / 100);
  return [
    '-y', '-v', 'error',
    '-i', videoFile,
    '-stream_loop', '-1', '-i', audioFile,
    '-filter_complex', `[1:a]lowpass=f=3200,volume=0.55,afade=t=in:st=0:d=1,afade=t=out:st=${fadeOut}:d=1.5[a]`,
    '-map', '0:v:0', '-map', '[a]',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-t', String(d), '-movflags', '+faststart',
    outFile,
  ];
}

export function run(bin: string, args: string[], opts: { env?: NodeJS.ProcessEnv; timeoutMs: number; cwd?: string }): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { env: opts.env, timeout: opts.timeoutMs, cwd: opts.cwd, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
      if (error) {
        const tail = String(stderr || stdout || '').split('\n').filter((l) => l.trim() && !l.includes('@hf-progress')).slice(-6).join(' | ');
        const err = new Error(`${path.basename(bin)} failed: ${(error as any).killed ? 'timed out' : error.message.split('\n')[0]}${tail ? ` — ${tail.slice(0, 600)}` : ''}`);
        (err as any).code = (error as any).killed ? 'MOTION_RENDER_TIMEOUT' : 'MOTION_RENDER_FAILED';
        reject(err);
        return;
      }
      resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export interface ToolStatus { hyperframes: boolean; hyperframesVersion?: string; ffmpeg: boolean; font: boolean }

export async function checkMotionTools(cfg: MotionConfig = motionConfigFromEnv()): Promise<ToolStatus> {
  const env = childEnv(cfg);
  const probe = async (bin: string, args: string[]) => {
    try { return (await run(bin, args, { env, timeoutMs: 20_000 })).stdout.trim(); } catch { return null; }
  };
  const [hf, ff] = await Promise.all([probe(cfg.hyperframesBin, ['--version']), probe(cfg.ffmpegBin, ['-version'])]);
  return {
    hyperframes: hf !== null,
    ...(hf ? { hyperframesVersion: hf.split('\n').pop()?.trim().slice(0, 40) } : {}),
    ffmpeg: ff !== null,
    font: Boolean(cfg.fontPath),
  };
}

export interface RenderInput {
  composition: Composition;
  /** WAV/MP3 bytes for the soundtrack, or null for a silent video. */
  soundtrack: { data: Buffer; ext: 'wav' | 'mp3' } | null;
  /** Extra files copied next to index.html (e.g. a brand mark for internal promos). */
  extraFiles?: Array<{ name: string; data: Buffer }>;
  outFile: string;
  cfg?: MotionConfig;
  workDir?: string;
}

export interface RenderResult { file: string; size: number; renderMs: number; muxed: boolean }

const SAFE_NAME = /^[A-Za-z0-9._-]{1,80}$/;

export async function renderMotion(input: RenderInput): Promise<RenderResult> {
  const cfg = input.cfg || motionConfigFromEnv();
  const started = Date.now();
  const dir = input.workDir || fs.mkdtempSync(path.join(os.tmpdir(), 'sina-motion-'));
  const ownDir = !input.workDir;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), input.composition.html, 'utf8');
    if (cfg.fontPath) fs.copyFileSync(cfg.fontPath, path.join(dir, FONT_FILE));
    for (const file of input.extraFiles || []) {
      if (!SAFE_NAME.test(file.name) || file.name === 'index.html') throw new Error(`Unsafe extra file name: ${file.name}`);
      fs.writeFileSync(path.join(dir, file.name), file.data);
    }
    const silent = path.join(dir, 'video-silent.mp4');
    const env = childEnv(cfg);
    await run(cfg.hyperframesBin, buildRenderArgs(dir, silent, cfg, input.composition.fps), { env, timeoutMs: cfg.timeoutMs, cwd: dir });
    if (!fs.existsSync(silent) || fs.statSync(silent).size < 1000) throw Object.assign(new Error('HyperFrames produced no video'), { code: 'MOTION_RENDER_FAILED' });
    fs.mkdirSync(path.dirname(input.outFile), { recursive: true });
    let muxed = false;
    if (input.soundtrack) {
      const audio = path.join(dir, `music.${input.soundtrack.ext}`);
      fs.writeFileSync(audio, input.soundtrack.data);
      await run(cfg.ffmpegBin, buildMuxArgs(silent, audio, input.outFile, input.composition.durationSec), { env, timeoutMs: 120_000 });
      muxed = true;
    } else {
      fs.copyFileSync(silent, input.outFile);
    }
    return { file: input.outFile, size: fs.statSync(input.outFile).size, renderMs: Date.now() - started, muxed };
  } finally {
    if (ownDir) fs.rmSync(dir, { recursive: true, force: true });
  }
}
