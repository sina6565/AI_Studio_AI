import { OpenRouterProvider } from './openrouter/OpenRouterProvider';
import { GeminiProvider } from './gemini/GeminiProvider';
import { GroqProvider } from './groq/GroqProvider';
import { ProviderPool } from './ProviderPool';
import { IProvider, ToolChatMessage, ToolChatParams, ToolSpec } from './interfaces/IProvider';
import { geminiContents, geminiSchema, isToolsUnsupportedReply, openAiMessages, parseGeminiToolReply, parseOpenAiToolReply } from './toolCalling';

const FAKE_KEY = 'sk-test-not-a-real-key-1234567890';
const TOOLS: ToolSpec[] = [{
  name: 'engine_plan_set',
  description: 'Set plan fields',
  parameters: { type: 'object', additionalProperties: false, properties: { levelLength: { type: 'integer', minimum: 6, maximum: 30, default: 12 } } },
}];
const MESSAGES: ToolChatMessage[] = [
  { role: 'system', content: 'You build games.' },
  { role: 'user', content: 'a platformer' },
  { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'engine_plan_set', arguments: { levelLength: 9 } }] },
  { role: 'tool', toolCallId: 'c1', name: 'engine_plan_set', content: '{"ok":true}' },
];
const httpError = (status: number, message: string) => ({ response: { status, headers: {}, data: { error: { message } } } });

describe('tool-calling wire mapping', () => {
  it('maps the conversation to OpenAI messages with tool_calls and tool results', () => {
    const wire = openAiMessages(MESSAGES) as any[];
    expect(wire[2]).toEqual({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'engine_plan_set', arguments: '{"levelLength":9}' } }] });
    expect(wire[3]).toEqual({ role: 'tool', tool_call_id: 'c1', name: 'engine_plan_set', content: '{"ok":true}' });
  });

  it('parses OpenAI tool calls, flags bad argument JSON instead of throwing', () => {
    const result = parseOpenAiToolReply({
      model: 'm', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [
        { id: 'a', function: { name: 'engine_plan_set', arguments: '{"levelLength":8}' } },
        { id: 'b', function: { name: 'engine_plan_set', arguments: '{not json' } },
      ] } }],
    }, 'openrouter', 'm');
    expect(result.toolCalls[0]).toEqual({ id: 'a', name: 'engine_plan_set', arguments: { levelLength: 8 } });
    expect(result.toolCalls[1]).toMatchObject({ id: 'b', arguments: {}, argumentsError: 'arguments are not valid JSON' });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
  });

  it('maps the conversation to Gemini contents and strips schema keys Gemini rejects', () => {
    const { system, contents } = geminiContents(MESSAGES);
    expect(system).toBe('You build games.');
    expect(contents).toEqual([
      { role: 'user', parts: [{ text: 'a platformer' }] },
      { role: 'model', parts: [{ functionCall: { name: 'engine_plan_set', args: { levelLength: 9 } } }] },
      { role: 'user', parts: [{ functionResponse: { name: 'engine_plan_set', response: { ok: true } } }] },
    ]);
    expect(geminiSchema(TOOLS[0].parameters)).toEqual({ type: 'object', properties: { levelLength: { type: 'integer', minimum: 6, maximum: 30 } } });
  });

  it('parses Gemini functionCall parts', () => {
    const result = parseGeminiToolReply({ candidates: [{ finishReason: 'STOP', content: { parts: [{ functionCall: { name: 'engine_plan_set', args: { levelLength: 7 } } }] } }] }, 'gemini', 'g');
    expect(result.toolCalls).toEqual([expect.objectContaining({ name: 'engine_plan_set', arguments: { levelLength: 7 } })]);
  });

  it('recognises "no tool support" replies only on client errors that talk about tools', () => {
    expect(isToolsUnsupportedReply(404, 'No endpoints found that support tool use')).toBe(true);
    expect(isToolsUnsupportedReply(400, 'This model does not support function calling')).toBe(true);
    expect(isToolsUnsupportedReply(429, 'tool use rate limit')).toBe(false);
    expect(isToolsUnsupportedReply(400, 'prompt too long')).toBe(false);
  });
});

describe('provider chatWithTools', () => {
  it('OpenRouter sends tools with a free model and maps "no tool endpoints" to TOOLS_UNSUPPORTED', async () => {
    const provider = new OpenRouterProvider();
    await provider.initialize({ name: 'openrouter', apiKey: FAKE_KEY, timeout: 1000 });
    const post = jest.fn()
      .mockResolvedValueOnce({ data: { choices: [{ message: { content: '', tool_calls: [{ id: 'x', function: { name: 'engine_plan_set', arguments: '{}' } }] } }] } })
      .mockRejectedValueOnce(httpError(404, 'No endpoints found that support tool use'));
    Object.assign((provider as any).client, { post });
    const ok = await provider.chatWithTools({ messages: MESSAGES, tools: TOOLS, model: 'openai/gpt-4o' });
    expect(ok.toolCalls).toHaveLength(1);
    const body = post.mock.calls[0][1];
    expect(body.model).toMatch(/:free$/);
    expect(body.tools[0]).toMatchObject({ type: 'function', function: { name: 'engine_plan_set' } });
    const error: any = await provider.chatWithTools({ messages: MESSAGES, tools: TOOLS }).catch((e) => e);
    expect(error.code).toBe('TOOLS_UNSUPPORTED');
    expect(JSON.stringify(error)).not.toContain(FAKE_KEY);
  });

  it('refuses tool names the wire cannot carry', async () => {
    const provider = new OpenRouterProvider();
    await provider.initialize({ name: 'openrouter', apiKey: FAKE_KEY, timeout: 1000 });
    await expect(provider.chatWithTools({ messages: MESSAGES, tools: [{ ...TOOLS[0], name: 'engine.plan_set' }] })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('Gemini posts functionDeclarations; Gemma models are TOOLS_UNSUPPORTED without a request', async () => {
    const provider = new GeminiProvider();
    await provider.initialize({ name: 'gemini', apiKey: 'AIza-not-real', timeout: 1000 });
    const post = jest.fn().mockResolvedValue({ data: { candidates: [{ content: { parts: [{ text: 'done' }] } }] } });
    Object.assign((provider as any).client, { post });
    const result = await provider.chatWithTools({ messages: MESSAGES, tools: TOOLS });
    expect(result.text).toBe('done');
    expect(post.mock.calls[0][1].tools[0].functionDeclarations[0].name).toBe('engine_plan_set');
    expect(post.mock.calls[0][1].systemInstruction).toEqual({ parts: [{ text: 'You build games.' }] });
    await expect(provider.chatWithTools({ messages: MESSAGES, tools: TOOLS, model: 'gemma-4-31b-it' })).rejects.toMatchObject({ code: 'TOOLS_UNSUPPORTED' });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('Groq maps 429 to a quota error the pool advances on', async () => {
    const provider = new GroqProvider();
    await provider.initialize({ name: 'groq', apiKey: FAKE_KEY, timeout: 1000 });
    Object.assign((provider as any).client, { post: jest.fn().mockRejectedValue(httpError(429, 'rate limit')) });
    await expect(provider.chatWithTools({ messages: MESSAGES, tools: TOOLS })).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
  });
});

function fakeTool(name: string, impl: (p: ToolChatParams) => Promise<any>): IProvider {
  return { name, capabilities: ['text_generation'], generateText: jest.fn(), chatWithTools: jest.fn(impl) } as unknown as IProvider;
}

describe('ProviderPool.chatWithTools', () => {
  const env = process.env.AGENT_TOOL_PROVIDER_ORDER;
  afterEach(() => { if (env === undefined) delete process.env.AGENT_TOOL_PROVIDER_ORDER; else process.env.AGENT_TOOL_PROVIDER_ORDER = env; });

  it('follows the agent order, skips quota and no-tools routes, uses agent-only providers, never MiniMax', async () => {
    const minimax = fakeTool('minimax', async () => ({ text: 'paid', toolCalls: [] }));
    const gemini = fakeTool('gemini', async () => { throw Object.assign(new Error('quota'), { statusCode: 429, code: 'RESOURCE_EXHAUSTED' }); });
    const openrouter = fakeTool('openrouter', async () => { throw Object.assign(new Error('no tools'), { code: 'TOOLS_UNSUPPORTED', statusCode: 400 }); });
    const groq = fakeTool('groq', async () => ({ text: '', toolCalls: [{ id: '1', name: 'engine_plan_set', arguments: {} }], provider: 'groq', model: 'llama' }));
    process.env.AGENT_TOOL_PROVIDER_ORDER = 'minimax,gemini,openrouter,groq';
    const pool = new ProviderPool([minimax, gemini, openrouter], [groq]);
    expect(pool.toolProviders().map((p) => p.name)).toEqual(['gemini', 'openrouter', 'groq']);
    const result = await pool.chatWithTools({ messages: MESSAGES, tools: TOOLS });
    expect(result.provider).toBe('groq');
    expect(minimax.chatWithTools).not.toHaveBeenCalled();
  });

  it('reports TOOLS_UNSUPPORTED when every route lacks tools and NO_TOOL_PROVIDERS when none implements them', async () => {
    const a = fakeTool('gemini', async () => { throw Object.assign(new Error('x'), { code: 'TOOLS_UNSUPPORTED' }); });
    await expect(new ProviderPool([a]).chatWithTools({ messages: MESSAGES, tools: TOOLS })).rejects.toMatchObject({ code: 'TOOLS_UNSUPPORTED' });
    const plain = { name: 'pollinations', capabilities: ['text_generation'], generateText: jest.fn() } as unknown as IProvider;
    await expect(new ProviderPool([plain]).chatWithTools({ messages: MESSAGES, tools: TOOLS })).rejects.toMatchObject({ code: 'NO_TOOL_PROVIDERS' });
  });

  it('stops on a non-retryable error (bad request) instead of trying more routes', async () => {
    const a = fakeTool('gemini', async () => { throw Object.assign(new Error('bad'), { statusCode: 400, code: 'INVALID_ARGUMENT' }); });
    const b = fakeTool('groq', async () => ({ text: 'x', toolCalls: [] }));
    await expect(new ProviderPool([a, b]).chatWithTools({ messages: MESSAGES, tools: TOOLS })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(b.chatWithTools).not.toHaveBeenCalled();
  });
});
