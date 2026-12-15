/**
 * The model side of the game builder agent loop.
 *
 * native: the provider's own function calling (IProvider.chatWithTools —
 *         ProviderPool walks SINA's free tool-capable routes).
 * json:   a JSON-action protocol over plain generateText for routes without
 *         tool support: the model answers {"calls":[{"tool":..,"args":{..}}]}
 *         or {"done":true}. A native model that hears TOOLS_UNSUPPORTED (or
 *         that no route has tools) switches itself to json for the rest of
 *         the job when the provider can generate text.
 */
import { randomUUID } from 'crypto';
import type { IProvider, ToolCall, ToolChatMessage, ToolSpec } from '../../../providers/interfaces/IProvider';
import { extractJson } from '../../../website/v2/llmJson';

export interface AgentTurn {
  text: string;
  calls: ToolCall[];
  /** Tokens used by this turn (provider usage, else a chars/4 estimate). */
  tokens: number;
  provider: string;
  mode: 'native' | 'json';
  /** JSON mode: the reply had no parsable action. */
  unparsable?: boolean;
}

export interface AgentModel {
  readonly name: string;
  mode: 'native' | 'json';
  turn(messages: ToolChatMessage[], tools: ToolSpec[], maxOutputTokens: number): Promise<AgentTurn>;
}

const estimate = (chars: number): number => Math.ceil(chars / 4);

/** Tool menu + protocol for the JSON-action fallback. */
export function jsonProtocol(tools: ToolSpec[]): string {
  const menu = tools.map((t) => `- ${t.name}: ${t.description}\n  args: ${JSON.stringify((t.parameters as any).properties || {})}`).join('\n');
  return `You can call these tools:\n${menu}\n\nReply with ONLY one JSON object and nothing else:\n` +
    '{"calls":[{"tool":"<tool name>","args":{...}}]}   (1 to 4 calls, run in order)\n' +
    'or {"done":true,"summary":"..."} when you are finished. No prose, no code fences.';
}

export function renderTranscript(messages: ToolChatMessage[]): { system: string; prompt: string } {
  const system = messages.filter((m) => m.role === 'system').map((m) => (m as { content: string }).content).join('\n\n');
  const lines: string[] = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'user') lines.push(`USER:\n${m.content}`);
    else if (m.role === 'assistant') lines.push(`YOU:\n${JSON.stringify({ calls: (m.toolCalls || []).map((c) => ({ tool: c.name, args: c.arguments })) })}`);
    else if (m.role === 'tool') lines.push(`TOOL RESULT (${m.name}):\n${m.content}`);
  }
  lines.push('YOU (one JSON object):');
  return { system, prompt: lines.join('\n\n') };
}

export function parseJsonActions(text: string): { calls: ToolCall[]; done: boolean; summary?: string } | null {
  let value: any;
  try { value = extractJson(text); } catch { return null; }
  if (!value || typeof value !== 'object') return null;
  if (value.done === true) return { calls: [], done: true, summary: typeof value.summary === 'string' ? value.summary : undefined };
  const raw = Array.isArray(value.calls) ? value.calls : typeof value.tool === 'string' ? [value] : null;
  if (!raw) return null;
  const calls: ToolCall[] = raw.slice(0, 4)
    .filter((c: any) => c && typeof c.tool === 'string')
    .map((c: any) => ({ id: randomUUID(), name: c.tool, arguments: c.args && typeof c.args === 'object' && !Array.isArray(c.args) ? c.args : {} }));
  return calls.length ? { calls, done: false } : null;
}

export function createAgentModel(provider: IProvider, options: { taskType?: string; temperature?: number; forceJson?: boolean } = {}): AgentModel | null {
  const canTools = typeof provider.chatWithTools === 'function' && !options.forceJson;
  const canText = typeof provider.generateText === 'function';
  if (!canTools && !canText) return null;
  const taskType = options.taskType ?? 'game_build';
  const temperature = options.temperature ?? 0.3;

  const jsonTurn = async (messages: ToolChatMessage[], tools: ToolSpec[], maxOutputTokens: number): Promise<AgentTurn> => {
    const { system, prompt } = renderTranscript(messages);
    const systemInstruction = `${system}\n\n${jsonProtocol(tools)}`;
    const out = await provider.generateText!({ prompt, systemInstruction, temperature, maxOutputTokens, taskType });
    const text = String(out.text ?? '');
    const usage = out.metadata?.usage as any;
    const used = Number(usage?.total_tokens ?? usage?.totalTokenCount ?? usage?.totalTokens);
    const tokens = Number.isFinite(used) && used > 0 ? used : estimate(systemInstruction.length + prompt.length + text.length);
    const name = String(out.metadata?.providerPool?.selectedProvider || out.metadata?.provider || provider.name);
    const parsed = parseJsonActions(text);
    if (!parsed) return { text, calls: [], tokens, provider: name, mode: 'json', unparsable: true };
    if (parsed.done) return { text: parsed.summary || 'done', calls: [{ id: randomUUID(), name: 'engine_finish', arguments: { summary: parsed.summary || '' } }], tokens, provider: name, mode: 'json' };
    return { text: '', calls: parsed.calls, tokens, provider: name, mode: 'json' };
  };

  const model: AgentModel = {
    name: provider.name,
    mode: canTools ? 'native' : 'json',
    async turn(messages, tools, maxOutputTokens) {
      if (model.mode === 'native') {
        try {
          const out = await provider.chatWithTools!({ messages, tools, temperature, maxOutputTokens, taskType });
          const reported = out.usage?.totalTokens ?? ((out.usage?.inputTokens || 0) + (out.usage?.outputTokens || 0));
          const chars = JSON.stringify(messages).length + JSON.stringify(tools).length + out.text.length + JSON.stringify(out.toolCalls).length;
          return { text: out.text, calls: out.toolCalls, tokens: reported > 0 ? reported : estimate(chars), provider: out.provider || provider.name, mode: 'native' };
        } catch (error) {
          const code = String((error as any)?.code || '');
          if ((code === 'TOOLS_UNSUPPORTED' || code === 'NO_TOOL_PROVIDERS') && canText) {
            model.mode = 'json';
            return jsonTurn(messages, tools, maxOutputTokens);
          }
          throw error;
        }
      }
      return jsonTurn(messages, tools, maxOutputTokens);
    },
  };
  return model;
}
