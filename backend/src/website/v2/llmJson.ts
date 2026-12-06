/**
 * Tolerant extraction of the JSON object an LLM was asked to return.
 * Handles ```json fences, <think> blocks and leading/trailing prose.
 */
export function extractJson(text: string): unknown {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Empty model response');
  let body = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = body.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n?```/);
  if (fence && fence[1].trim().startsWith('{')) body = fence[1].trim();
  try {
    return JSON.parse(body);
  } catch {
    // fall through to brace scanning
  }
  const start = body.indexOf('{');
  if (start < 0) throw new Error('Model response contains no JSON object');
  const end = findMatchingBrace(body, start);
  const candidates = [end > start ? body.slice(start, end + 1) : '', body.slice(start, body.lastIndexOf('}') + 1)]
    .filter(Boolean);
  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error('Model response is not valid JSON: ' + ((lastError as Error)?.message || 'parse error'));
}

function findMatchingBrace(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export interface PartialFiles {
  complete: Array<{ path: string; content: string }>;
  /** The last file, cut off before its content string closed. */
  partial?: { path: string; content: string };
}

function decodeJsonString(raw: string): string {
  // Drop a dangling escape at the cut-off point before decoding.
  const trimmed = raw.replace(/\\u[0-9a-fA-F]{0,3}$/, '').replace(/(^|[^\\])(\\\\)*\\$/, (match) => match.slice(0, -1));
  try {
    return JSON.parse('"' + trimmed + '"');
  } catch {
    return trimmed.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
}

/**
 * Recover {path, content} entries from a files reply that was cut off by a
 * provider length limit. Complete entries are decoded normally; the last,
 * unterminated content string is returned as `partial`.
 */
export function parsePartialFiles(text: string): PartialFiles {
  const body = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
  const result: PartialFiles = { complete: [] };
  const entry = /\{\s*"path"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"content"\s*:\s*"/g;
  let match: RegExpExecArray | null;
  while ((match = entry.exec(body)) !== null) {
    const filePath = decodeJsonString(match[1]);
    const start = entry.lastIndex;
    let i = start;
    let escaped = false;
    for (; i < body.length; i += 1) {
      const char = body[i];
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (char === '"') break;
    }
    if (i >= body.length) {
      result.partial = { path: filePath, content: decodeJsonString(body.slice(start)) };
      break;
    }
    result.complete.push({ path: filePath, content: decodeJsonString(body.slice(start, i)) });
    entry.lastIndex = i + 1;
  }
  return result;
}

/**
 * Clean a raw-code continuation of a cut-off file: strip fences, a trailing
 * JSON closer the model may add, and decode it if the model kept JSON escaping.
 */
export function cleanFileContinuation(more: string): string {
  let next = String(more || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
  next = next.replace(/^\s*```[a-zA-Z]*\s*\n/, '').replace(/\n?```\s*$/, '');
  const closer = /"\s*\}\s*\]\s*(?:,\s*"deleted"\s*:\s*\[[^\]]*\]\s*)?\}\s*$/;
  const hadCloser = closer.test(next);
  if (hadCloser) next = next.replace(closer, '');
  const looksEscaped = !next.includes('\n') && /\\n/.test(next);
  if (looksEscaped) next = decodeJsonString(next);
  return next;
}
