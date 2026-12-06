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
