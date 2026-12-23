/**
 * SINA as an MCP server (docs/MCP.md): off by default, bearer-token gate,
 * real round trip with the official SDK client over Streamable HTTP, job
 * creation through the injected orchestrator, and job_status scoped to the
 * service account.
 */
import http from 'http';
import express from 'express';
import { AddressInfo } from 'net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createStudioMcpRouter, readStudioServerSettings, StudioBackend } from '../src/mcp/server/studioServer';

const TOKEN = 'test-token-0123456789-abcdefghijklmnop';
const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_JOB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const OWN_JOB = 'cccccccccccccccccccccccc';

function backend() {
  const created: any[] = [];
  const b: StudioBackend = {
    async createJob(request) {
      created.push(request);
      if (request.jobType === 'image_generation' && String(request.input.prompt).includes('broke')) {
        throw Object.assign(new Error('Not enough credits'), { code: 'INSUFFICIENT_CREDITS' });
      }
      return { jobId: OWN_JOB, status: 'queued' };
    },
    async getJob(jobId) {
      if (jobId === OWN_JOB) return { userId: OWNER, type: 'website_build', status: 'completed', progress: { percentage: 100 }, output: { url: 'https://example.com/site/1', metadata: { previewUrl: 'data:text/html;base64,AAAA' } } };
      if (jobId === OTHER_JOB) return { userId: 'dddddddddddddddddddddddd', type: 'image_generation', status: 'completed' };
      return null;
    },
  };
  return { b, created };
}

async function start(env: Record<string, string>) {
  const { b, created } = backend();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/studio-mcp', createStudioMcpRouter(b, readStudioServerSettings(env as any)));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/studio-mcp`;
  return { server, url, created };
}

const ENABLED = { SINA_MCP_SERVER_ENABLED: 'true', SINA_MCP_SERVER_TOKEN: TOKEN, SINA_MCP_SERVER_USER_ID: OWNER };
const rpc = (url: string, headers: Record<string, string> = {}) => fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
});

describe('studio MCP server settings', () => {
  it('is off by default and refuses to start with a short token or no service account', () => {
    expect(readStudioServerSettings({} as any).enabled).toBe(false);
    const weak = readStudioServerSettings({ SINA_MCP_SERVER_ENABLED: 'true', SINA_MCP_SERVER_TOKEN: 'short' } as any);
    expect(weak.enabled).toBe(false);
    expect(weak.problems).toHaveLength(2);
    expect(weak.problems.join(' ')).not.toContain('short');
    expect(readStudioServerSettings(ENABLED as any).enabled).toBe(true);
  });
});

describe('studio MCP server over HTTP', () => {
  it('answers 401 when disabled with no token configured, and 404 to the right token while switched off', async () => {
    const off = await start({});
    try {
      expect((await rpc(off.url, { authorization: `Bearer ${TOKEN}` })).status).toBe(401);
    } finally { off.server.close(); }
    const paused = await start({ SINA_MCP_SERVER_ENABLED: 'false', SINA_MCP_SERVER_TOKEN: TOKEN, SINA_MCP_SERVER_USER_ID: OWNER });
    try {
      expect((await rpc(paused.url, { authorization: `Bearer ${TOKEN}` })).status).toBe(404);
    } finally { paused.server.close(); }
  });

  it('rejects a missing or wrong token', async () => {
    const { server, url } = await start(ENABLED);
    try {
      expect((await rpc(url)).status).toBe(401);
      expect((await rpc(url, { authorization: 'Bearer wrong-token-wrong-token-wrong-token' })).status).toBe(401);
      expect((await fetch(url, { headers: { authorization: `Bearer ${TOKEN}` } })).status).toBe(405);
    } finally { server.close(); }
  });

  it('round trip with the SDK client: list tools, start jobs, read status for its own jobs only', async () => {
    const { server, url, created } = await start(ENABLED);
    const client = new Client({ name: 'external-agent', version: '1.0.0' });
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } } }));
      const tools = (await client.listTools()).tools.map((t) => t.name).sort();
      expect(tools).toEqual(['game_build', 'image', 'job_status', 'tts', 'website_build']);

      const site: any = await client.callTool({ name: 'website_build', arguments: { prompt: 'A landing page for a Persian tea house', language: 'fa' } });
      expect(site.isError).toBeFalsy();
      expect(JSON.parse(site.content[0].text)).toMatchObject({ jobId: OWN_JOB, status: 'queued' });
      await client.callTool({ name: 'game_build', arguments: { prompt: 'collect stars on a moon', genre: 'arena3d' } });
      await client.callTool({ name: 'tts', arguments: { text: 'سلام', language: 'fa' } });
      expect(created).toEqual([
        { userId: OWNER, role: 'user', jobType: 'website_build', input: { prompt: 'A landing page for a Persian tea house', language: 'fa' } },
        { userId: OWNER, role: 'user', jobType: 'game_build', input: { prompt: 'collect stars on a moon', engine: 'auto', genre: 'arena3d' } },
        { userId: OWNER, role: 'user', jobType: 'text_to_speech', input: { text: 'سلام', language: 'fa' } },
      ]);

      const broke: any = await client.callTool({ name: 'image', arguments: { prompt: 'broke wallet' } });
      expect(broke.isError).toBe(true);
      expect(broke.content[0].text).toMatch(/INSUFFICIENT_CREDITS/);

      const invalid: any = await client.callTool({ name: 'game_build', arguments: { prompt: 'x', genre: 'mmorpg' } });
      expect(invalid.isError).toBe(true);
      expect(created).toHaveLength(4); // the broke image call reached the backend; the invalid game did not

      const status: any = await client.callTool({ name: 'job_status', arguments: { jobId: OWN_JOB } });
      const body = JSON.parse(status.content[0].text);
      expect(body).toMatchObject({ jobId: OWN_JOB, status: 'completed', url: 'https://example.com/site/1' });
      expect(body.previewUrl).toBeUndefined(); // data: URLs are not passed through

      const foreign: any = await client.callTool({ name: 'job_status', arguments: { jobId: OTHER_JOB } });
      expect(foreign.isError).toBe(true);
      expect(foreign.content[0].text).toMatch(/JOB_NOT_FOUND/);
    } finally {
      await client.close();
      server.close();
    }
  });
});
