import { OpenAICompatibleTextProvider } from '../openaiCompatible/OpenAICompatibleTextProvider';

export const HUGGINGFACE_DEFAULT_MODEL = 'meta-llama/Llama-3.1-8B-Instruct';

/** Small chat models allowed on the free monthly Inference Providers credits. */
export const HUGGINGFACE_DEFAULT_FREE_MODELS = [
  'meta-llama/Llama-3.1-8B-Instruct',
  'meta-llama/Llama-3.2-3B-Instruct',
  'google/gemma-3-4b-it',
  'google/gemma-3-12b-it',
];

/**
 * Qwen4-35B-A3B (Apache-2.0). Served on the HF router only by paid partner
 * providers (featherless-ai, primeintellect as of 2026-12-10) and HF free accounts
 * get no included credits, so it is OFF unless HUGGINGFACE_ALLOW_QWEN4=true (for
 * an account whose PRO/Team monthly credits should cover it).
 */
export const HUGGINGFACE_QWEN4_MODEL = 'Qwen/Qwen4-35B-A3B';

/**
 * Hugging Face Inference Providers router (OpenAI-compatible chat completions).
 * Free accounts get a small monthly credit and cannot be billed beyond it; when it
 * runs out HF answers 402, which is treated as quota exhaustion (Pool falls back).
 * Only allow-listed small models are called, and no bill-to / organization billing
 * header is ever sent. Override the allow-list with HUGGINGFACE_FREE_MODELS.
 */
export class HuggingFaceProvider extends OpenAICompatibleTextProvider {
  readonly name = 'huggingface';
  protected readonly label = 'Hugging Face';
  protected readonly defaultBaseUrl = 'https://router.huggingface.co/v1';
  protected readonly defaultModel = HUGGINGFACE_DEFAULT_MODEL;

  private allowList(): string[] {
    const configured = (process.env.HUGGINGFACE_FREE_MODELS || '')
      .split(',').map((m) => m.trim()).filter(Boolean);
    const base = configured.length ? configured : HUGGINGFACE_DEFAULT_FREE_MODELS;
    return process.env.HUGGINGFACE_ALLOW_QWEN4 === 'true' ? [...base, HUGGINGFACE_QWEN4_MODEL] : base;
  }

  /** Qwen4 for website/game code generation, only when explicitly allowed. */
  codingModel(): string | undefined {
    return process.env.HUGGINGFACE_ALLOW_QWEN4 === 'true' ? HUGGINGFACE_QWEN4_MODEL : undefined;
  }

  isFreeModel(model: string): boolean {
    const id = model.trim();
    // A ":provider" suffix pins a specific (possibly pricier) provider; strip it for the check.
    const base = id.replace(/:[a-z0-9-]+$/i, '');
    return this.allowList().some((allowed) => allowed.toLowerCase() === base.toLowerCase());
  }
}

export default HuggingFaceProvider;
