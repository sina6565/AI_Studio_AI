/**
 * Shared wire mapping for native function calling (tool use).
 *
 * Two dialects cover SINA's free text routes:
 *  - OpenAI-compatible `/chat/completions` `tools` + `tool_calls` (OpenRouter
 *    `:free` models, Groq, QwenCloud, Hugging Face router, Cerebras, Mistral);
 *  - Gemini `generateContent` `functionDeclarations` + `functionCall` parts.
 *
 * Nothing here spends money: providers keep their free-model allow-lists and
 * budgets; this module only shapes requests and parses replies.
 */
import { randomUUID } from 'crypto';
import { ToolCall, ToolChatMessage, ToolChatResult, ToolSpec } from './interfaces/IProvider';

export const TOOL_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/;

/** Error thrown when a route/model cannot do native tool calls (callers fall back to JSON actions). */
export function toolsUnsupported(provider: string, detail: string): Error {
  return Object.assign(new Error(`${provider} cannot use native tool calls: ${detail.slice(0, 200)}`), { code: 'TOOLS_UNSUPPORTED', statusCode: 400 });
}

/** True for upstream replies that mean "this model/endpoint does not support tools". */
export function isToolsUnsupportedReply(status: number, message: string): boolean {
  if (status !== 400 && status !== 404 && status !== 422) return false;
  return /tool|function[_ ]?call/i.test(message) && /support|not (?:available|enabled|allowed)|no endpoints|unsupported|invalid/i.test(message);
}

export function assertToolSpecs(tools: ToolSpec[]): void {
  if (!Array.isArray(tools) || !tools.length) throw Object.assign(new Error('At least one tool is required'), { statusCode: 400, code: 'INVALID_INPUT' });
  if (tools.length > 64) throw Object.assign(new Error('At most 64 tools are allowed'), { statusCode: 400, code: 'INVALID_INPUT' });
  for (const tool of tools) {
    if (!TOOL_NAME_PATTERN.test(tool.name)) throw Object.assign(new Error(`Invalid tool name: ${tool.name}`), { statusCode: 400, code: 'INVALID_INPUT' });
  }
}

function parseArgs(raw: unknown): { args: Record<string, unknown>; error?: string } {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return { args: raw as Record<string, unknown> };
  if (typeof raw !== 'string' || !raw.trim()) return { args: {} };
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) return { args: value };
    return { args: {}, error: 'arguments are not a JSON object' };
  } catch {
    return { args: {}, error: 'arguments are not valid JSON' };
  }
}

// ---------------------------------------------------------------- OpenAI dialect

export function openAiTools(tools: ToolSpec[]): unknown[] {
  return tools.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description.slice(0, 1000), parameters: tool.parameters } }));
}

export function openAiMessages(messages: ToolChatMessage[]): unknown[] {
  return messages.map((message) => {
    if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, name: message.name, content: message.content };
    if (message.role === 'assistant') {
      return {
        role: 'assistant',
        content: message.content || (message.toolCalls?.length ? null : ''),
        ...(message.toolCalls?.length ? {
          tool_calls: message.toolCalls.map((call) => ({ id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } })),
        } : {}),
      };
    }
    return { role: message.role, content: message.content };
  });
}

export function parseOpenAiToolReply(data: any, provider: string, model: string): ToolChatResult {
  const choice = data?.choices?.[0];
  const message = choice?.message || {};
  const content = message.content;
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((p: any) => p?.text || '').join('') : '';
  const toolCalls: ToolCall[] = (Array.isArray(message.tool_calls) ? message.tool_calls : [])
    .filter((call: any) => call?.function?.name)
    .map((call: any) => {
      const { args, error } = parseArgs(call.function.arguments);
      return { id: String(call.id || randomUUID()), name: String(call.function.name), arguments: args, ...(error ? { argumentsError: error } : {}) };
    });
  const usage = data?.usage;
  return {
    text: text.trim(),
    toolCalls,
    provider,
    model: String(data?.model || model),
    finishReason: choice?.finish_reason,
    ...(usage ? { usage: { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens, totalTokens: usage.total_tokens } } : {}),
  };
}

// ---------------------------------------------------------------- Gemini dialect

/** Gemini accepts a subset of JSON Schema (OpenAPI 3 style): drop keys it rejects. */
export function geminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(geminiSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (['additionalProperties', '$schema', 'default', 'examples', 'const'].includes(key)) continue;
    out[key] = geminiSchema(value);
  }
  return out;
}

export function geminiTools(tools: ToolSpec[]): unknown[] {
  return [{ functionDeclarations: tools.map((tool) => ({ name: tool.name, description: tool.description.slice(0, 1000), parameters: geminiSchema(tool.parameters) })) }];
}

export function geminiContents(messages: ToolChatMessage[]): { system?: string; contents: unknown[] } {
  const system = messages.filter((m) => m.role === 'system').map((m) => (m as { content: string }).content).join('\n\n');
  const contents: Array<{ role: string; parts: unknown[] }> = [];
  const push = (role: string, part: unknown): void => {
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(part);
    else contents.push({ role, parts: [part] });
  };
  for (const message of messages) {
    if (message.role === 'system') continue;
    if (message.role === 'user') push('user', { text: message.content });
    else if (message.role === 'assistant') {
      if (message.content) push('model', { text: message.content });
      for (const call of message.toolCalls || []) push('model', { functionCall: { name: call.name, args: call.arguments } });
    } else if (message.role === 'tool') {
      let response: unknown;
      try { response = JSON.parse(message.content); } catch { response = { result: message.content }; }
      if (!response || typeof response !== 'object' || Array.isArray(response)) response = { result: response };
      push('user', { functionResponse: { name: message.name, response } });
    }
  }
  return { ...(system ? { system } : {}), contents };
}

export function parseGeminiToolReply(data: any, provider: string, model: string): ToolChatResult {
  const candidate = data?.candidates?.[0];
  const parts: any[] = candidate?.content?.parts || [];
  const text = parts.map((p) => (typeof p?.text === 'string' && !p.thought ? p.text : '')).join('').trim();
  const toolCalls: ToolCall[] = parts
    .filter((p) => p?.functionCall?.name)
    .map((p) => {
      const { args, error } = parseArgs(p.functionCall.args);
      return { id: String(p.functionCall.id || randomUUID()), name: String(p.functionCall.name), arguments: args, ...(error ? { argumentsError: error } : {}) };
    });
  const usage = data?.usageMetadata;
  return {
    text,
    toolCalls,
    provider,
    model,
    finishReason: candidate?.finishReason,
    ...(usage ? { usage: { inputTokens: usage.promptTokenCount, outputTokens: usage.candidatesTokenCount, totalTokens: usage.totalTokenCount } } : {}),
  };
}
