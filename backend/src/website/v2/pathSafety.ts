import path from 'path';
import { SourceFiles } from './types';

/**
 * Path and content guards for LLM-generated website source.
 *
 * Generated files are untrusted. They are only ever written below a fresh
 * sandbox directory, never executed on the server, and only compiled by
 * tsc/esbuild with argument arrays (no shell). These guards keep them inside
 * an allow-listed set of paths and imports.
 */

export const LIMITS = {
  maxFiles: 40,
  maxFileBytes: 80 * 1024,
  maxTotalBytes: 600 * 1024,
} as const;

const ALLOWED_PATH = /^(?:src\/(?:[A-Za-z0-9_-]+\/){0,3}[A-Za-z0-9_-]+\.(?:tsx|ts|css)|styles\/(?:[A-Za-z0-9_-]+\/){0,2}[A-Za-z0-9_-]+\.css)$/;

/** Files owned by the template; the generator may not create or replace them. */
export const PROTECTED_PATHS = new Set(['src/main.tsx', 'src/global.d.ts']);

/** Bare module specifiers generated code may import. Everything else must be relative. */
export const ALLOWED_MODULES = new Set([
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  'react-router-dom',
]);

export class UnsafePathError extends Error {
  constructor(public readonly filePath: string, reason: string) {
    super(`Rejected file path "${String(filePath).slice(0, 120)}": ${reason}`);
    this.name = 'UnsafePathError';
  }
}

/** Normalise and validate one generated path. Throws UnsafePathError. */
export function validateGeneratedPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) throw new UnsafePathError(String(raw), 'empty path');
  let value = raw.trim();
  if (value.includes('\0')) throw new UnsafePathError(value, 'null byte');
  if (value.includes('\\')) throw new UnsafePathError(value, 'backslashes are not allowed');
  if (value.startsWith('./')) value = value.slice(2);
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) throw new UnsafePathError(value, 'absolute paths are not allowed');
  const segments = value.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.' || segment === '')) {
    throw new UnsafePathError(value, 'path traversal or empty segments are not allowed');
  }
  if (path.posix.normalize(value) !== value) throw new UnsafePathError(value, 'path is not normalised');
  if (!ALLOWED_PATH.test(value)) {
    throw new UnsafePathError(value, 'only src/**/*.{ts,tsx,css} and styles/**/*.css are allowed');
  }
  if (PROTECTED_PATHS.has(value)) throw new UnsafePathError(value, 'this file is owned by the template');
  return value;
}

/** Resolve a validated relative path under root, re-checking containment. */
export function resolveInside(root: string, relativePath: string): string {
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, relativePath);
  if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
    throw new UnsafePathError(relativePath, 'resolves outside the sandbox');
  }
  return target;
}

export interface SanitizeResult {
  files: SourceFiles;
  rejected: string[];
}

/**
 * Validate a list of {path, content} entries from the LLM. Unsafe entries are
 * rejected (reported, not written); size limits are enforced on the result.
 */
export function sanitizeGeneratedFiles(entries: unknown, base: SourceFiles = {}): SanitizeResult {
  const files: SourceFiles = { ...base };
  const rejected: string[] = [];
  const list = Array.isArray(entries) ? entries : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') { rejected.push('Rejected a non-object file entry'); continue; }
    const { path: rawPath, content } = entry as { path?: unknown; content?: unknown };
    let safePath: string;
    try {
      safePath = validateGeneratedPath(rawPath);
    } catch (error) {
      rejected.push((error as Error).message);
      continue;
    }
    if (typeof content !== 'string') { rejected.push(`Rejected "${safePath}": content must be a string`); continue; }
    if (Buffer.byteLength(content, 'utf8') > LIMITS.maxFileBytes) {
      rejected.push(`Rejected "${safePath}": larger than ${LIMITS.maxFileBytes} bytes`);
      continue;
    }
    const lower = safePath.toLowerCase();
    const collision = Object.keys(files).find((existing) => existing.toLowerCase() === lower && existing !== safePath);
    if (collision) { rejected.push(`Rejected "${safePath}": collides with "${collision}"`); continue; }
    files[safePath] = content;
  }
  const paths = Object.keys(files);
  if (paths.length > LIMITS.maxFiles) {
    throw new UnsafePathError(String(paths.length), `too many files (max ${LIMITS.maxFiles})`);
  }
  const total = paths.reduce((sum, key) => sum + Buffer.byteLength(files[key], 'utf8'), 0);
  if (total > LIMITS.maxTotalBytes) {
    throw new UnsafePathError(String(total), `source is larger than ${LIMITS.maxTotalBytes} bytes`);
  }
  return { files, rejected };
}

const IMPORT_PATTERNS = [
  /\b(?:import|export)\s+(?:type\s+)?[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
  /\brequire\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
];

const FORBIDDEN_CODE: Array<[RegExp, string]> = [
  [/\bfetch\s*\(/, 'network access (fetch) is not allowed'],
  [/\bXMLHttpRequest\b/, 'network access (XMLHttpRequest) is not allowed'],
  [/\bWebSocket\b/, 'network access (WebSocket) is not allowed'],
  [/\bEventSource\b/, 'network access (EventSource) is not allowed'],
  [/\bsendBeacon\b/, 'network access (sendBeacon) is not allowed'],
  [/\bimportScripts\b/, 'importScripts is not allowed'],
  [/\bserviceWorker\b/, 'service workers are not allowed'],
  [/\beval\s*\(/, 'eval is not allowed'],
  [/\bnew\s+Function\s*\(/, 'new Function is not allowed'],
  [/\bimport\s*\(/, 'dynamic import() is not allowed'],
  [/\brequire\s*\(/, 'require() is not allowed; use ES imports'],
  [/document\.cookie/, 'cookies are not available in the preview sandbox'],
  [/\b(?:localStorage|sessionStorage|indexedDB)\b/, 'browser storage is not available in the preview sandbox; keep state in React'],
  [/\bwindow\.(?:top|parent|opener)\b/, 'accessing other windows is not allowed'],
  [/<script\b/i, 'script tags are not allowed'],
  [/\bsrc\s*=\s*\{?\s*['"`](?:https?:)?\/\//i, 'remote src URLs are not allowed; use inline SVG, emoji, gradients or data: URIs'],
];

/**
 * Static verification of generated source. Returns human-readable problems
 * that are fed back to the LLM repair step; an empty list means clean.
 */
export function staticCheck(files: SourceFiles): string[] {
  const problems: string[] = [];
  for (const [filePath, content] of Object.entries(files)) {
    if (filePath.endsWith('.css')) {
      for (const match of content.matchAll(/@import\s+(?:url\()?\s*['"]?([^'")\s;]+)/g)) {
        const target = match[1];
        if (!target.startsWith('./') && !target.startsWith('../')) {
          problems.push(`${filePath}: CSS @import "${target}" must be a relative file`);
        } else if (!isInsideSrcOrStyles(filePath, target)) {
          problems.push(`${filePath}: CSS @import "${target}" leaves the project`);
        }
      }
      for (const match of content.matchAll(/url\(\s*['"]?([^'")]*)/g)) {
        const target = match[1].trim();
        if (target && !target.startsWith('data:') && !target.startsWith('#')) {
          problems.push(`${filePath}: CSS url(${target.slice(0, 60)}) is not allowed; only data: URIs`);
        }
      }
      continue;
    }
    for (const pattern of IMPORT_PATTERNS) {
      for (const match of content.matchAll(pattern)) {
        const specifier = match[1];
        if (specifier.startsWith('./') || specifier.startsWith('../')) {
          if (!isInsideSrcOrStyles(filePath, specifier)) {
            problems.push(`${filePath}: import "${specifier}" leaves the project source`);
          }
        } else if (!ALLOWED_MODULES.has(specifier)) {
          problems.push(`${filePath}: import "${specifier}" is not allowed; only ${Array.from(ALLOWED_MODULES).join(', ')} and relative files`);
        }
      }
    }
    for (const [pattern, message] of FORBIDDEN_CODE) {
      if (pattern.test(content)) problems.push(`${filePath}: ${message}`);
    }
  }
  return Array.from(new Set(problems));
}

function isInsideSrcOrStyles(fromFile: string, specifier: string): boolean {
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
  return (resolved.startsWith('src/') || resolved.startsWith('styles/')) && !resolved.split('/').includes('..');
}
