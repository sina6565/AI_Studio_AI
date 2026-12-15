import { OpenAICompatibleTextProvider } from '../openaiCompatible/OpenAICompatibleTextProvider';

/** MiniMax M4 (released 2026-12-03). Weights not published yet; the API is PAID only. */
export const MINIMAX_DEFAULT_MODEL = 'MiniMax-M4';
export const MINIMAX_DEFAULT_MODELS = ['MiniMax-M4', 'MiniMax-M3.1-Flash', 'MiniMax-M3'];
/** MiniMax international platform, OpenAI-compatible endpoint. */
export const MINIMAX_DEFAULT_BASE_URL = 'https://api.minimax.io/v1';

/**
 * MiniMax platform text route — PAID ONLY (no free route exists as of 2026-12-10).
 * The registry never creates it unless MINIMAX_ALLOW_PAID=true (same pattern as
 * OpenCode Zen), so the default SINA setup can never spend money here. When it is
 * enabled it becomes the first choice for website_build / game_build only; chat
 * keeps the default order. Out-of-balance and auth replies fall back to the Pool.
 */
export class MiniMaxProvider extends OpenAICompatibleTextProvider {
  readonly name = 'minimax';
  protected readonly label = 'MiniMax';
  protected readonly defaultBaseUrl = MINIMAX_DEFAULT_BASE_URL;
  protected readonly defaultModel = MINIMAX_DEFAULT_MODEL;

  /** "Allowed" here means a known MiniMax text model; billing is gated by the registry. */
  isFreeModel(model: string): boolean {
    const configured = (process.env.MINIMAX_MODELS || '').split(',').map((m) => m.trim()).filter(Boolean);
    const allowed = configured.length ? configured : MINIMAX_DEFAULT_MODELS;
    return allowed.some((id) => id.toLowerCase() === model.trim().toLowerCase());
  }

  codingModel(): string | undefined { return this.getDefaultModel() || undefined; }

  protected extraBody(): Record<string, unknown> {
    // M4 always thinks (disabling it is HTTP 400); keep the depth modest to limit spend.
    return { reasoning_effort: process.env.MINIMAX_REASONING_EFFORT || 'medium' };
  }

  protected normalizeError(error: any): Error {
    const status = Number(error?.response?.status || error?.statusCode || 0);
    if (status === 401 || status === 403) {
      // Bad key / no balance on this paid route: let the free chain take over.
      return Object.assign(new Error(`MiniMax request failed (HTTP ${status})`), {
        statusCode: 429, code: 'QUOTA_EXCEEDED', upstreamStatus: status,
      });
    }
    return super.normalizeError(error);
  }
}

export default MiniMaxProvider;
