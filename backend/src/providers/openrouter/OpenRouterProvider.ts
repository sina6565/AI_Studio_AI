import { OpenAICompatibleTextProvider } from '../openaiCompatible/OpenAICompatibleTextProvider';

export const OPENROUTER_DEFAULT_FREE_MODEL = 'google/gemma-4-31b-it:free';
/**
 * Free coding models verified on the OpenRouter models API on 2026-12-10 ($0 in/out,
 * live endpoint). baidu/ernie-5.5-flash-preview:free is NOT listed: its free route
 * has no endpoints since 2026-12-07. qwen/qwen4-35b-a3b has no :free variant (paid).
 */
export const OPENROUTER_FREE_CODING_MODELS = ['recursive/flint-v1.1:free'];

/**
 * OpenRouter text route, restricted to OpenRouter's free `:free` model variants.
 * Any id without the `:free` suffix (including the `openrouter/auto` router) is
 * blocked, so this adapter cannot spend account credits. Free-model limits come
 * back as 429 (or 402 when the account has no credits) and make the Pool fall back.
 */
export class OpenRouterProvider extends OpenAICompatibleTextProvider {
  readonly name = 'openrouter';
  protected readonly label = 'OpenRouter';
  protected readonly defaultBaseUrl = 'https://openrouter.ai/api/v1';
  protected readonly defaultModel = OPENROUTER_DEFAULT_FREE_MODEL;

  isFreeModel(model: string): boolean {
    return /^[a-z0-9._~-]+\/[a-z0-9._:-]+:free$/i.test(model.trim());
  }

  /** Free coding model for website/game builds (OPENROUTER_CODING_MODEL must be :free). */
  codingModel(): string | undefined {
    const configured = (process.env.OPENROUTER_CODING_MODEL || '').trim();
    if (configured) return this.isFreeModel(configured) ? configured : undefined;
    return OPENROUTER_FREE_CODING_MODELS[0];
  }

  /**
   * OpenRouter Decisions API (`POST /decisions`): typed answers (choice, noul,
   * score) instead of chat text. Same key, base URL and headers as the chat
   * route. Only `:free` model ids are allowed, so this cannot spend credits.
   * Errors keep their HTTP status (`statusCode`) and `retryAfterMs` from
   * Retry-After / X-RateLimit-Reset so callers can back off; nothing is retried here.
   */
  async decide(body: { model: string; state: unknown; questions: Record<string, unknown> }, timeoutMs?: number): Promise<any> {
    if (!this.client) throw Object.assign(new Error('OpenRouter is not initialized'), { code: 'NOT_INITIALIZED' });
    if (!this.isFreeModel(body.model)) {
      throw Object.assign(new Error(`OpenRouter decision model "${body.model}" is not a :free model; paid models are blocked`), { code: 'PAID_MODEL_BLOCKED' });
    }
    try {
      const response = await this.client.post('/decisions', body, timeoutMs ? { timeout: timeoutMs } : undefined);
      return response.data;
    } catch (error: any) {
      const statusCode = Number(error?.response?.status || 0);
      const headers = error?.response?.headers || {};
      const retryAfter = Number(headers['retry-after']);
      const resetAt = Number(headers['x-ratelimit-reset']);
      const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Number.isFinite(resetAt) && resetAt > Date.now() ? resetAt - Date.now() : undefined;
      throw Object.assign(new Error(`OpenRouter decisions failed${statusCode ? ` (HTTP ${statusCode})` : ''}`), {
        statusCode, code: error?.code || 'DECISIONS_FAILED', ...(retryAfterMs ? { retryAfterMs } : {}),
      });
    }
  }

  protected extraHeaders(): Record<string, string> {
    // Optional attribution headers documented by OpenRouter; they identify SINA honestly.
    return {
      'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'https://github.com/sina6565/AI_Studio_AI',
      'X-Title': process.env.OPENROUTER_APP_NAME || 'SINA AI Studio',
    };
  }
}

export default OpenRouterProvider;
