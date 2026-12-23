/**
 * SINA's MCP client (docs/MCP.md): config parsing, SSRF guard, and real round
 * trips with the official SDK against a mock MCP server over stdio (child
 * process) and Streamable HTTP (in-process), covering the allowlist, schema
 * validation, timeout, output cap, per-job budget and the env isolation of
 * stdio children. Also the agent-loop wiring (mcp__server__tool calls).
 */
import http from 'http';
import path from 'path';
import { AddressInfo } from 'net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { readMcpSettings, resolveSecretRefs, stdioBaseEnv } from '../src/mcp/client/config';
import { assertPublicUrl, guardedFetch, isPrivateAddress } from '../src/mcp/client/netGuard';
import { McpClientManager, mcpWireName } from '../src/mcp/client/McpClientManager';
import { runGameAgent } from '../src/game/godot/agent/loop';
import type { AgentModel } from '../src/game/godot/agent/model';
import { heuristicPlan } from '../src/game/godot/gamePlan';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const mock = require('./fixtures/mcp/mockServer.cjs');
const FIXTURE = path.join(__dirname, 'fixtures', 'mcp', 'mockServer.cjs');

const settingsFor = (servers: unknown[], extra: Record<string, string> = {}) => readMcpSettings({
  MCP_ENABLED: 'true', MCP_SERVERS_JSON: JSON.stringify(servers), ...extra,
} as any);

describe('MCP config', () => {
  it('is off by default and ignores servers unless MCP_ENABLED=true', () => {
    const s = readMcpSettings({ MCP_SERVERS_JSON: JSON.stringify([{ name: 'a', transport: 'stdio', command: 'node', allowTools: ['x'] }]) } as any);
    expect(s.enabled).toBe(false);
    expect(s.servers).toEqual([]);
    expect(new McpClientManager(s).enabled).toBe(false);
  });

  it('requires an explicit allowlist, a safe name and a known transport; never echoes values', () => {
    const s = settingsFor([
      { name: 'ok', transport: 'stdio', command: 'node', allowTools: ['echo'] },
      { name: 'noallow', transport: 'stdio', command: 'node' },
      { name: 'Bad Name', transport: 'stdio', command: 'node', allowTools: ['echo'] },
      { name: 'web', transport: 'http', url: 'https://example.com/mcp', headers: { Authorization: 'Bearer sk-super-secret' }, allowTools: ['a'], extra: 1 },
      { name: 'ok', transport: 'stdio', command: 'node', allowTools: ['echo'] },
    ]);
    expect(s.servers.map((x) => x.name)).toEqual(['ok']);
    expect(s.errors).toHaveLength(4);
    expect(s.errors.join(' ')).not.toMatch(/super-secret/);
  });

  it('resolves ${ENV} references and reports missing ones by name only', () => {
    const r = resolveSecretRefs({ Authorization: 'Bearer ${MY_TOKEN}', X: '${NOPE_VAR}' }, { MY_TOKEN: 't0k' } as any);
    expect(r.values.Authorization).toBe('Bearer t0k');
    expect(r.missing).toEqual(['NOPE_VAR']);
  });

  it('gives stdio children a minimal env (no API keys)', () => {
    const env = stdioBaseEnv({ PATH: '/bin', HOME: '/h', GOOGLE_API_KEY: 'k', JWT_SECRET: 's' } as any);
    expect(env).toEqual({ PATH: '/bin', HOME: '/h' });
  });
});

describe('MCP SSRF guard', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::10.0.0.1',
  ])('blocks %s', (ip) => expect(isPrivateAddress(ip)).toBe(true));

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows public %s', (ip) => expect(isPrivateAddress(ip)).toBe(false));

  it('refuses http, credentials, localhost and names that resolve inside the network', async () => {
    const lookup = async (host: string) => (host === 'evil.example' ? ['10.0.0.5'] : ['93.184.215.14']);
    await expect(assertPublicUrl('http://example.com/mcp', false, lookup)).rejects.toThrow(/https/);
    await expect(assertPublicUrl('https://u:p@example.com/mcp', false, lookup)).rejects.toThrow(/credentials/);
    await expect(assertPublicUrl('https://localhost/mcp', false, lookup)).rejects.toThrow(/not public/);
    await expect(assertPublicUrl('https://evil.example/mcp', false, lookup)).rejects.toThrow(/private/);
    await expect(assertPublicUrl('https://169.254.169.254/latest', false, lookup)).rejects.toThrow(/private/);
    await expect(assertPublicUrl('https://example.com/mcp', false, lookup)).resolves.toBeUndefined();
    await expect(assertPublicUrl('http://127.0.0.1:3000/mcp', true, lookup)).resolves.toBeUndefined();
  });

  it('never follows redirects', async () => {
    const inner = jest.fn(async () => new Response(null, { status: 302, headers: { location: 'http://10.0.0.1/' } }));
    const f = guardedFetch(false, async () => ['93.184.215.14'], inner as any);
    await expect(f('https://example.com/mcp', { method: 'POST' })).rejects.toThrow(/redirect/);
    expect((inner.mock.calls[0] as any)[1].redirect).toBe('manual');
  });
});

describe('MCP client round trip (stdio)', () => {
  let manager: McpClientManager;
  const OLD = process.env.SINA_TEST_LEAK;

  beforeAll(() => {
    process.env.SINA_TEST_LEAK = 'leaked-value';
    manager = new McpClientManager(settingsFor([{
      name: 'mock', transport: 'stdio', command: process.execPath, args: [FIXTURE],
      allowTools: ['echo', 'add', 'slow', 'big', 'env_probe'], timeoutMs: 1500, maxOutputBytes: 1000, maxCallsPerJob: 8,
    }], { MCP_MAX_CALLS_PER_JOB: '10' }));
  });
  afterAll(async () => {
    await manager.closeAll();
    if (OLD === undefined) delete process.env.SINA_TEST_LEAK; else process.env.SINA_TEST_LEAK = OLD;
  });

  it('discovers only allowlisted tools under namespaced names', async () => {
    const set = await manager.toolSetForJob('job-stdio');
    expect(set).toBeDefined();
    const names = set!.specs.map((s) => s.name).sort();
    expect(names).toEqual(['mcp__mock__add', 'mcp__mock__big', 'mcp__mock__echo', 'mcp__mock__env_probe', 'mcp__mock__slow']);
    expect(names).not.toContain('mcp__mock__secret_tool');
    expect(set!.logicalName('mcp__mock__echo')).toBe('mcp.mock.echo');
    expect(manager.status()).toEqual([{ name: 'mock', transport: 'stdio', connected: true, tools: expect.arrayContaining(['mcp.mock.echo']) }]);
  });

  it('calls a tool, validates arguments, refuses unknown tools', async () => {
    const set = (await manager.toolSetForJob('job-stdio-2'))!;
    await expect(set.call('mcp__mock__echo', { text: 'hi' })).resolves.toMatchObject({ ok: true, output: 'echo:hi', untrusted: true, tool: 'mcp.mock.echo' });
    await expect(set.call('mcp__mock__add', { a: 2, b: 3 })).resolves.toMatchObject({ ok: true, output: '5' });
    const bad = await set.call('mcp__mock__add', { a: 'two', b: 3 });
    expect(bad).toMatchObject({ ok: false });
    expect(String(bad.error)).toMatch(/schema/);
    await expect(set.call('mcp__mock__secret_tool', {})).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/unknown MCP tool/) });
  });

  it('does not pass the backend environment to the child', async () => {
    const set = (await manager.toolSetForJob('job-env'))!;
    await expect(set.call('mcp__mock__env_probe', { name: 'SINA_TEST_LEAK' })).resolves.toMatchObject({ ok: true, output: 'absent' });
    await expect(set.call('mcp__mock__env_probe', { name: 'PATH' })).resolves.toMatchObject({ ok: true, output: 'present' });
  });

  it('caps output size', async () => {
    const set = (await manager.toolSetForJob('job-big'))!;
    const out = await set.call('mcp__mock__big', {});
    expect(out).toMatchObject({ ok: true, truncated: true });
    expect(Buffer.byteLength(String(out.output))).toBeLessThanOrEqual(1003);
  });

  it('times out a slow tool', async () => {
    const set = (await manager.toolSetForJob('job-slow'))!;
    const started = Date.now();
    const out = await set.call('mcp__mock__slow', { ms: 5000 });
    expect(out).toMatchObject({ ok: false, error: expect.stringMatching(/timed out after 1500 ms/) });
    expect(Date.now() - started).toBeLessThan(4000);
  });

  it('enforces the per-server call budget per job (and a fresh job gets a fresh budget)', async () => {
    const set = (await manager.toolSetForJob('job-budget'))!;
    for (let i = 0; i < 8; i += 1) await expect(set.call('mcp__mock__echo', { text: String(i) })).resolves.toMatchObject({ ok: true });
    await expect(set.call('mcp__mock__echo', { text: 'x' })).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/budget for mock used \(8\)/) });
    expect(set.usage()).toMatchObject({ calls: 8, byServer: { mock: 8 } });
    const fresh = (await manager.toolSetForJob('job-budget-2'))!;
    await expect(fresh.call('mcp__mock__echo', { text: 'again' })).resolves.toMatchObject({ ok: true });
  });
});

describe('MCP client round trip (Streamable HTTP)', () => {
  let server: http.Server;
  let url: string;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
        const mcp = mock.build();
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        res.on('close', () => { void transport.close(); void mcp.close(); });
        await mcp.connect(transport);
        await transport.handleRequest(req as any, res as any, body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  });
  afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });

  it('connects with allowPrivateNetwork and enforces the global per-job budget', async () => {
    const manager = new McpClientManager(settingsFor([{ name: 'web', transport: 'http', url, allowPrivateNetwork: true, allowTools: ['echo', 'add'] }], { MCP_MAX_CALLS_PER_JOB: '2' }));
    try {
      const set = (await manager.toolSetForJob('job-http'))!;
      expect(set.specs.map((s) => s.name).sort()).toEqual(['mcp__web__add', 'mcp__web__echo']);
      await expect(set.call('mcp__web__echo', { text: 'over http' })).resolves.toMatchObject({ ok: true, output: 'echo:over http' });
      await expect(set.call('mcp__web__add', { a: 40, b: 2 })).resolves.toMatchObject({ ok: true, output: '42' });
      await expect(set.call('mcp__web__echo', { text: 'third' })).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/budget for this job used \(2\)/) });
    } finally { await manager.closeAll(); }
  });

  it('refuses a loopback server without allowPrivateNetwork (SSRF guard) and offers no tools', async () => {
    const manager = new McpClientManager(settingsFor([{ name: 'web', transport: 'http', url: url.replace('http:', 'https:'), allowTools: ['echo'] }]));
    await expect(manager.toolSetForJob('job-ssrf')).resolves.toBeUndefined();
    expect(manager.status()[0]).toMatchObject({ connected: false });
  });
});

describe('agent loop wiring', () => {
  it('offers MCP tools next to engine tools and routes mcp__ calls to them', async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    const extraTools = {
      specs: [{ name: mcpWireName('lore', 'lookup'), description: 'lookup', parameters: { type: 'object', properties: { q: { type: 'string' } } } }],
      has: (n: string) => n === 'mcp__lore__lookup',
      logicalName: () => 'mcp.lore.lookup',
      call: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return { ok: true, output: 'a forest of glowing seeds', untrusted: true }; },
      usage: () => ({ calls: calls.length, byServer: {}, limit: 5 }),
    };
    let seenTools: string[] = [];
    let turn = 0;
    const model: AgentModel = {
      name: 'scripted', mode: 'native',
      async turn(_messages, tools) {
        seenTools = tools.map((t) => t.name);
        turn += 1;
        const script = [
          [{ id: '1', name: 'mcp__lore__lookup', arguments: { q: 'forest' } }],
          [{ id: '2', name: 'engine_test_run', arguments: {} }],
          [{ id: '3', name: 'engine_finish', arguments: { summary: 'ok' } }],
        ];
        return { text: '', calls: script[turn - 1] || [], tokens: 10, provider: 'scripted', mode: 'native' };
      },
    };
    const env = {
      prompt: 'a platformer in a glowing forest', language: 'en' as const,
      testRun: async () => ({ passed: true, markers: ['SINA_AUTOTEST_PASS genre=platformer2d collected=8 total=8 frames=900'], diagnostics: [], assertionResults: [] }),
      sceneMeta: () => null,
    };
    const result = await runGameAgent({ model, env, initialPlan: heuristicPlan(env.prompt), extraTools });
    expect(seenTools).toContain('mcp__lore__lookup');
    expect(seenTools).toContain('engine_test_run');
    expect(calls).toEqual([{ name: 'mcp__lore__lookup', args: { q: 'forest' } }]);
    expect(result.log[0]).toMatchObject({ tool: 'mcp__lore__lookup', engineTool: 'mcp.lore.lookup', ok: true });
    expect(result).toMatchObject({ passed: true, stopReason: 'finished' });
  });
});
