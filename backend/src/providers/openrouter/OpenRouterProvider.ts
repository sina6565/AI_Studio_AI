import { OpenAICompatibleTextProvider } from '../openaiCompatible/OpenAICompatibleTextProvider';

export const OPENROUTER_DEFAULT_FREE_MODEL = 'google/gemma-4-31b-it:free';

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

  protected extraHeaders(): Record<string, string> {
    // Optional attribution headers documented by OpenRouter; they identify SINA honestly.
    return {
      'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'https://github.com/sina6565/AI_Studio_AI',
      'X-Title': process.env.OPENROUTER_APP_NAME || 'SINA AI Studio',
    };
  }
}

export default OpenRouterProvider;
