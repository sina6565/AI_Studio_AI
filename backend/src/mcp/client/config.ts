/**
 * Admin configuration for SINA's MCP client (external MCP servers the
 * orchestrator's agent loops may call).
 *
 * Everything is OFF unless MCP_ENABLED=true. Servers come ONLY from the admin's
 * MCP_SERVERS_JSON env (or the file named by MCP_SERVERS_FILE); nothing a user
 * types can add a server, a command or a URL. Secrets are never written in the
 * JSON itself: a header or env value of the form "${ENV_NAME}" is read from the
 * process environment when the server is started, and is never logged.
 */
import fs from 'fs';
import { z } from 'zod';
import { presetServers } from './presets';

export const MCP_SERVER_NAME = /^[a-z][a-z0-9_]{0,23}$/;
const ENV_REF = /^\$\{([A-Z][A-Z0-9_]{1,63})\}$/;

const limitsSchema = {
  /** Per-call timeout (ms). */
  timeoutMs: z.number().int().min(500).max(120000).optional(),
  /** Text returned to the model is cut to this many bytes. */
  maxOutputBytes: z.number().int().min(256).max(200000).optional(),
  /** Calls of this server's tools per job. */
  maxCallsPerJob: z.number().int().min(1).max(60).optional(),
};

const allowSchema = z.array(z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/)).min(1).max(32);

const stdioServerSchema = z.object({
  name: z.string().regex(MCP_SERVER_NAME),
  transport: z.literal('stdio'),
  command: z.string().min(1).max(200),
  args: z.array(z.string().max(500)).max(40).optional(),
  /** Extra env for the child: literal values or "${ENV_NAME}" references. PATH/HOME/LANG are passed through. */
  env: z.record(z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/), z.string().max(4000)).optional(),
  cwd: z.string().max(400).optional(),
  /** Tool names this server may expose to agents (explicit allowlist, required). */
  allowTools: allowSchema,
  ...limitsSchema,
}).strict();

const httpServerSchema = z.object({
  name: z.string().regex(MCP_SERVER_NAME),
  transport: z.literal('http'),
  url: z.string().url().max(500),
  /** Request headers: literal values or "${ENV_NAME}" references (e.g. Authorization: "Bearer ${MY_MCP_TOKEN}"). */
  headers: z.record(z.string().regex(/^[A-Za-z0-9-]{1,64}$/), z.string().max(4000)).optional(),
  /** Allow private / loopback / link-local addresses and plain http (off by default: SSRF guard). */
  allowPrivateNetwork: z.boolean().optional(),
  allowTools: allowSchema,
  ...limitsSchema,
}).strict();

export const mcpServerSchema = z.discriminatedUnion('transport', [stdioServerSchema, httpServerSchema]);
export type McpServerConfig = z.infer<typeof mcpServerSchema>;
export type McpStdioServerConfig = z.infer<typeof stdioServerSchema>;
export type McpHttpServerConfig = z.infer<typeof httpServerSchema>;

export interface McpClientSettings {
  enabled: boolean;
  servers: McpServerConfig[];
  /** Defaults applied when a server does not set its own. */
  defaults: { timeoutMs: number; maxOutputBytes: number; maxCallsPerJob: number };
  /** All MCP tool calls in one job, across servers. */
  maxCallsPerJob: number;
  /** MCP tools offered to a model at once (keeps the tool list small). */
  maxTools: number;
  /** Problems found while reading the config (server skipped); never contain secret values. */
  errors: string[];
}

const int = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fallback;
};

/** Read MCP_SERVERS_JSON (or MCP_SERVERS_FILE). Invalid servers are skipped with a reason. */
export function readMcpSettings(env: NodeJS.ProcessEnv = process.env): McpClientSettings {
  const settings: McpClientSettings = {
    enabled: env.MCP_ENABLED === 'true',
    servers: [],
    defaults: {
      timeoutMs: int(env.MCP_TOOL_TIMEOUT_MS, 15000, 500, 120000),
      maxOutputBytes: int(env.MCP_MAX_OUTPUT_BYTES, 8000, 256, 200000),
      maxCallsPerJob: int(env.MCP_MAX_CALLS_PER_SERVER, 10, 1, 60),
    },
    maxCallsPerJob: int(env.MCP_MAX_CALLS_PER_JOB, 12, 1, 60),
    maxTools: int(env.MCP_MAX_TOOLS, 16, 1, 40),
    errors: [],
  };
  if (!settings.enabled) return settings;
  readServerList(env, settings);
  // Built-in presets (MCP_PRESETS=taaft,...) come after the admin's own servers; a same-name server wins.
  const presets = presetServers(env.MCP_PRESETS);
  settings.errors.push(...presets.errors);
  for (const preset of presets.servers) {
    if (settings.servers.some((s) => s.name === preset.name)) continue;
    if (settings.servers.length >= 16) { settings.errors.push(`preset ${preset.name}: server limit (16) reached`); continue; }
    settings.servers.push(preset);
  }
  return settings;
}

function readServerList(env: NodeJS.ProcessEnv, settings: McpClientSettings): McpClientSettings {
  let raw = env.MCP_SERVERS_JSON || '';
  if (!raw && env.MCP_SERVERS_FILE) {
    try { raw = fs.readFileSync(env.MCP_SERVERS_FILE, 'utf8'); }
    catch { settings.errors.push('MCP_SERVERS_FILE could not be read'); return settings; }
  }
  if (!raw.trim()) return settings;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { settings.errors.push('MCP server config is not valid JSON'); return settings; }
  const list = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? (parsed as any).servers : undefined);
  if (!Array.isArray(list)) { settings.errors.push('MCP server config must be an array or {"servers":[...]}'); return settings; }

  const seen = new Set<string>();
  list.slice(0, 16).forEach((entry, index) => {
    const result = mcpServerSchema.safeParse(entry);
    if (!result.success) {
      const issue = result.error.issues[0];
      // Path and message only: never echo the offending value (it could be a secret).
      settings.errors.push(`server #${index + 1}: ${issue?.path.join('.') || 'entry'} ${issue?.message || 'invalid'}`.slice(0, 200));
      return;
    }
    if (seen.has(result.data.name)) { settings.errors.push(`server #${index + 1}: duplicate name ${result.data.name}`); return; }
    seen.add(result.data.name);
    settings.servers.push(result.data);
  });
  return settings;
}

/** Resolve "${ENV_NAME}" references; a missing variable resolves to undefined (caller skips the server). */
export function resolveSecretRefs(values: Record<string, string> | undefined, env: NodeJS.ProcessEnv = process.env): { values: Record<string, string>; missing: string[] } {
  const out: Record<string, string> = {};
  const missing: string[] = [];
  for (const [key, value] of Object.entries(values || {})) {
    const resolved = value.replace(/\$\{([A-Z][A-Z0-9_]{1,63})\}/g, (_m, name: string) => {
      const v = env[name];
      if (v === undefined || v === '') { missing.push(name); return ''; }
      return v;
    });
    out[key] = resolved;
  }
  return { values: out, missing: [...new Set(missing)] };
}

export const isEnvRef = (value: string): boolean => ENV_REF.test(value);

/** Minimal environment for stdio servers: never the whole backend env (it holds API keys). */
export function stdioBaseEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ['PATH', 'HOME', 'LANG', 'TZ', 'NODE_ENV', 'SystemRoot', 'TEMP', 'TMP']) {
    const v = env[key];
    if (typeof v === 'string') out[key] = v;
  }
  return out;
}
