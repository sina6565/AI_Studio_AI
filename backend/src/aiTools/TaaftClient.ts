/**
 * "Find an AI tool for a task": a small read-only client for the public
 * There's An AI For That (TAAFT) MCP catalogue, https://theresanaiforthat.com/mcp/
 * (Streamable HTTP JSON-RPC, no key). It only SEARCHES the catalogue; it never
 * runs, signs in to or scrapes any listed tool.
 *
 * OFF by default: AI_TOOL_FINDER_ENABLED=true turns it on.
 *
 * TAAFT's public quota is per calling IP and shared by every user of this
 * server: 30 tool calls per minute and 100 per day (reset 00:00 UTC). The client
 * keeps below it on its own (TAAFT_MAX_PER_MINUTE, default 20; TAAFT_DAILY_BUDGET,
 * default 80), caches answers (TAAFT_CACHE_TTL_MS, default 12 h) and honours
 * Retry-After on HTTP 429. Results keep TAAFT's own URLs exactly, as its terms ask.
 */
import logger from '../utils/logger';

export const TAAFT_MCP_URL = 'https://theresanaiforthat.com/mcp/';
export type FinderKind = 'tools' | 'models' | 'mcps';
export const TOOL_TYPES = ['ai', 'apis', 'agents', 'tool', 'mini-tools', 'gpt', 'ios', 'android', 'chrome', 'telegram'] as const;
export type ToolType = typeof TOOL_TYPES[number];

export interface FinderQuery {
  task: string;
  kind?: FinderKind;
  /** Only for kind=tools: e.g. "apis" for tools that offer an API. */
  type?: ToolType;
  limit?: number;
}

export interface FinderItem {
  name: string;
  slug: string;
  kind: FinderKind;
  task?: string;
  summary?: string;
  /** TAAFT page (exact URL as TAAFT returned it). */
  url?: string;
  /** TAAFT's outbound link to the tool's own site. */
  websiteUrl?: string;
  pricingModel?: string;
}

export interface FinderResult {
  source: 'theresanaiforthat.com';
  query: string;
  kind: FinderKind;
  cached: boolean;
  items: FinderItem[];
}

export class FinderError extends Error {
  constructor(message: string, readonly code: string, readonly statusCode: number, readonly retryAfterSec?: number) {
    super(message);
    this.name = 'FinderError';
  }
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean; status: number; headers: { get(name: string): string | null }; text(): Promise<string>;
}>;

export interface FinderSettings {
  enabled: boolean;
  url: string;
  maxPerMinute: number;
  dailyBudget: number;
  cacheTtlMs: number;
  timeoutMs: number;
}

const int = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fallback;
};

export function finderSettingsFromEnv(env: NodeJS.ProcessEnv = process.env): FinderSettings {
  return {
    enabled: env.AI_TOOL_FINDER_ENABLED === 'true',
    url: TAAFT_MCP_URL,
    // TAAFT allows 30/min and 100/day per IP: stay below with room for the MCP preset.
    maxPerMinute: int(env.TAAFT_MAX_PER_MINUTE, 20, 1, 30),
    dailyBudget: int(env.TAAFT_DAILY_BUDGET, 80, 1, 100),
    cacheTtlMs: int(env.TAAFT_CACHE_TTL_MS, 12 * 60 * 60 * 1000, 60 * 1000, 7 * 24 * 60 * 60 * 1000),
    timeoutMs: int(env.TAAFT_TIMEOUT_MS, 12000, 1000, 60000),
  };
}

const str = (v: unknown, max = 300): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const httpsUrl = (v: unknown): string | undefined => {
  const s = str(v, 500);
  return s && /^https:\/\/[^\s]+$/i.test(s) ? s : undefined;
};

/** Pull the JSON-RPC message out of a plain JSON or an SSE ("data: ...") body. */
export function parseRpcBody(body: string): any {
  const trimmed = body.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);
  const data = trimmed.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
  for (let i = data.length - 1; i >= 0; i -= 1) {
    try { const msg = JSON.parse(data[i]); if (msg && (msg.result || msg.error)) return msg; } catch { /* next */ }
  }
  throw new Error('no JSON-RPC message in response');
}

/** Map TAAFT's tool/model/mcp records to a small, stable shape. */
export function normalizeItems(kind: FinderKind, payload: any, limit: number): FinderItem[] {
  const list: any[] = Array.isArray(payload?.[kind]) ? payload[kind] : (kind === 'mcps' && Array.isArray(payload?.servers) ? payload.servers : []);
  const items: FinderItem[] = [];
  for (const raw of list) {
    const name = str(raw?.name, 120);
    const slug = str(raw?.slug, 160);
    if (!name || !slug) continue;
    items.push({
      name, slug, kind,
      task: str(raw?.task, 80),
      summary: str(raw?.tagline ?? raw?.short_description ?? raw?.description, 280),
      url: httpsUrl(raw?.url),
      websiteUrl: httpsUrl(raw?.website_url),
      pricingModel: str(raw?.pricing_model, 30),
    });
    if (items.length >= limit) break;
  }
  return items;
}

export class TaaftClient {
  private readonly cache = new Map<string, { at: number; items: FinderItem[] }>();
  private minuteStart = 0;
  private minuteCount = 0;
  private day = '';
  private dayCount = 0;
  private blockedUntil = 0;
  private nextId = 1;

  constructor(readonly settings: FinderSettings = finderSettingsFromEnv(), private readonly fetchImpl?: FetchLike, private readonly now: () => number = Date.now) {}

  get enabled(): boolean { return this.settings.enabled; }

  usage(): { minute: number; day: number; dailyBudget: number; maxPerMinute: number } {
    return { minute: this.minuteCount, day: this.dayCount, dailyBudget: this.settings.dailyBudget, maxPerMinute: this.settings.maxPerMinute };
  }

  private take(): void {
    const t = this.now();
    if (t < this.blockedUntil) {
      throw new FinderError('The AI tool catalogue asked us to slow down; try again shortly', 'FINDER_RATE_LIMITED', 429, Math.ceil((this.blockedUntil - t) / 1000));
    }
    const day = new Date(t).toISOString().slice(0, 10);
    if (day !== this.day) { this.day = day; this.dayCount = 0; }
    if (t - this.minuteStart >= 60000) { this.minuteStart = t; this.minuteCount = 0; }
    if (this.dayCount >= this.settings.dailyBudget) {
      const midnight = Date.parse(`${day}T00:00:00Z`) + 86400000;
      throw new FinderError('Daily AI tool search budget used; it resets at 00:00 UTC', 'FINDER_DAILY_BUDGET', 429, Math.ceil((midnight - t) / 1000));
    }
    if (this.minuteCount >= this.settings.maxPerMinute) {
      throw new FinderError('Too many AI tool searches this minute', 'FINDER_RATE_LIMITED', 429, Math.max(1, Math.ceil((this.minuteStart + 60000 - t) / 1000)));
    }
    this.minuteCount += 1;
    this.dayCount += 1;
  }

  private async callTool(name: string, args: Record<string, unknown>): Promise<any> {
    this.take();
    const doFetch: FetchLike = this.fetchImpl || ((url, init) => fetch(url, init) as any);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.settings.timeoutMs);
    let status = 0;
    try {
      const response = await doFetch(this.settings.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'MCP-Protocol-Version': '2025-06-18',
          'User-Agent': 'SINA-AI-STUDIO/1.0 (+ai-tool-finder)',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method: 'tools/call', params: { name, arguments: args } }),
        signal: controller.signal,
      });
      status = response.status;
      if (status === 429) {
        const retry = Math.max(1, Math.min(86400, Number(response.headers.get('retry-after')) || 60));
        this.blockedUntil = this.now() + retry * 1000;
        throw new FinderError('The AI tool catalogue rate limit was reached', 'FINDER_RATE_LIMITED', 429, retry);
      }
      if (!response.ok) throw new FinderError(`AI tool catalogue answered HTTP ${status}`, 'FINDER_UPSTREAM', 502);
      const message = parseRpcBody(await response.text());
      if (message?.error) throw new FinderError('AI tool catalogue refused the search', 'FINDER_UPSTREAM', 502);
      const result = message?.result;
      const text = Array.isArray(result?.content) ? result.content.find((c: any) => c?.type === 'text')?.text : undefined;
      if (result?.isError) throw new FinderError('AI tool catalogue could not run the search', 'FINDER_UPSTREAM', 502);
      if (result?.structuredContent && typeof result.structuredContent === 'object') return result.structuredContent;
      return typeof text === 'string' ? JSON.parse(text) : {};
    } catch (error) {
      if (error instanceof FinderError) throw error;
      const aborted = (error as Error)?.name === 'AbortError';
      logger.warn(`[AiToolFinder] ${name} failed (${aborted ? 'timeout' : 'error'}) status=${status}`);
      throw new FinderError(aborted ? 'AI tool catalogue timed out' : 'AI tool catalogue is unreachable', aborted ? 'FINDER_TIMEOUT' : 'FINDER_UPSTREAM', aborted ? 504 : 502);
    } finally {
      clearTimeout(timer);
    }
  }

  async find(query: FinderQuery): Promise<FinderResult> {
    if (!this.enabled) throw new FinderError('AI tool finder is off (AI_TOOL_FINDER_ENABLED=true turns it on)', 'AI_TOOL_FINDER_DISABLED', 503);
    const task = String(query.task || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (task.length < 2) throw new FinderError('Describe the task in a few words', 'INVALID_INPUT', 400);
    const kind: FinderKind = query.kind === 'models' || query.kind === 'mcps' ? query.kind : 'tools';
    const limit = Math.max(1, Math.min(20, Math.floor(Number(query.limit) || 8)));
    const type = kind === 'tools' && query.type && (TOOL_TYPES as readonly string[]).includes(query.type) ? query.type : undefined;
    const key = JSON.stringify([kind, task.toLowerCase(), type || '', limit]);
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < this.settings.cacheTtlMs) return { source: 'theresanaiforthat.com', query: task, kind, cached: true, items: hit.items };

    const tool = kind === 'models' ? 'search_models' : kind === 'mcps' ? 'search_mcps' : 'search_tools';
    const args: Record<string, unknown> = { query: task, limit };
    if (type) args.type = type;
    const payload = await this.callTool(tool, args);
    const items = normalizeItems(kind, payload, limit);
    if (this.cache.size >= 300) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(key, { at: this.now(), items });
    return { source: 'theresanaiforthat.com', query: task, kind, cached: false, items };
  }
}

let shared: TaaftClient | null = null;
export function getAiToolFinder(): TaaftClient {
  if (!shared) shared = new TaaftClient();
  return shared;
}
/** Test hook. */
export function resetAiToolFinder(next: TaaftClient | null = null): void { shared = next; }
