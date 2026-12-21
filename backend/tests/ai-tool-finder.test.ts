import { TaaftClient, FinderError, finderSettingsFromEnv, parseRpcBody, normalizeItems, FetchLike } from '../src/aiTools/TaaftClient';
import { presetServers, MCP_PRESETS } from '../src/mcp/client/presets';
import { readMcpSettings } from '../src/mcp/client/config';

const toolsPayload = {
  tools: [
    { name: 'Suno', slug: 'suno', task: 'Music', tagline: 'Make music.', url: 'https://theresanaiforthat.com/ai/suno/?ref=mcp', website_url: 'https://theresanaiforthat.com/go/suno/?ref=mcp' },
    { name: 'Bad', slug: '', task: 'x' },
    { name: 'Evil', slug: 'evil', url: 'javascript:alert(1)' },
  ],
};

function rpcResponse(payload: unknown, status = 200, headers: Record<string, string> = {}, sse = false) {
  const message = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
    text: async () => (sse ? `event: message\ndata: ${message}\n\n` : message),
  };
}

const settings = (over: Partial<ReturnType<typeof finderSettingsFromEnv>> = {}) => ({ ...finderSettingsFromEnv({ AI_TOOL_FINDER_ENABLED: 'true' } as any), ...over });

describe('AI tool finder (TAAFT)', () => {
  it('is off by default and refuses with 503', async () => {
    const client = new TaaftClient(finderSettingsFromEnv({} as any), jest.fn() as any);
    expect(client.enabled).toBe(false);
    await expect(client.find({ task: 'music generator' })).rejects.toMatchObject({ code: 'AI_TOOL_FINDER_DISABLED', statusCode: 503 });
  });

  it('caps its own quota below TAAFT limits', () => {
    const s = finderSettingsFromEnv({ AI_TOOL_FINDER_ENABLED: 'true', TAAFT_MAX_PER_MINUTE: '500', TAAFT_DAILY_BUDGET: '5000' } as any);
    expect(s.maxPerMinute).toBe(30);
    expect(s.dailyBudget).toBe(100);
    expect(finderSettingsFromEnv({} as any).dailyBudget).toBe(80);
  });

  it('searches tools, keeps TAAFT URLs, drops invalid records and caches', async () => {
    const fetchImpl = jest.fn(async () => rpcResponse(toolsPayload)) as unknown as FetchLike;
    const client = new TaaftClient(settings(), fetchImpl);
    const first = await client.find({ task: '  music   generator ', type: 'apis', limit: 5 });
    expect(first.cached).toBe(false);
    expect(first.items).toEqual([
      expect.objectContaining({ name: 'Suno', slug: 'suno', kind: 'tools', url: 'https://theresanaiforthat.com/ai/suno/?ref=mcp', websiteUrl: 'https://theresanaiforthat.com/go/suno/?ref=mcp' }),
      expect.objectContaining({ name: 'Evil', slug: 'evil', url: undefined }),
    ]);
    const body = JSON.parse((fetchImpl as jest.Mock).mock.calls[0][1].body);
    expect(body).toMatchObject({ method: 'tools/call', params: { name: 'search_tools', arguments: { query: 'music generator', limit: 5, type: 'apis' } } });
    const second = await client.find({ task: 'Music generator', type: 'apis', limit: 5 });
    expect(second.cached).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('uses search_models / search_mcps and reads SSE bodies', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(rpcResponse({ models: [{ name: 'ACE Step v1.5', slug: 'ace-step-v1-5', description: 'music' }] }, 200, {}, true))
      .mockResolvedValueOnce(rpcResponse({ mcps: [{ name: 'X MCP', slug: 'x' }] })) as unknown as FetchLike;
    const client = new TaaftClient(settings(), fetchImpl);
    const models = await client.find({ task: 'ACE-Step', kind: 'models' });
    expect(models.items[0]).toMatchObject({ slug: 'ace-step-v1-5', kind: 'models', summary: 'music' });
    const mcps = await client.find({ task: 'image', kind: 'mcps' });
    expect(mcps.items[0]).toMatchObject({ slug: 'x', kind: 'mcps' });
    expect(JSON.parse((fetchImpl as jest.Mock).mock.calls[0][1].body).params.name).toBe('search_models');
    expect(JSON.parse((fetchImpl as jest.Mock).mock.calls[1][1].body).params.name).toBe('search_mcps');
  });

  it('enforces the per-minute and daily budgets locally', async () => {
    let t = Date.parse('2026-12-21T10:00:00Z');
    const fetchImpl = jest.fn(async () => rpcResponse(toolsPayload)) as unknown as FetchLike;
    const client = new TaaftClient(settings({ maxPerMinute: 2, dailyBudget: 3 }), fetchImpl, () => t);
    await client.find({ task: 'a1' });
    await client.find({ task: 'a2' });
    await expect(client.find({ task: 'a3' })).rejects.toMatchObject({ code: 'FINDER_RATE_LIMITED', statusCode: 429 });
    t += 61000;
    await client.find({ task: 'a4' });
    await expect(client.find({ task: 'a5' })).rejects.toMatchObject({ code: 'FINDER_DAILY_BUDGET' });
    t = Date.parse('2026-12-22T00:00:05Z');
    await client.find({ task: 'a6' });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('honours Retry-After on HTTP 429 and maps upstream failures', async () => {
    let t = 1_000_000;
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(rpcResponse({}, 429, { 'retry-after': '30' }))
      .mockResolvedValueOnce(rpcResponse({}, 500))
      .mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' })) as unknown as FetchLike;
    const client = new TaaftClient(settings(), fetchImpl, () => t);
    await expect(client.find({ task: 'b1' })).rejects.toMatchObject({ code: 'FINDER_RATE_LIMITED', retryAfterSec: 30 });
    await expect(client.find({ task: 'b2' })).rejects.toMatchObject({ code: 'FINDER_RATE_LIMITED' });
    t += 31000;
    await expect(client.find({ task: 'b3' })).rejects.toMatchObject({ code: 'FINDER_UPSTREAM', statusCode: 502 });
    await expect(client.find({ task: 'b4' })).rejects.toMatchObject({ code: 'FINDER_TIMEOUT', statusCode: 504 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('rejects empty tasks', async () => {
    const client = new TaaftClient(settings(), jest.fn() as any);
    await expect(client.find({ task: ' ' })).rejects.toBeInstanceOf(FinderError);
  });

  it('parses plain and SSE JSON-RPC bodies', () => {
    expect(parseRpcBody('{"jsonrpc":"2.0","result":{}}').result).toEqual({});
    expect(parseRpcBody('event: message\ndata: {"jsonrpc":"2.0","result":{"a":1}}\n').result).toEqual({ a: 1 });
    expect(() => parseRpcBody('nothing')).toThrow();
    expect(normalizeItems('tools', { tools: 'x' }, 5)).toEqual([]);
  });
});

describe('MCP presets', () => {
  it('taaft preset is a keyless read-only HTTP server with a small budget', () => {
    const p = MCP_PRESETS.taaft as any;
    expect(p).toMatchObject({ name: 'taaft', transport: 'http', url: 'https://theresanaiforthat.com/mcp/', maxCallsPerJob: 3 });
    expect(p.headers).toBeUndefined();
    expect(p.allowTools).toEqual(expect.arrayContaining(['search_tools', 'get_tool', 'search_models', 'search_mcps']));
  });

  it('is off unless MCP_ENABLED=true and named in MCP_PRESETS', () => {
    expect(readMcpSettings({ MCP_PRESETS: 'taaft' } as any).servers).toEqual([]);
    expect(readMcpSettings({ MCP_ENABLED: 'true' } as any).servers).toEqual([]);
    const on = readMcpSettings({ MCP_ENABLED: 'true', MCP_PRESETS: 'TAAFT, nope' } as any);
    expect(on.servers.map((s) => s.name)).toEqual(['taaft']);
    expect(on.errors.join(' ')).toMatch(/unknown MCP preset "nope"/);
  });

  it('an admin server of the same name wins over the preset', () => {
    const json = JSON.stringify([{ name: 'taaft', transport: 'http', url: 'https://mirror.example.com/mcp', allowTools: ['search_tools'] }]);
    const s = readMcpSettings({ MCP_ENABLED: 'true', MCP_PRESETS: 'taaft', MCP_SERVERS_JSON: json } as any);
    expect(s.servers).toHaveLength(1);
    expect((s.servers[0] as any).url).toBe('https://mirror.example.com/mcp');
    expect(presetServers('').servers).toEqual([]);
  });
});
