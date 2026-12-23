import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { resolveInside, staticCheck, validateGeneratedPath } from './pathSafety';
import { SitePlan, SourceFiles } from './types';
import { copyFonts, fontsForPlan } from './fonts';

/** What the builder needs from a plan; theme/fontStyle enable self-hosted fonts. */
export type BuildPlan = Pick<SitePlan, 'siteName' | 'tagline' | 'language'> & Partial<Pick<SitePlan, 'fontStyle' | 'theme'>>;

/**
 * Isolated build of generated React + TypeScript source.
 *
 * - Every build gets a fresh mkdtemp directory; template-owned files are copied
 *   in and the template's preinstalled node_modules are symlinked (no npm
 *   install per build, no network).
 * - tsc (--noEmit) and esbuild run as child processes with argument arrays,
 *   never through a shell, with a scrubbed environment (no secrets), a wall
 *   clock timeout and capped output.
 * - Generated code is compiled, never executed on the server.
 */

export interface SandboxLimits {
  typecheckTimeoutMs: number;
  bundleTimeoutMs: number;
  maxBundleBytes: number;
  maxDistBytes: number;
  tscMaxOldSpaceMb: number;
  typecheck: boolean;
}

export interface BuildResult {
  ok: boolean;
  errors: string[];
  durationMs: number;
  stage?: 'static' | 'typecheck' | 'bundle' | 'output';
  /** Set on success: directory the static site was copied into. */
  distDir?: string;
  distBytes?: number;
}

const DEFAULT_LIMITS: SandboxLimits = {
  typecheckTimeoutMs: Number(process.env.WEBSITE_V2_TYPECHECK_TIMEOUT_MS || 90000),
  bundleTimeoutMs: Number(process.env.WEBSITE_V2_BUNDLE_TIMEOUT_MS || 60000),
  maxBundleBytes: 3 * 1024 * 1024,
  maxDistBytes: 6 * 1024 * 1024,
  tscMaxOldSpaceMb: Number(process.env.WEBSITE_V2_TSC_MAX_OLD_SPACE_MB || 256),
  typecheck: process.env.WEBSITE_V2_TYPECHECK !== 'false',
};

const MAX_ERROR_CHARS = 6000;

export function resolveTemplateDir(): string | null {
  const candidates = [
    process.env.WEBSITE_TEMPLATE_DIR,
    path.resolve(__dirname, '..', '..', '..', 'website-template'),
    path.resolve(process.cwd(), 'website-template'),
    path.resolve(process.cwd(), 'backend', 'website-template'),
  ].filter((dir): dir is string => Boolean(dir));
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'src', 'main.tsx'))) return dir;
  }
  return null;
}

export function isTemplateInstalled(templateDir = resolveTemplateDir()): boolean {
  if (!templateDir) return false;
  return fs.existsSync(path.join(templateDir, 'node_modules', 'typescript', 'bin', 'tsc'))
    && fs.existsSync(path.join(templateDir, 'node_modules', 'esbuild', 'bin', 'esbuild'))
    && fs.existsSync(path.join(templateDir, 'node_modules', 'react'));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] || character);
}

export function renderIndexHtml(plan: BuildPlan, hasCss: boolean, hasFonts = false): string {
  const dir = plan.language === 'fa' ? 'rtl' : 'ltr';
  return [
    '<!doctype html>',
    `<html lang="${plan.language}" dir="${dir}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="description" content="${escapeHtml(plan.tagline)}">`,
    '<meta name="generator" content="SINA AI STUDIO Website Builder v2">',
    `<title>${escapeHtml(plan.siteName)}</title>`,
    hasFonts ? '<link rel="stylesheet" href="./assets/fonts/fonts.css">' : '',
    hasCss ? '<link rel="stylesheet" href="./assets/app.css">' : '',
    '<script defer src="./assets/app.js"></script>',
    '</head>',
    '<body>',
    '<div id="root"></div>',
    '<noscript>This website needs JavaScript enabled.</noscript>',
    '</body>',
    '</html>',
    '',
  ].filter((line) => line !== '').join('\n');
}

interface ProcessResult { code: number | null; stdout: string; stderr: string; timedOut: boolean }

function runProcess(command: string, args: string[], cwd: string, timeoutMs: number): Promise<ProcessResult> {
  return new Promise((resolve) => {
    // No shell: arguments are passed verbatim. Environment is scrubbed so no
    // server secret is visible to the compiler processes.
    const child = spawn(command, args, {
      cwd,
      shell: false,
      env: { PATH: process.env.PATH || '/usr/bin:/bin', NODE_ENV: 'production', HOME: cwd, TMPDIR: os.tmpdir() },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const cap = 1024 * 1024;
    child.stdout.on('data', (chunk) => { if (stdout.length < cap) stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { if (stderr.length < cap) stderr += chunk.toString(); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + '\n' + error.message, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

function dirSize(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function truncate(text: string): string {
  return text.length > MAX_ERROR_CHARS ? text.slice(0, MAX_ERROR_CHARS) + '\n…(truncated)' : text;
}

let buildQueue: Promise<unknown> = Promise.resolve();

export class SandboxBuilder {
  private readonly limits: SandboxLimits;

  constructor(private readonly templateDir: string | null = resolveTemplateDir(), limits: Partial<SandboxLimits> = {}) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  isAvailable(): boolean {
    return isTemplateInstalled(this.templateDir);
  }

  /**
   * Build the site and copy dist into outDir on success. Builds are
   * serialised per process to keep peak memory low on small instances.
   */
  build(files: SourceFiles, plan: BuildPlan, outDir: string): Promise<BuildResult> {
    const run = buildQueue.then(() => this.buildNow(files, plan, outDir));
    buildQueue = run.catch(() => undefined);
    return run;
  }

  private async buildNow(files: SourceFiles, plan: BuildPlan, outDir: string): Promise<BuildResult> {
    const started = Date.now();
    const done = (result: Omit<BuildResult, 'durationMs'>): BuildResult => ({ ...result, durationMs: Date.now() - started });
    if (!this.templateDir || !this.isAvailable()) {
      return done({ ok: false, stage: 'output', errors: ['Website template is not installed (run npm ci in backend/website-template)'] });
    }

    const problems = staticCheck(files);
    if (!files['src/App.tsx']) problems.push('src/App.tsx is missing: it must default-export the App component');
    if (!files['src/styles.css']) problems.push('src/styles.css is missing');
    if (problems.length) return done({ ok: false, stage: 'static', errors: problems });

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-wb-'));
    try {
      fs.mkdirSync(path.join(root, 'src'), { recursive: true });
      fs.copyFileSync(path.join(this.templateDir, 'tsconfig.json'), path.join(root, 'tsconfig.json'));
      fs.copyFileSync(path.join(this.templateDir, 'src', 'main.tsx'), path.join(root, 'src', 'main.tsx'));
      fs.copyFileSync(path.join(this.templateDir, 'src', 'global.d.ts'), path.join(root, 'src', 'global.d.ts'));
      fs.symlinkSync(path.join(this.templateDir, 'node_modules'), path.join(root, 'node_modules'), 'dir');

      for (const [rawPath, content] of Object.entries(files)) {
        const safePath = validateGeneratedPath(rawPath);
        const target = resolveInside(root, safePath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, { encoding: 'utf8', flag: 'wx' });
      }

      const nodeModules = path.join(this.templateDir, 'node_modules');
      if (this.limits.typecheck) {
        const tsc = await runProcess(process.execPath, [
          `--max-old-space-size=${this.limits.tscMaxOldSpaceMb}`,
          path.join(nodeModules, 'typescript', 'bin', 'tsc'),
          '-p', 'tsconfig.json', '--noEmit', '--pretty', 'false',
        ], root, this.limits.typecheckTimeoutMs);
        if (tsc.timedOut) return done({ ok: false, stage: 'typecheck', errors: [`TypeScript check timed out after ${this.limits.typecheckTimeoutMs}ms`] });
        if (tsc.code !== 0) {
          const lines = (tsc.stdout + '\n' + tsc.stderr).split('\n').map((line) => line.trim()).filter(Boolean)
            .map((line) => line.replace(root + path.sep, ''));
          const errors = lines.filter((line) => /error TS\d+/.test(line));
          return done({ ok: false, stage: 'typecheck', errors: (errors.length ? errors : lines).slice(0, 40).map(truncate) });
        }
      }

      // esbuild's bin is either a Node shim (install scripts skipped, e.g. npm 11
      // without allowScripts) or the native binary (postinstall ran).
      const esbuildBin = path.join(nodeModules, 'esbuild', 'bin', 'esbuild');
      const isShim = fs.readFileSync(esbuildBin).subarray(0, 2).toString() === '#!';
      const bundle = await runProcess(isShim ? process.execPath : esbuildBin, [
        ...(isShim ? [esbuildBin] : []),
        'src/main.tsx',
        '--bundle',
        '--minify',
        '--format=iife',
        '--platform=browser',
        '--target=es2019',
        '--jsx=automatic',
        '--legal-comments=none',
        '--log-level=error',
        '--color=false',
        '--define:process.env.NODE_ENV="production"',
        '--outfile=dist/assets/app.js',
      ], root, this.limits.bundleTimeoutMs);
      if (bundle.timedOut) return done({ ok: false, stage: 'bundle', errors: [`esbuild timed out after ${this.limits.bundleTimeoutMs}ms`] });
      if (bundle.code !== 0) {
        const text = truncate((bundle.stderr || bundle.stdout).split(root + path.sep).join(''));
        return done({ ok: false, stage: 'bundle', errors: [text.trim() || 'esbuild failed without output'] });
      }

      const distDir = path.join(root, 'dist');
      const jsPath = path.join(distDir, 'assets', 'app.js');
      if (!fs.existsSync(jsPath) || fs.statSync(jsPath).size === 0) {
        return done({ ok: false, stage: 'output', errors: ['esbuild produced no JavaScript bundle'] });
      }
      if (fs.statSync(jsPath).size > this.limits.maxBundleBytes) {
        return done({ ok: false, stage: 'output', errors: [`JavaScript bundle exceeds ${this.limits.maxBundleBytes} bytes`] });
      }
      const hasCss = fs.existsSync(path.join(distDir, 'assets', 'app.css'));
      let hasFonts = false;
      if (plan.fontStyle) {
        const copied = copyFonts(this.templateDir, distDir, fontsForPlan({ language: plan.language, fontStyle: plan.fontStyle, theme: plan.theme }));
        hasFonts = copied.files.length > 0;
      }
      fs.writeFileSync(path.join(distDir, 'index.html'), renderIndexHtml(plan, hasCss, hasFonts), 'utf8');
      const distBytes = dirSize(distDir);
      if (distBytes > this.limits.maxDistBytes) {
        return done({ ok: false, stage: 'output', errors: [`Built site exceeds ${this.limits.maxDistBytes} bytes`] });
      }

      fs.rmSync(outDir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(outDir), { recursive: true });
      fs.cpSync(distDir, outDir, { recursive: true });
      return done({ ok: true, errors: [], distDir: outDir, distBytes });
    } catch (error) {
      return done({ ok: false, stage: 'output', errors: [(error as Error).message] });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
}
