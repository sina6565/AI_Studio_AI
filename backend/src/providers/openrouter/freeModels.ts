/**
 * Live list of OpenRouter's free model variants, read from the public models API
 * (https://openrouter.ai/api/v1/models, no key needed). A model counts as free
 * only when its id ends in ":free" AND every listed price is 0, so a model that
 * stops being free drops out on the next read. Results are cached for 6 hours.
 *
 * Used when OPENROUTER_FREE_MODEL_AUTO=true: if the configured free model is no
 * longer listed, SINA switches to a listed one (tool-capable first) instead of
 * failing every request with "no endpoints".
 */
export interface OpenRouterFreeModel { id: string; tools: boolean; contextLength?: number }

type FetchLike = typeof fetch;
const CACHE_MS = 6 * 60 * 60 * 1000;
let cache: { at: number; models: OpenRouterFreeModel[] } | null = null;

export function parseFreeModels(data: unknown): OpenRouterFreeModel[] {
  const rows = Array.isArray((data as any)?.data) ? (data as any).data : [];
  return rows
    .filter((m: any) => typeof m?.id === 'string' && /^[a-z0-9._~-]+\/[a-z0-9._:-]+:free$/i.test(m.id))
    .filter((m: any) => {
      const prices = Object.values(m.pricing || {});
      return prices.length > 0 && prices.every((p) => Number(p) === 0);
    })
    .map((m: any) => ({
      id: m.id,
      tools: Array.isArray(m.supported_parameters) && m.supported_parameters.includes('tools'),
      ...(Number.isFinite(Number(m.context_length)) ? { contextLength: Number(m.context_length) } : {}),
    }));
}

export async function listOpenRouterFreeModels(fetchImpl: FetchLike = fetch, timeoutMs = 8000, now = Date.now()): Promise<OpenRouterFreeModel[]> {
  if (cache && now - cache.at < CACHE_MS) return cache.models;
  const response = await fetchImpl('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw Object.assign(new Error(`OpenRouter models API answered HTTP ${response.status}`), { statusCode: response.status });
  const models = parseFreeModels(await response.json());
  cache = { at: now, models };
  return models;
}

/** Keep the configured model when it is still free and listed; otherwise the best listed one (tools first). */
export function pickFreeModel(configured: string, models: OpenRouterFreeModel[]): string | undefined {
  if (models.some((m) => m.id === configured)) return configured;
  const ranked = [...models].sort((a, b) => Number(b.tools) - Number(a.tools) || (b.contextLength || 0) - (a.contextLength || 0));
  return ranked[0]?.id;
}

export function resetOpenRouterFreeModelCache(): void { cache = null; }
