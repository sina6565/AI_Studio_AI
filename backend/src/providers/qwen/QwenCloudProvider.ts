import logger from '../../utils/logger';
import { TextGenParams } from '../interfaces/IProvider';
import { OpenAICompatibleTextProvider } from '../openaiCompatible/OpenAICompatibleTextProvider';

/** Qwen4-35B-A3B on QwenCloud / Alibaba Model Studio (Apache-2.0 open weights, released 2026-12-04). */
export const QWEN_DEFAULT_MODEL = 'qwen4-35b-a3b';
/** Models SINA may call on the new-user free quota (each model has its own ~1M-token grant). */
export const QWEN_DEFAULT_FREE_MODELS = [QWEN_DEFAULT_MODEL];
/** QwenCloud Singapore OpenAI-compatible endpoint (the only region with a free quota). */
export const QWEN_DEFAULT_BASE_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1';
/** Default pacing: ~30k tokens/day spends the 1M grant in about a month at most. */
export const QWEN_DEFAULT_DAILY_TOKEN_BUDGET = 30000;

/**
 * Only Singapore endpoints draw on the free quota; every other region bills from
 * the first token (QwenCloud "Free quota" docs, Model Studio "Free quota for new users").
 */
export function isSingaporeQwenEndpoint(url: string): boolean {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return host === 'ap-southeast-1.maas.qwencloudapi.com' ||
    host === 'dashscope-intl.aliyuncs.com' ||
    /^[a-z0-9-]+\.ap-southeast-1\.maas\.aliyuncs\.com$/.test(host);
}

/**
 * Replies that mean "the free quota is gone or this account would be billed":
 * Free-quota-only block (403 AllocationQuota.FreeTierOnly), arrears, exhausted
 * allocation, 402, and auth failures. These latch the provider off for the process.
 */
export function isQwenQuotaOrBillingError(status: number, code: string, message: string): boolean {
  if (status === 401 || status === 402 || status === 403) return true;
  const text = `${code} ${message}`;
  return /AllocationQuota|FreeTierOnly|Arrearage|insufficient[_ ]quota|quota (?:exceeded|exhausted)|billing|overdue|payment/i.test(text);
}

function utcDay(now = new Date()): string { return now.toISOString().slice(0, 10); }

/**
 * QwenCloud (Alibaba Model Studio international) text route — FREE QUOTA ONLY.
 *
 * Safety layers, in order:
 *  1. The registry only enables it when the owner confirms the console's
 *     "Free quota only" switch is on (QWEN_FREE_QUOTA_ONLY_CONFIRMED=true), so the
 *     platform itself returns 403 instead of billing once the grant is used.
 *  2. Only Singapore endpoints are accepted (other regions have no free quota).
 *  3. Only allow-listed model ids (default qwen4-35b-a3b) are ever sent.
 *  4. A per-UTC-day token budget (QWEN_DAILY_TOKEN_BUDGET) and an optional
 *     QWEN_FREE_QUOTA_EXPIRES date stop calls before the grant runs out.
 *  5. Any quota / billing / auth reply latches the provider off for this process.
 * Every stop is reported as a retryable quota error so the Pool falls back.
 */
export class QwenCloudProvider extends OpenAICompatibleTextProvider {
  readonly name = 'qwen-cloud';
  protected readonly label = 'QwenCloud';
  protected readonly defaultBaseUrl = QWEN_DEFAULT_BASE_URL;
  protected readonly defaultModel = QWEN_DEFAULT_MODEL;

  private usageDay = utcDay();
  private usedToday = 0;
  private disabledReason = '';
  private readonly now: () => Date;

  constructor(options: { now?: () => Date } = {}) {
    super();
    this.now = options.now || (() => new Date());
  }

  private allowList(): string[] {
    const configured = (process.env.QWEN_FREE_MODELS || '').split(',').map((m) => m.trim()).filter(Boolean);
    return configured.length ? configured : QWEN_DEFAULT_FREE_MODELS;
  }

  isFreeModel(model: string): boolean {
    const id = model.trim().toLowerCase();
    return this.allowList().some((allowed) => allowed.toLowerCase() === id);
  }

  codingModel(): string | undefined { return this.getDefaultModel() || undefined; }

  async initialize(config: Parameters<OpenAICompatibleTextProvider['initialize']>[0]): Promise<void> {
    const baseUrl = (config.apiUrl || this.defaultBaseUrl).trim();
    if (!isSingaporeQwenEndpoint(baseUrl)) {
      throw Object.assign(new Error('QwenCloud base URL must be a Singapore endpoint; other regions have no free quota'), {
        code: 'PAID_REGION_BLOCKED',
      });
    }
    await super.initialize({ ...config, apiUrl: baseUrl });
  }

  dailyBudget(): number {
    const value = Number(process.env.QWEN_DAILY_TOKEN_BUDGET);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : QWEN_DEFAULT_DAILY_TOKEN_BUDGET;
  }

  /** Tokens counted against today's (UTC) budget. */
  getUsedToday(): number { this.rollDay(); return this.usedToday; }
  isDisabled(): boolean { return Boolean(this.disabledReason); }

  private rollDay(): void {
    const today = utcDay(this.now());
    if (today !== this.usageDay) { this.usageDay = today; this.usedToday = 0; }
  }

  private stop(code: string, message: string): Error {
    return Object.assign(new Error(`QwenCloud skipped: ${message}`), { statusCode: 429, code: 'QUOTA_EXCEEDED', reason: code });
  }

  private estimateTokens(params: TextGenParams): number {
    const chars = (params.prompt?.length || 0) + (params.systemInstruction?.length || 0);
    return Math.ceil(chars / 3) + (params.maxOutputTokens ?? 2048);
  }

  protected beforeRequest(params: TextGenParams): void {
    if (process.env.QWEN_CLOUD_ENABLED === 'false') throw this.stop('KILL_SWITCH', 'QWEN_CLOUD_ENABLED=false');
    if (this.disabledReason) throw this.stop('LATCHED_OFF', this.disabledReason);
    const expires = process.env.QWEN_FREE_QUOTA_EXPIRES;
    if (expires) {
      const end = Date.parse(expires);
      if (Number.isFinite(end) && this.now().getTime() >= end) throw this.stop('FREE_QUOTA_EXPIRED', 'free quota validity date has passed');
    }
    this.rollDay();
    const budget = this.dailyBudget();
    if (this.usedToday + this.estimateTokens(params) > budget) {
      throw this.stop('DAILY_BUDGET_EXHAUSTED', `daily token budget reached (${this.usedToday}/${budget})`);
    }
  }

  protected afterResponse(usage: any, params: TextGenParams): void {
    this.rollDay();
    const total = Number(usage?.total_tokens);
    this.usedToday += Number.isFinite(total) && total > 0 ? total : this.estimateTokens(params);
  }

  protected extraBody(): Record<string, unknown> {
    // Thinking tokens are billed as output and would drain the free grant fast.
    return { enable_thinking: process.env.QWEN_ENABLE_THINKING === 'true' };
  }

  protected normalizeError(error: any): Error {
    const status = Number(error?.response?.status || error?.statusCode || 0);
    const data = error?.response?.data;
    const upstream = data?.error ?? data;
    const code = String(upstream?.code || data?.code || '');
    const message = String((typeof upstream === 'string' ? upstream : upstream?.message) || data?.message || '');
    if (status && isQwenQuotaOrBillingError(status, code, message)) {
      this.disabledReason = `upstream ${status}${code ? ` ${code}` : ''} (free quota used up, billing or auth problem)`;
      logger.warn('[QwenCloud] Disabled for this process after a quota/billing/auth reply', { status, code });
      return Object.assign(new Error(`QwenCloud request failed (HTTP ${status})${code ? `: ${code}` : ''}`), {
        statusCode: 429, code: 'QUOTA_EXCEEDED', upstreamStatus: status, reason: 'QUOTA_OR_BILLING',
      });
    }
    return super.normalizeError(error);
  }
}

export default QwenCloudProvider;
