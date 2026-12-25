/**
 * Advisory, fail-open routing advisor for the text Provider Pool (issue #209).
 *
 * Asks OpenRouter's free decision model `nvidia/nemotron-3.5-decision-8b:free`
 * (Decisions API, `POST /api/v1/decisions`, typed `choice` answer) which of the
 * already-registered, already-eligible FREE text routes should be tried first.
 * The Pool then runs its normal bounded fallback on that order: each route is
 * tried at most once per request, so there is no duplicate fan-out.
 *
 * Fail-open: when the advisor is off, times out, errors, is rate-limited (429),
 * gets 402, returns a refusal / malformed / low-confidence answer, or names a
 * route that is not an eligible free route, the Pool keeps its static order.
 *
 * Limits honoured, never evaded: OpenRouter's free-model limits (20 req/min,
 * 50 req/day under 10 purchased credits; shared with the OpenRouter chat route)
 * are respected with a decision cache, a daily call cap, and a cooldown that
 * honours Retry-After / X-RateLimit-Reset. One key, no rotation, no retries.
 *
 * Privacy: the free endpoint is logged by NVIDIA ("do not upload personal
 * data"), so the request carries task METADATA only (task type, language,
 * size bucket, route names and their recent failure counts), never the prompt.
 */
import logger from '../../utils/logger';
import { TextGenParams } from '../interfaces/IProvider';

export const NEMOTRON_DECISION_MODEL = 'nvidia/nemotron-3.5-decision-8b:free';

/**
 * Text routes the advisor may promote. Only free routes; paid or paid-opt-in
 * adapters (openai, replicate, stability, minimax, opencode-zen, opencode-acp)
 * and coding-only routes (qwen-cloud) are never selectable.
 */
export const ADVISOR_FREE_ROUTES: Readonly<Record<string, string>> = {
  gemini: 'Google Gemini API free tier; general chat and text, multilingual.',
  'nvidia-nim': 'NVIDIA NIM hosted open models (free developer access); general chat and text.',
  openrouter: 'OpenRouter free (:free) open models; general chat and text.',
  huggingface: 'Hugging Face Inference Providers on free monthly credits; open models.',
  'cloudflare-workers-ai': 'Cloudflare Workers AI free daily allowance; small fast open models.',
  ollama: 'Self-hosted local open model; no external quota, speed depends on the host.',
  'opencode-free': 'OpenCode free models; general chat and coding help.',
  pollinations: 'Keyless Pollinations text; last-resort, short replies only.',
  'ai-horde': 'Community AI Horde volunteer workers; slow queue, last resort.',
};

export interface RoutingAdvice {
  /** Provider names in the order the Pool should try them. */
  order: string[];
  used: boolean;
  reason: 'advised' | 'disabled' | 'not_applicable' | 'cooldown' | 'daily_cap' | 'timeout' | 'error' | 'rate_limited'
    | 'payment_required' | 'malformed' | 'refusal' | 'low_confidence' | 'not_eligible' | 'cached';
  choice?: string;
  confidence?: number;
}

/** What the Pool needs from an advisor. */
export interface TextRoutingAdvisor {
  advise(candidates: string[], params: TextGenParams): Promise<RoutingAdvice>;
  /** Outcome feedback from the Pool (used only as anonymous route-health metadata). */
  record?(provider: string, outcome: string): void;
}

/** The single OpenRouter call the advisor makes (OpenRouterProvider.decide). */
export type DecideFn = (body: { model: string; state: unknown; questions: Record<string, unknown> }, timeoutMs?: number) => Promise<any>;

export interface NemotronAdvisorOptions {
  decide: DecideFn;
  model?: string;
  timeoutMs?: number;
  minConfidence?: number;
  cacheMs?: number;
  dailyMax?: number;
  /** Optional narrowing of ADVISOR_FREE_ROUTES (can never add a route). */
  allowed?: string[];
  clock?: () => number;
}

function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) ? n : fallback;
}

export function detectLanguage(text: string): 'fa' | 'en' | 'other' {
  const sample = text.slice(0, 2000);
  const persian = (sample.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (sample.match(/[A-Za-z]/g) || []).length;
  if (persian > latin) return 'fa';
  if (latin > 0) return 'en';
  return 'other';
}

function sizeBucket(chars: number): 'short' | 'medium' | 'long' {
  return chars < 500 ? 'short' : chars < 4000 ? 'medium' : 'long';
}

/** Typed parse of the Decisions answer. Returns null for anything unexpected. */
export function parseChoiceAnswer(data: unknown, key = 'first_route'): { choice: string; confidence: number } | { refusal: true } | null {
  const answer = (data as any)?.answers?.[key];
  if (!answer || typeof answer !== 'object') return null;
  if (answer.type === 'refusal') return { refusal: true };
  if (answer.type !== 'choice' || typeof answer.choice !== 'string' || !answer.choice) return null;
  const fromProbabilities = answer.probabilities && typeof answer.probabilities === 'object'
    ? Number(answer.probabilities[answer.choice]) : NaN;
  const confidence = Number.isFinite(Number(answer.confidence)) ? Number(answer.confidence) : fromProbabilities;
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return null;
  return { choice: answer.choice, confidence };
}

export class NemotronRoutingAdvisor implements TextRoutingAdvisor {
  private readonly decide: DecideFn;
  readonly model: string;
  private readonly timeoutMs: number;
  private readonly minConfidence: number;
  private readonly cacheMs: number;
  private readonly dailyMax: number;
  private readonly allowed: Set<string>;
  private readonly clock: () => number;

  private cache = new Map<string, { at: number; choice: string; confidence: number }>();
  private cooldownUntil = 0;
  private day = '';
  private callsToday = 0;
  private failures = new Map<string, number[]>();

  constructor(options: NemotronAdvisorOptions) {
    this.decide = options.decide;
    this.model = (options.model || NEMOTRON_DECISION_MODEL).trim();
    if (!/:free$/.test(this.model)) throw Object.assign(new Error(`Routing advisor model "${this.model}" is not a :free model`), { code: 'PAID_MODEL_BLOCKED' });
    this.timeoutMs = Math.max(200, options.timeoutMs ?? 2000);
    this.minConfidence = Math.min(1, Math.max(0, options.minConfidence ?? 0.6));
    this.cacheMs = Math.max(0, options.cacheMs ?? 10 * 60 * 1000);
    this.dailyMax = Math.max(0, options.dailyMax ?? 20);
    const allowList = (options.allowed || []).map((n) => n.trim().toLowerCase()).filter(Boolean);
    this.allowed = new Set(Object.keys(ADVISOR_FREE_ROUTES).filter((n) => !allowList.length || allowList.includes(n)));
    this.clock = options.clock || Date.now;
  }

  record(provider: string, outcome: string): void {
    if (outcome === 'success') return;
    const now = this.clock();
    const list = (this.failures.get(provider) || []).filter((t) => now - t < 10 * 60 * 1000);
    list.push(now);
    this.failures.set(provider, list.slice(-20));
  }

  private recentFailures(provider: string): number {
    const now = this.clock();
    return (this.failures.get(provider) || []).filter((t) => now - t < 10 * 60 * 1000).length;
  }

  private reorder(candidates: string[], choice: string): string[] {
    return [choice, ...candidates.filter((n) => n !== choice)];
  }

  async advise(candidates: string[], params: TextGenParams): Promise<RoutingAdvice> {
    const keep = (reason: RoutingAdvice['reason'], extra: Partial<RoutingAdvice> = {}): RoutingAdvice => ({ order: candidates, used: false, reason, ...extra });
    const eligible = candidates.filter((n) => this.allowed.has(n.toLowerCase()));
    if (eligible.length < 2) return keep('not_applicable');

    const now = this.clock();
    if (now < this.cooldownUntil) return keep('cooldown');

    const task = {
      task_type: params.taskType || 'chat',
      language: detectLanguage(`${params.systemInstruction || ''} ${params.prompt || ''}`),
      prompt_size: sizeBucket((params.prompt || '').length),
      long_reply: Number(params.maxOutputTokens || 0) > 1500,
    };
    const routes = eligible.map((name, rank) => ({ name, static_rank: rank + 1, recent_failures: this.recentFailures(name) }));
    const signature = JSON.stringify({ task, routes });
    const cached = this.cache.get(signature);
    if (cached && now - cached.at < this.cacheMs && eligible.includes(cached.choice)) {
      return { order: this.reorder(candidates, cached.choice), used: true, reason: 'cached', choice: cached.choice, confidence: cached.confidence };
    }

    const day = new Date(now).toISOString().slice(0, 10); // OpenRouter free limits reset at 00:00 UTC
    if (day !== this.day) { this.day = day; this.callsToday = 0; }
    if (this.callsToday >= this.dailyMax) return keep('daily_cap');
    this.callsToday += 1;

    const criteria = Object.fromEntries(eligible.map((n) => [n, ADVISOR_FREE_ROUTES[n.toLowerCase()]]));
    const body = {
      model: this.model,
      state: JSON.stringify({ task, routes }),
      questions: {
        first_route: {
          type: 'choice',
          instructions: 'The state is routing metadata for one text task in a creative AI studio (no user content). '
            + 'Choose the free route most likely to answer this task well on the first try. Prefer routes with no recent failures; '
            + 'keep the static rank when nothing points elsewhere.',
          criteria,
        },
      },
    };

    let data: unknown;
    let timer: NodeJS.Timeout | undefined;
    try {
      data = await Promise.race([
        this.decide(body, this.timeoutMs),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error('advisor timeout'), { code: 'ADVISOR_TIMEOUT' })), this.timeoutMs + 100);
        }),
      ]);
    } catch (error: any) {
      const status = Number(error?.statusCode || error?.response?.status || 0);
      if (status === 429 || status === 402) {
        // Back off: honour Retry-After / X-RateLimit-Reset, never retry around the limit.
        const wait = Number(error?.retryAfterMs) > 0 ? Number(error.retryAfterMs) : status === 402 ? 60 * 60 * 1000 : 10 * 60 * 1000;
        this.cooldownUntil = this.clock() + wait;
        logger.warn('[RoutingAdvisor] Decisions API limited; static order until cooldown ends', { status, cooldownMs: wait });
        return keep(status === 429 ? 'rate_limited' : 'payment_required');
      }
      const timedOut = error?.code === 'ADVISOR_TIMEOUT' || error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT';
      logger.warn('[RoutingAdvisor] Advisor unavailable; static order', { reason: timedOut ? 'timeout' : 'error', status: status || undefined });
      return keep(timedOut ? 'timeout' : 'error');
    } finally {
      if (timer) clearTimeout(timer);
    }

    const parsed = parseChoiceAnswer(data);
    if (!parsed) return keep('malformed');
    if ('refusal' in parsed) return keep('refusal');
    if (!eligible.includes(parsed.choice)) return keep('not_eligible', { choice: parsed.choice, confidence: parsed.confidence });
    if (parsed.confidence < this.minConfidence) return keep('low_confidence', { choice: parsed.choice, confidence: parsed.confidence });
    this.cache.set(signature, { at: now, choice: parsed.choice, confidence: parsed.confidence });
    if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value as string);
    return { order: this.reorder(candidates, parsed.choice), used: true, reason: 'advised', choice: parsed.choice, confidence: parsed.confidence };
  }
}

/** Feature flag: on only with NEMOTRON_ROUTING_ENABLED=true AND an OpenRouter key. */
export function nemotronRoutingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEMOTRON_ROUTING_ENABLED === 'true' && Boolean(String(env.OPENROUTER_API_KEY || '').trim()) && env.OPENROUTER_ENABLED !== 'false';
}

/** Advisor from env around an OpenRouter `decide` function, or undefined when the flag is off / the model is not free. */
export function nemotronAdvisorFromEnv(decide: DecideFn | undefined, env: NodeJS.ProcessEnv = process.env): NemotronRoutingAdvisor | undefined {
  if (!decide || !nemotronRoutingEnabled(env)) return undefined;
  try {
    return new NemotronRoutingAdvisor({
      decide,
      model: env.NEMOTRON_ROUTING_MODEL || NEMOTRON_DECISION_MODEL,
      timeoutMs: num(env.NEMOTRON_ROUTING_TIMEOUT_MS, 2000),
      minConfidence: num(env.NEMOTRON_ROUTING_MIN_CONFIDENCE, 0.6),
      cacheMs: num(env.NEMOTRON_ROUTING_CACHE_MS, 10 * 60 * 1000),
      dailyMax: num(env.NEMOTRON_ROUTING_DAILY_MAX, 20),
      allowed: env.NEMOTRON_ROUTING_ALLOWED ? env.NEMOTRON_ROUTING_ALLOWED.split(',') : undefined,
    });
  } catch (error) {
    logger.warn('[RoutingAdvisor] Disabled', { message: error instanceof Error ? error.message : 'Unknown error' });
    return undefined;
  }
}
