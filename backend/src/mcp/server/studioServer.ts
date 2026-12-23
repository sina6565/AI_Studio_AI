/**
 * SINA AI STUDIO as an MCP server ("studio MCP"), so external agents can ask
 * the studio to build things: website_build, game_build, image, tts and
 * job_status.
 *
 * OFF by default. It answers only when SINA_MCP_SERVER_ENABLED=true AND a
 * bearer token (SINA_MCP_SERVER_TOKEN, at least 32 characters) AND the service
 * account it acts for (SINA_MCP_SERVER_USER_ID) are set. Every job it creates
 * belongs to that account and goes through the normal orchestrator, so credits,
 * the Plus gate, validation and refunds apply exactly as for the web app.
 * job_status only reads that account's jobs.
 *
 * Transport: MCP Streamable HTTP in stateless JSON-response mode, built with the
 * official MIT SDK. The older read-only JWT endpoint at /api/v1/mcp stays as it is.
 */
import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import logger from '../../utils/logger';
import { GAME_GENRES } from '../../game/godot/genres/registry';

/** What the server needs from the orchestrator (injected in tests). */
export interface StudioBackend {
  createJob(request: { userId: string; role?: string; jobType: string; input: Record<string, unknown> }): Promise<{ jobId: string; status: string }>;
  getJob(jobId: string): Promise<{ userId: string; type?: string; status?: string; progress?: any; output?: any; error?: any; createdAt?: any; updatedAt?: any } | null>;
}

export interface StudioServerSettings {
  enabled: boolean;
  token: string;
  userId: string;
  problems: string[];
}

export function readStudioServerSettings(env: NodeJS.ProcessEnv = process.env): StudioServerSettings {
  const token = env.SINA_MCP_SERVER_TOKEN || '';
  const userId = env.SINA_MCP_SERVER_USER_ID || '';
  const problems: string[] = [];
  if (env.SINA_MCP_SERVER_ENABLED === 'true') {
    if (token.length < 32) problems.push('SINA_MCP_SERVER_TOKEN must be set (32+ random characters)');
    if (!/^[a-f0-9]{24}$/i.test(userId)) problems.push('SINA_MCP_SERVER_USER_ID must be the 24-character id of the service account');
  }
  return { enabled: env.SINA_MCP_SERVER_ENABLED === 'true' && problems.length === 0, token, userId, problems };
}

function tokenMatches(header: string | undefined, expected: string): boolean {
  const supplied = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!supplied || !expected) return false;
  const a = crypto.createHash('sha256').update(supplied).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: message.slice(0, 300) }], isError: true });

function publicUrl(value: unknown): string | undefined {
  return typeof value === 'string' && /^https?:\/\//i.test(value) && value.length <= 2000 ? value : undefined;
}

/** Build one stateless MCP server instance bound to the service account. */
export function buildStudioMcpServer(backend: StudioBackend, userId: string): McpServer {
  const server = new McpServer({ name: 'sina-ai-studio', version: '1.0.0' }, {
    instructions: 'SINA AI STUDIO: start a build with website_build, game_build, image or tts (each returns a jobId), then poll job_status until status is completed or failed. Builds take from seconds (image) to several minutes (website, game).',
  });

  const create = async (jobType: string, input: Record<string, unknown>) => {
    try {
      const job = await backend.createJob({ userId, role: 'user', jobType, input });
      return json({ jobId: job.jobId, status: job.status, next: 'call job_status with this jobId' });
    } catch (error) {
      const e = error as any;
      return fail(`${e?.code ? `${e.code}: ` : ''}${e?.message || 'could not start the job'}`);
    }
  };

  server.registerTool('website_build', {
    description: 'Build a complete website from one natural-language prompt (SINA website builder v2). Returns a jobId.',
    inputSchema: { prompt: z.string().trim().min(8).max(4000), language: z.enum(['en', 'fa', 'auto']).optional() },
  }, async ({ prompt, language }) => create('website_build', { prompt, ...(language ? { language } : {}) }));

  server.registerTool('game_build', {
    description: 'Build a small playable Godot web game from one prompt. genre "auto" lets SINA pick. Returns a jobId.',
    inputSchema: {
      prompt: z.string().trim().min(3).max(2000),
      genre: z.enum(['auto', ...GAME_GENRES] as [string, ...string[]]).optional(),
      language: z.enum(['en', 'fa', 'auto']).optional(),
    },
  }, async ({ prompt, genre, language }) => create('game_build', { prompt, engine: 'auto', ...(genre ? { genre } : {}), ...(language ? { language } : {}) }));

  server.registerTool('image', {
    description: 'Generate one image from a prompt on SINA\'s free image providers. Returns a jobId.',
    inputSchema: { prompt: z.string().trim().min(3).max(1000), size: z.enum(['512x512', '768x768', '1024x1024', '1024x768', '768x1024']).optional() },
  }, async ({ prompt, size }) => create('image_generation', { prompt, ...(size ? { size } : {}) }));

  server.registerTool('tts', {
    description: 'Text to speech (Persian via SINA\'s Piper voice, English/Spanish where enabled). Returns a jobId.',
    inputSchema: { text: z.string().trim().min(1).max(2000), language: z.enum(['fa', 'en', 'es']).optional() },
  }, async ({ text, language }) => create('text_to_speech', { text, ...(language ? { language } : {}) }));

  server.registerTool('job_status', {
    description: 'Status of a job started through this server: status, progress, and the result link when it is public.',
    inputSchema: { jobId: z.string().trim().regex(/^[a-f0-9]{24}$/i) },
    annotations: { readOnlyHint: true },
  }, async ({ jobId }) => {
    let job;
    try { job = await backend.getJob(jobId); } catch { job = null; }
    // Same answer for "missing" and "someone else's": never confirm other users' job ids.
    if (!job || job.userId !== userId) return fail('JOB_NOT_FOUND: no such job for this account');
    return json({
      jobId, type: job.type, status: job.status, progress: job.progress,
      ...(publicUrl(job.output?.url) ? { url: job.output.url } : {}),
      ...(publicUrl(job.output?.metadata?.previewUrl) ? { previewUrl: job.output.metadata.previewUrl } : {}),
      ...(job.error ? { error: { code: job.error.code, message: String(job.error.message || '').slice(0, 300) } } : {}),
      createdAt: job.createdAt, updatedAt: job.updatedAt,
    });
  });

  return server;
}

export function createStudioMcpRouter(backend: StudioBackend, settings: StudioServerSettings = readStudioServerSettings()): Router {
  const router = Router();
  if (settings.problems.length) logger.warn(`[StudioMCP] not started: ${settings.problems.join('; ')}`);

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.SINA_MCP_SERVER_RATE_LIMIT || 30),
    standardHeaders: true,
    legacyHeaders: false,
    message: { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests' } },
  });

  const gate = (req: Request, res: Response, next: NextFunction): void => {
    // Anonymous or wrong token: 401, whether or not the server is enabled (same answer as every protected route).
    if (!tokenMatches(req.header('authorization'), settings.token)) {
      res.status(401).setHeader('WWW-Authenticate', 'Bearer').json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized' } });
      return;
    }
    if (!settings.enabled) { res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Studio MCP server is disabled' } }); return; }
    next();
  };

  router.post('/', limiter, gate, async (req: Request, res: Response) => {
    const server = buildStudioMcpServer(backend, settings.userId);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req as any, res as any, req.body);
    } catch (error) {
      logger.warn(`[StudioMCP] request failed: ${String((error as Error).message || '').slice(0, 160)}`);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
    }
  });
  // Stateless server: no SSE stream to resume and no session to delete.
  const notAllowed = (_req: Request, res: Response): void => {
    res.status(405).setHeader('Allow', 'POST').json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed' } });
  };
  router.get('/', limiter, gate, notAllowed);
  router.delete('/', limiter, gate, notAllowed);
  return router;
}
