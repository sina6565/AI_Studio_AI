import logger from '../utils/logger';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, TextGenParams, GeneratedContent, RateLimitStatus, ValidationResult, ToolChatParams, ToolChatResult,
} from './interfaces/IProvider';
import { NvidiaNimProvider } from './nvidia/NvidiaNimProvider';
import { NvidiaNimModelPool } from './nvidia/NvidiaNimModelPool';
import { NVIDIA_NIM_MODELS } from './nvidia/NvidiaNimProvider';
import type { RoutingAdvice, TextRoutingAdvisor } from './openrouter/NemotronRoutingAdvisor';

export interface ProviderPoolAttempt {
  provider: string;
  outcome: 'success' | 'quota_exhausted' | 'rate_limited' | 'transient_error' | 'input_too_large';
  statusCode?: number;
}

/** Job types whose planning / code generation use the coding route. */
export const CODING_TASK_TYPES = ['website_build', 'game_build'];
/**
 * Coding route: MiniMax (paid, only exists when MINIMAX_ALLOW_PAID=true) →
 * QwenCloud Qwen4 free quota → HF Qwen4 (opt-in) → OpenRouter free coding model →
 * Gemini → then the default chain. Override with CODING_PROVIDER_ORDER.
 */
const CODING_ORDER = ['minimax', 'qwen-cloud', 'huggingface', 'openrouter', 'gemini'];
/** Providers used only for coding tasks; chat never reaches them. */
const CODING_ONLY_PROVIDERS = ['minimax', 'qwen-cloud'];

export function isCodingTask(params?: TextGenParams): boolean {
  return Boolean(params?.taskType && CODING_TASK_TYPES.includes(params.taskType)) &&
    process.env.CODING_ROUTE_ENABLED !== 'false';
}

/**
 * Native tool-calling route for agent loops (game builder agent): free routes
 * that support function calling, in this order. Override with
 * AGENT_TOOL_PROVIDER_ORDER. MiniMax is never used here (paid), whatever the env says.
 */
export const DEFAULT_AGENT_TOOL_ORDER = ['qwen-cloud', 'gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'huggingface'];
const NEVER_TOOL_PROVIDERS = ['minimax'];

/**
 * Default text order (2026-12-25): the keyed free routes first (Gemini free tier, then
 * OpenRouter :free and Hugging Face), keyless Pollinations near the end as the last-resort
 * route (owner decision 2026-12-07), AI Horde last. Routes without a key are not registered,
 * so a keyless install still answers through Pollinations. TEXT_PROVIDER_FALLBACK_ORDER overrides.
 */
const DEFAULT_ORDER = ['gemini', 'nvidia-nim', 'openai', 'replicate', 'openrouter', 'huggingface', 'cloudflare-workers-ai', 'ollama', 'opencode-free', 'opencode-acp', 'opencode-zen', 'pollinations', 'ai-horde'];

function errorDetails(error: any): { statusCode: number; code: string } {
  const statusCode = Number(error?.statusCode || error?.response?.status || error?.status || 0);
  const code = String(
    error?.code ||
    error?.response?.data?.error?.status ||
    error?.response?.data?.error?.code ||
    '',
  ).toUpperCase();
  return { statusCode, code };
}

function isRetryable(error: any): boolean {
  const { statusCode, code } = errorDetails(error);
  if (statusCode === 429 || statusCode === 408 || statusCode >= 500) return true;
  return [
    'RESOURCE_EXHAUSTED', 'QUOTA_EXCEEDED', 'MODEL_RATE_LIMITED',
    'NVIDIA_NIM_POOL_EXHAUSTED', 'PROVIDER_POOL_EXHAUSTED',
    // A provider-specific size cap: another provider may still accept it.
    'PROVIDER_INPUT_TOO_LARGE',
    'ETIMEDOUT', 'ECONNABORTED', 'ECONNRESET', 'ECONNREFUSED',
    'EAI_AGAIN', 'ENOTFOUND', 'ENOENT', 'EPIPE', 'ERR_NETWORK',
  ].includes(code);
}

function classify(error: any): ProviderPoolAttempt['outcome'] {
  const { statusCode, code } = errorDetails(error);
  if (code === 'PROVIDER_INPUT_TOO_LARGE') return 'input_too_large';
  if (statusCode === 429 || [
    'RESOURCE_EXHAUSTED', 'QUOTA_EXCEEDED', 'MODEL_RATE_LIMITED',
    'NVIDIA_NIM_POOL_EXHAUSTED', 'PROVIDER_POOL_EXHAUSTED',
  ].includes(code)) return 'quota_exhausted';
  if (statusCode >= 500 || statusCode === 408 || [
    'ETIMEDOUT', 'ECONNABORTED', 'ECONNRESET', 'ECONNREFUSED',
    'EAI_AGAIN', 'ENOTFOUND', 'ERR_NETWORK',
  ].includes(code)) return 'transient_error';
  return 'rate_limited';
}

/** SINA's text Pool Provider: Gemini first, NVIDIA NIM next, then configured complementary routes. */
export class ProviderPool implements IProvider {
  readonly name = 'provider-pool';
  readonly capabilities = ['text_generation'];

  /**
   * @param providers text providers (chat + coding routes)
   * @param agentProviders providers used ONLY for native tool calls (e.g. Groq,
   *        which is kept out of chat), tried in AGENT_TOOL_PROVIDER_ORDER.
   * @param advisor optional fail-open routing advisor (issue #209) that may
   *        move one eligible free route to the front for chat/text tasks.
   */
  constructor(
    private readonly providers: readonly IProvider[] = [],
    private readonly agentProviders: readonly IProvider[] = [],
    private readonly advisor?: TextRoutingAdvisor,
  ) {}

  /**
   * Ask the advisor (if any) to reorder the eligible, request-suitable routes.
   * Any failure keeps the static order. Never adds or removes a route, so each
   * route still runs at most once per request.
   */
  private async advisedOrder(candidates: IProvider[], params: TextGenParams): Promise<{ order: IProvider[]; advice?: RoutingAdvice }> {
    if (!this.advisor || isCodingTask(params) || candidates.length < 2) return { order: candidates };
    const unsuitable = (provider: IProvider) => {
      try { return provider.supportsTextRequest?.(params) === false; } catch { return false; }
    };
    const head = candidates.filter((p) => !unsuitable(p));
    const tail = candidates.filter(unsuitable);
    let advice: RoutingAdvice;
    try {
      advice = await this.advisor.advise(head.map((p) => p.name), params);
    } catch {
      return { order: candidates };
    }
    const byName = new Map(head.map((p) => [p.name, p] as const));
    const reordered = (advice?.order || []).map((name) => byName.get(name)).filter((p): p is IProvider => !!p);
    const isPermutation = reordered.length === head.length && new Set(reordered).size === head.length;
    if (!advice?.used || !isPermutation) return { order: candidates, advice };
    return { order: [...reordered, ...tail], advice };
  }

  /** Providers that can do native tool calls, in agent order (no paid routes). */
  toolProviders(): IProvider[] {
    const order = (process.env.AGENT_TOOL_PROVIDER_ORDER || DEFAULT_AGENT_TOOL_ORDER.join(','))
      .split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const all = [...this.providers, ...this.agentProviders.filter((p) => !this.providers.includes(p))]
      .filter((p) => typeof p.chatWithTools === 'function' && !NEVER_TOOL_PROVIDERS.includes(p.name.toLowerCase()));
    const listed = order.map((name) => all.find((p) => p.name.toLowerCase() === name)).filter((p): p is IProvider => !!p);
    return [...new Set(listed)];
  }

  /**
   * Native function calling across the free tool-capable routes. Advances on
   * quota / transient errors and on TOOLS_UNSUPPORTED; throws
   * NO_TOOL_PROVIDERS when no route can do tools (caller uses JSON actions).
   */
  async chatWithTools(params: ToolChatParams): Promise<ToolChatResult> {
    const candidates = this.toolProviders();
    if (!candidates.length) {
      throw Object.assign(new Error('No configured provider supports native tool calls'), { statusCode: 503, code: 'NO_TOOL_PROVIDERS' });
    }
    const attempts: ProviderPoolAttempt[] = [];
    let lastError: unknown;
    let unsupported = 0;
    for (const provider of candidates) {
      const providerParams: ToolChatParams = { ...params, model: undefined };
      if (isCodingTask({ prompt: 'x', taskType: params.taskType }) && typeof (provider as any).codingModel === 'function') {
        const codingModel = (provider as any).codingModel();
        if (codingModel) providerParams.model = codingModel;
      }
      try {
        const result = await provider.chatWithTools!(providerParams);
        attempts.push({ provider: provider.name, outcome: 'success' });
        return { ...result, provider: result.provider || provider.name };
      } catch (error) {
        lastError = error;
        const unsupportedTools = errorDetails(error).code === 'TOOLS_UNSUPPORTED';
        if (!unsupportedTools && !isRetryable(error)) throw error;
        if (unsupportedTools) unsupported += 1;
        attempts.push({ provider: provider.name, outcome: unsupportedTools ? 'rate_limited' : classify(error) });
        logger.warn('[ProviderPool] Tool call advancing to next provider', { failedProvider: provider.name, reason: unsupportedTools ? 'tools_unsupported' : classify(error) });
      }
    }
    const allUnsupported = unsupported === candidates.length;
    const failure = new Error(allUnsupported ? 'No configured model supports native tool calls' : 'All tool-capable providers are exhausted or temporarily unavailable');
    Object.assign(failure, { code: allUnsupported ? 'TOOLS_UNSUPPORTED' : 'PROVIDER_POOL_EXHAUSTED', statusCode: allUnsupported ? 400 : 503, attempts, cause: lastError });
    throw failure;
  }

  async initialize(_config: ProviderConfig): Promise<void> {
    // Concrete adapters are initialized by ProviderRegistry.
  }

  private orderedProviders(params?: TextGenParams): IProvider[] {
    const configured = (process.env.TEXT_PROVIDER_FALLBACK_ORDER || DEFAULT_ORDER.join(','))
      .split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const rank = new Map<string, number>(configured.map((name, index) => [name, index] as const));
    const ranked = this.providers
      .filter((provider) => provider.capabilities.includes('text_generation') && typeof provider.generateText === 'function')
      .map((provider, index) => ({ provider, index }))
      .sort((a, b) => (rank.get(a.provider.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.provider.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
      .map(({ provider }) => provider);
    if (!isCodingTask(params)) {
      const chatRanked = ranked.filter((provider) => !CODING_ONLY_PROVIDERS.includes(provider.name.toLowerCase()));
      if (!params) return chatRanked;
      return this.suitableFirst(chatRanked, params);
    }
    const codingOrder = (process.env.CODING_PROVIDER_ORDER || CODING_ORDER.join(','))
      .split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const head: IProvider[] = [];
    for (const name of codingOrder) {
      const provider = ranked.find((p) => p.name.toLowerCase() === name);
      if (!provider || head.includes(provider)) continue;
      // A provider that names a dedicated coding model only leads when it has one
      // (HF without Qwen4 keeps its normal place in the chain).
      if (typeof (provider as any).codingModel === 'function' && !(provider as any).codingModel()) continue;
      head.push(provider);
    }
    return this.suitableFirst([...head, ...ranked.filter((p) => !head.includes(p))], params as TextGenParams);
  }

  private suitableFirst(ranked: IProvider[], params: TextGenParams): IProvider[] {
    // Providers that declare the request a poor fit (e.g. Pollinations for a
    // website-builder call needing >1,500 reply tokens) go last, keeping their
    // relative order, so keyless-only setups still reach them.
    const unsuitable = (provider: IProvider) => {
      try { return provider.supportsTextRequest?.(params) === false; } catch { return false; }
    };
    return [...ranked.filter((provider) => !unsuitable(provider)), ...ranked.filter(unsuitable)];
  }

  async generateText(params: TextGenParams): Promise<GeneratedContent> {
    if (!params || typeof params.prompt !== 'string' || !params.prompt.trim()) {
      throw Object.assign(new Error('A non-empty prompt is required'), { statusCode: 400, code: 'INVALID_INPUT' });
    }

    const staticOrder = this.orderedProviders(params);
    if (!staticOrder.length) {
      throw Object.assign(new Error('No configured text provider is available'), { statusCode: 503, code: 'NO_TEXT_PROVIDERS' });
    }
    const { order: candidates, advice } = await this.advisedOrder(staticOrder, params);
    const advisorMeta = advice ? { advisor: { used: advice.used, reason: advice.reason, ...(advice.choice ? { choice: advice.choice } : {}), ...(advice.confidence !== undefined ? { confidence: advice.confidence } : {}) } } : {};
    const configuredMax = Number(process.env.PROVIDER_POOL_MAX_ATTEMPTS || candidates.length);
    const maxAttempts = Number.isFinite(configuredMax) ? Math.max(1, Math.floor(configuredMax)) : candidates.length;
    const attempts: ProviderPoolAttempt[] = [];
    let lastError: unknown;

    for (const provider of candidates.slice(0, maxAttempts)) {
      const providerParams = { ...params };
      if (provider.name === 'gemini' && providerParams.model && !providerParams.model.startsWith('gemini-')) {
        providerParams.model = undefined;
      }
      // Coding tasks use each provider's dedicated (free) coding model when it has one.
      if (isCodingTask(params) && typeof (provider as any).codingModel === 'function') {
        const codingModel = (provider as any).codingModel();
        if (codingModel) providerParams.model = codingModel;
      }
      // Hosted OpenAI-compatible routes only take their own free model ids.
      if (['openrouter', 'huggingface', 'qwen-cloud', 'minimax'].includes(provider.name) && providerParams.model &&
          typeof (provider as any).isFreeModel === 'function' && !(provider as any).isFreeModel(providerParams.model)) {
        providerParams.model = undefined;
      }
      if (provider.name === 'nvidia-nim' && providerParams.model &&
          !(NVIDIA_NIM_MODELS as readonly string[]).includes(providerParams.model)) {
        providerParams.model = undefined;
      }

      try {
        const validation = await provider.validateInput('text_generation', providerParams);
        if (!validation.valid) {
          throw Object.assign(new Error(validation.errors?.join('; ') || 'Invalid text generation input'), {
            statusCode: 400, code: 'INVALID_INPUT',
          });
        }

        let output: GeneratedContent;
        if (provider instanceof NvidiaNimProvider) {
          const preferredModel = providerParams.model || provider.getDefaultModel();
          output = (await new NvidiaNimModelPool(provider).generateText({
            prompt: providerParams.prompt,
            systemInstruction: providerParams.systemInstruction,
            temperature: providerParams.temperature,
            maxOutputTokens: providerParams.maxOutputTokens,
            preferredModel,
          })).output;
        } else {
          output = await provider.generateText!(providerParams);
        }

        attempts.push({ provider: provider.name, outcome: 'success' });
        this.advisor?.record?.(provider.name, 'success');
        output.metadata = {
          ...(output.metadata || {}),
          providerPool: { selectedProvider: provider.name, attempts: [...attempts], ...advisorMeta },
        };
        return output;
      } catch (error) {
        lastError = error;
        if (!isRetryable(error)) throw error;
        attempts.push({
          provider: provider.name,
          outcome: classify(error),
          ...(errorDetails(error).statusCode ? { statusCode: errorDetails(error).statusCode } : {}),
        });
        this.advisor?.record?.(provider.name, attempts[attempts.length - 1].outcome);
        logger.warn('[ProviderPool] Advancing to next eligible text provider', {
          failedProvider: provider.name,
          outcome: attempts[attempts.length - 1].outcome,
        });
      }
    }

    const failure = new Error('All eligible text providers are exhausted or temporarily unavailable');
    (failure as any).code = 'PROVIDER_POOL_EXHAUSTED';
    (failure as any).attempts = attempts;
    (failure as any).cause = lastError;
    throw failure;
  }

  async healthCheck(): Promise<boolean> {
    const candidates = this.orderedProviders();
    const checks = await Promise.all(candidates.map(async (provider) => {
      try { return await provider.healthCheck(); } catch { return false; }
    }));
    return checks.some(Boolean);
  }

  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }

  async getRateLimit(): Promise<RateLimitStatus> {
    // Quotas are provider/model scoped; do not invent an aggregate quota number.
    return { remaining: 0, resetTime: 0, limit: 0 };
  }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'text_generation') return { valid: false, errors: ['Provider Pool supports text generation only'] };
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) {
      return { valid: false, errors: ['Prompt is required for text generation'] };
    }
    return { valid: true };
  }

  private unsupported(capability: string): never {
    throw new Error(`Provider Pool does not implement ${capability}; route to a capability-specific provider`);
  }
  async generateImage(_params: ImageGenParams): Promise<GeneratedContent> { return this.unsupported('image generation'); }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
  async synthesizeSpeech(_params: TTSParams): Promise<GeneratedContent> { return this.unsupported('text-to-speech'); }
}

export default ProviderPool;
