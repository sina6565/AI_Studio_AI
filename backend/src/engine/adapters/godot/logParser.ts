/**
 * Turns Godot 4 headless output into structured diagnostics.
 *
 * Rules (docs/GAME_ENGINE_MCP_DESIGN.md §5.2, facts G5–G7):
 * - "SCRIPT ERROR: …" + the following "at: … (res://file:line)" → error with file/line
 * - "ERROR: …" → error, unless it is known shutdown noise (leaks at exit) → info
 * - "WARNING: …" → warning
 * - A run with any error diagnostic is a failed run even when the exit code is 0.
 */
import { Diagnostic } from '../../types';

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const AT_LINE = /^\s*at:\s*(.*?)\s*\((res:\/\/[^:()]+):(\d+)\)\s*$/;
const AT_LINE_LOOSE = /^\s*at:\s*/;

/** Lines Godot prints at exit that are not errors in the user's game. */
export const SHUTDOWN_NOISE: RegExp[] = [
  /RID allocations? of type .* (were|was) leaked at exit/i,
  /\d+ RID allocations? .*leaked at exit/i,
  /resources? still in use at exit/i,
  /ObjectDB instances leaked at exit/i,
  /Pages in use exist at exit/i,
  /BUG: Unreferenced static string to 0/i,
  /There are still \d+ RIDs? /i,
  /Leaked instance/i,
];

export const LOG_EXCERPT_LIMIT = { head: 4 * 1024, tail: 12 * 1024 };

export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

export function parseGodotLog(raw: string): Diagnostic[] {
  const lines = stripAnsi(raw).split(/\r?\n/);
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  const push = (diagnostic: Diagnostic): void => {
    const key = `${diagnostic.severity}|${diagnostic.message}|${diagnostic.file || ''}|${diagnostic.line || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    diagnostics.push(diagnostic);
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    let severity: Diagnostic['severity'] | null = null;
    let message = '';
    if (line.startsWith('SCRIPT ERROR:')) {
      severity = 'error';
      message = line.slice('SCRIPT ERROR:'.length).trim();
    } else if (line.startsWith('USER SCRIPT ERROR:')) {
      severity = 'error';
      message = line.slice('USER SCRIPT ERROR:'.length).trim();
    } else if (line.startsWith('USER ERROR:') || line.startsWith('ERROR:')) {
      severity = 'error';
      message = line.slice(line.indexOf(':') + 1).trim();
    } else if (line.startsWith('SCRIPT WARNING:') || line.startsWith('USER WARNING:') || line.startsWith('WARNING:')) {
      severity = 'warning';
      message = line.slice(line.indexOf(':') + 1).trim();
    }
    if (!severity) continue;

    let file: string | undefined;
    let lineNo: number | undefined;
    const next = lines[i + 1] !== undefined ? lines[i + 1] : '';
    const at = next.match(AT_LINE);
    if (at) {
      file = at[2];
      lineNo = Number(at[3]);
      i += 1;
    } else if (AT_LINE_LOOSE.test(next)) {
      i += 1;
    }
    if (!file) {
      const inline = message.match(/\((res:\/\/[^:()]+):(\d+)\)/) || message.match(/(res:\/\/[^\s:()"']+\.gd):(\d+)/);
      if (inline) {
        file = inline[1];
        lineNo = Number(inline[2]);
      }
    }
    if (severity === 'error' && SHUTDOWN_NOISE.some((pattern) => pattern.test(message))) severity = 'info';
    push({ severity, message: message.slice(0, 500), file, line: lineNo, source: 'engine' });
    if (diagnostics.length >= 200) break;
  }
  return diagnostics;
}

export function hasErrors(diagnostics: Diagnostic[]): boolean {
  return diagnostics.some((diagnostic) => diagnostic.severity === 'error');
}

/** Head + tail excerpt so tool output stays small (full log goes to an artifact). */
export function excerpt(text: string, limit = LOG_EXCERPT_LIMIT): string {
  const clean = stripAnsi(text);
  if (clean.length <= limit.head + limit.tail) return clean;
  return `${clean.slice(0, limit.head)}\n… [${clean.length - limit.head - limit.tail} chars truncated] …\n${clean.slice(-limit.tail)}`;
}
