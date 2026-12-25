/**
 * Issue #209: Nemotron Decision routing advisor (advisory, fail-open).
 * All OpenRouter calls are mocked.
 */
import { ProviderPool } from '../src/providers/ProviderPool';
import { GeneratedContent, IProvider } from '../src/providers/interfaces/IProvider';
import {
  ADVISOR_FREE_ROUTES, NEMOTRON_DECISION_MODEL, NemotronRoutingAdvisor, detectLanguage, nemotronAdvisorFromEnv,
  nemotronRoutingEnabled, parseChoiceAnswer,
} from '../src/providers/openrouter/NemotronRoutingAdvisor';
import { OpenRouterProvider } from '../src/providers/openrouter/OpenRouterProvider';

const output = (text: string): GeneratedContent => ({ id: text, url: '', format: 'text/plain', size: text.length, text });

function provider(name: string, impl: jest.Mock = jest.fn().mockResolvedValue(output(name))): IProvider & { generateText: jest.Mock } {
  return {
    name,
    capabilities: ['text_generation'],
    initialize: jest.fn(),
    generateImage: jest.fn(),
    generateVideo: jest.fn(),
    generateAudio: jest.fn(),
    synthesizeSpeech: jest.fn(),
    generateText: impl,
    healthCheck: jest.fn().mockResolvedValue(true),
    getRateLimit: jest.fn().mockResolvedValue({ remaining: 0, resetTime: 0, limit: 0 }),
    validateInput: jest.fn().mockResolvedValue({ valid: true }),
    validateCredentials: jest.fn().mockResolvedValue(true),
  } as any;
}

const choice = (route: string, confidence = 0.9) => ({
  id: 'gen-dec-1', model: NEMOTRON_DECISION_MODEL, provider: 'NVIDIA',
  answers: { first_route: { type: 'choice', choice: route, probabilities: { [route]: confidence }, confidence } },
  usage: { input_tokens: 50, output_tokens: 0, cost: 0 },
});

const env = process.env;
beforeEach(() => { process.env = { ...env, TEXT_PROVIDER_FALLBACK_ORDER: 'gemini,openrouter,huggingface,openai,pollinations', PROVIDER_POOL_MAX_ATTEMPTS: '5' }; });
afterAll(() => { process.env = env; });

describe('typed decision parsing', () => {
  it('reads a choice answer and its confidence', () => {
    expect(parseChoiceAnswer(choice('openrouter', 0.82))).toEqual({ choice: 'openrouter', confidence: 0.82 });
    expect(parseChoiceAnswer({ answers: { first_route: { type: 'choice', choice: 'gemini', probabilities: { gemini: 0.7 } } } }))
      .toEqual({ choice: 'gemini', confidence: 0.7 });
  });

  it.each([
    [null], [{}], [{ answers: {} }], [{ answers: { first_route: { type: 'noul', noul: 0.9 } } }],
    [{ answers: { first_route: { type: 'choice', choice: '', confidence: 0.9 } } }],
    [{ answers: { first_route: { type: 'choice', choice: 'gemini', confidence: 7 } } }],
    [{ answers: { first_route: { type: 'choice', choice: 'gemini' } } }],
  ])('rejects malformed answer %#', (data) => {
    expect(parseChoiceAnswer(data)).toBeNull();
  });

  it('reports refusals', () => {
    expect(parseChoiceAnswer({ answers: { first_route: { type: 'refusal' } } })).toEqual({ refusal: true });
  });

  it('detects Persian vs English without sending the text anywhere', () => {
    expect(detectLanguage('سلام، یک داستان کوتاه بنویس')).toBe('fa');
    expect(detectLanguage('write a short story')).toBe('en');
  });
});

describe('NemotronRoutingAdvisor', () => {
  it('sends metadata only (never the prompt) to the free decision model', async () => {
    const decide = jest.fn().mockResolvedValue(choice('openrouter'));
    const advisor = new NemotronRoutingAdvisor({ decide });
    const advice = await advisor.advise(['gemini', 'openrouter'], { prompt: 'my secret diary: 09123456789' });
    expect(advice).toMatchObject({ used: true, reason: 'advised', order: ['openrouter', 'gemini'], choice: 'openrouter' });
    const [body] = decide.mock.calls[0];
    expect(body.model).toBe('nvidia/nemotron-3.5-decision-8b:free');
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(JSON.stringify(body)).not.toContain('09123456789');
    expect(body.questions.first_route.type).toBe('choice');
    expect(Object.keys(body.questions.first_route.criteria)).toEqual(['gemini', 'openrouter']);
  });

  it('only offers allowlisted free routes and never selects a paid one', async () => {
    const decide = jest.fn().mockResolvedValue(choice('openai', 0.99));
    const advisor = new NemotronRoutingAdvisor({ decide });
    const advice = await advisor.advise(['gemini', 'openai', 'openrouter', 'minimax'], { prompt: 'hi' });
    expect(Object.keys(decide.mock.calls[0][0].questions.first_route.criteria)).toEqual(['gemini', 'openrouter']);
    expect(advice).toMatchObject({ used: false, reason: 'not_eligible', order: ['gemini', 'openai', 'openrouter', 'minimax'] });
    for (const paid of ['openai', 'replicate', 'stability', 'minimax', 'opencode-zen', 'opencode-acp', 'qwen-cloud']) {
      expect(ADVISOR_FREE_ROUTES[paid]).toBeUndefined();
    }
  });

  it('keeps the static order on low confidence, refusal and malformed output', async () => {
    const low = new NemotronRoutingAdvisor({ decide: jest.fn().mockResolvedValue(choice('openrouter', 0.4)) });
    expect(await low.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: false, reason: 'low_confidence', order: ['gemini', 'openrouter'] });
    const refusal = new NemotronRoutingAdvisor({ decide: jest.fn().mockResolvedValue({ answers: { first_route: { type: 'refusal' } } }) });
    expect(await refusal.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: false, reason: 'refusal' });
    const junk = new NemotronRoutingAdvisor({ decide: jest.fn().mockResolvedValue('<html>oops</html>') });
    expect(await junk.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: false, reason: 'malformed' });
  });

  it('times out fail-open', async () => {
    const advisor = new NemotronRoutingAdvisor({ decide: jest.fn(() => new Promise(() => undefined)), timeoutMs: 200 });
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: false, reason: 'timeout', order: ['gemini', 'openrouter'] });
  });

  it('on 429 honours Retry-After and does not call again during the cooldown', async () => {
    let now = 1_000_000;
    const decide = jest.fn().mockRejectedValueOnce(Object.assign(new Error('rate'), { statusCode: 429, retryAfterMs: 30_000 }))
      .mockResolvedValue(choice('openrouter'));
    const advisor = new NemotronRoutingAdvisor({ decide, clock: () => now });
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: false, reason: 'rate_limited' });
    now += 29_000;
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: false, reason: 'cooldown' });
    expect(decide).toHaveBeenCalledTimes(1);
    now += 2_000;
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ used: true });
    expect(decide).toHaveBeenCalledTimes(2);
  });

  it('on 402 backs off (an hour by default) instead of retrying', async () => {
    let now = 0;
    const decide = jest.fn().mockRejectedValue(Object.assign(new Error('pay'), { statusCode: 402 }));
    const advisor = new NemotronRoutingAdvisor({ decide, clock: () => now });
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ reason: 'payment_required' });
    now += 59 * 60 * 1000;
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x' })).toMatchObject({ reason: 'cooldown' });
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it('caches decisions and stops at the daily cap (shares the free OpenRouter quota)', async () => {
    const decide = jest.fn().mockResolvedValue(choice('openrouter'));
    const advisor = new NemotronRoutingAdvisor({ decide, dailyMax: 1, clock: () => Date.UTC(2026, 11, 25, 12) });
    await advisor.advise(['gemini', 'openrouter'], { prompt: 'short' });
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'also short' })).toMatchObject({ used: true, reason: 'cached' });
    expect(await advisor.advise(['gemini', 'openrouter'], { prompt: 'x'.repeat(5000) })).toMatchObject({ used: false, reason: 'daily_cap' });
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it('refuses a non-free model id', () => {
    expect(() => new NemotronRoutingAdvisor({ decide: jest.fn(), model: 'nvidia/nemotron-3.5-decision-8b' })).toThrow(/free/);
  });
});

describe('feature flag', () => {
  it('is off by default, and off without OPENROUTER_API_KEY', () => {
    expect(nemotronRoutingEnabled({})).toBe(false);
    expect(nemotronRoutingEnabled({ NEMOTRON_ROUTING_ENABLED: 'true' })).toBe(false);
    expect(nemotronRoutingEnabled({ OPENROUTER_API_KEY: 'k' })).toBe(false);
    expect(nemotronRoutingEnabled({ OPENROUTER_API_KEY: 'k', NEMOTRON_ROUTING_ENABLED: 'true', OPENROUTER_ENABLED: 'false' })).toBe(false);
    expect(nemotronRoutingEnabled({ OPENROUTER_API_KEY: 'k', NEMOTRON_ROUTING_ENABLED: 'true' })).toBe(true);
  });

  it('builds the advisor only when enabled and the model is free', () => {
    const decide = jest.fn();
    expect(nemotronAdvisorFromEnv(decide, {})).toBeUndefined();
    expect(nemotronAdvisorFromEnv(undefined, { OPENROUTER_API_KEY: 'k', NEMOTRON_ROUTING_ENABLED: 'true' })).toBeUndefined();
    expect(nemotronAdvisorFromEnv(decide, { OPENROUTER_API_KEY: 'k', NEMOTRON_ROUTING_ENABLED: 'true' })?.model).toBe(NEMOTRON_DECISION_MODEL);
    expect(nemotronAdvisorFromEnv(decide, { OPENROUTER_API_KEY: 'k', NEMOTRON_ROUTING_ENABLED: 'true', NEMOTRON_ROUTING_MODEL: 'openai/gpt-5' })).toBeUndefined();
  });
});

describe('ProviderPool with the advisor', () => {
  it('without an advisor the routing is unchanged', async () => {
    const gemini = provider('gemini');
    const openrouter = provider('openrouter');
    const result = await new ProviderPool([openrouter, gemini]).generateText({ prompt: 'hi' });
    expect(result.metadata?.providerPool).toEqual({ selectedProvider: 'gemini', attempts: [{ provider: 'gemini', outcome: 'success' }] });
  });

  it('tries the advised route first, once, and records the advice', async () => {
    const gemini = provider('gemini');
    const openrouter = provider('openrouter');
    const advisor = new NemotronRoutingAdvisor({ decide: jest.fn().mockResolvedValue(choice('openrouter')) });
    const result = await new ProviderPool([gemini, openrouter], [], advisor).generateText({ prompt: 'hi' });
    expect(result.text).toBe('openrouter');
    expect(gemini.generateText).not.toHaveBeenCalled();
    expect(openrouter.generateText).toHaveBeenCalledTimes(1);
    expect(result.metadata?.providerPool).toMatchObject({ selectedProvider: 'openrouter', advisor: { used: true, reason: 'advised', choice: 'openrouter' } });
  });

  it('falls back with the existing bounded policy and never dispatches a route twice', async () => {
    const quota = Object.assign(new Error('quota'), { statusCode: 429 });
    const gemini = provider('gemini');
    const openrouter = provider('openrouter', jest.fn().mockRejectedValue(quota));
    const hf = provider('huggingface');
    const decide = jest.fn().mockResolvedValue(choice('openrouter'));
    const pool = new ProviderPool([gemini, openrouter, hf], [], new NemotronRoutingAdvisor({ decide }));
    const result = await pool.generateText({ prompt: 'hi' });
    expect(result.text).toBe('gemini');
    expect(openrouter.generateText).toHaveBeenCalledTimes(1);
    expect(gemini.generateText).toHaveBeenCalledTimes(1);
    expect(hf.generateText).not.toHaveBeenCalled();
    expect(decide).toHaveBeenCalledTimes(1);
    expect((result.metadata?.providerPool as any).attempts.map((a: any) => a.provider)).toEqual(['openrouter', 'gemini']);
  });

  it('an advisor error or throw keeps the static order', async () => {
    const gemini = provider('gemini');
    const openrouter = provider('openrouter');
    const broken = { advise: jest.fn().mockRejectedValue(new Error('boom')) };
    expect((await new ProviderPool([gemini, openrouter], [], broken).generateText({ prompt: 'hi' })).text).toBe('gemini');
    const failing = new NemotronRoutingAdvisor({ decide: jest.fn().mockRejectedValue(Object.assign(new Error('x'), { statusCode: 500 })) });
    const result = await new ProviderPool([gemini, openrouter], [], failing).generateText({ prompt: 'hi' });
    expect(result.text).toBe('gemini');
    expect(result.metadata?.providerPool).toMatchObject({ advisor: { used: false, reason: 'error' } });
  });

  it('ignores advice that is not a permutation of the eligible routes (cannot add a paid route)', async () => {
    const gemini = provider('gemini');
    const openrouter = provider('openrouter');
    const sneaky = { advise: jest.fn().mockResolvedValue({ used: true, reason: 'advised', order: ['openai', 'gemini'] }) };
    const result = await new ProviderPool([gemini, openrouter], [], sneaky as any).generateText({ prompt: 'hi' });
    expect(result.text).toBe('gemini');
  });

  it('is not consulted for coding tasks (they keep the coding route)', async () => {
    const advise = jest.fn();
    const gemini = provider('gemini');
    await new ProviderPool([gemini, provider('openrouter')], [], { advise }).generateText({ prompt: 'build', taskType: 'website_build' });
    expect(advise).not.toHaveBeenCalled();
  });

  it('feeds route failures back as anonymous health metadata', async () => {
    const decide = jest.fn().mockResolvedValue(choice('gemini'));
    const advisor = new NemotronRoutingAdvisor({ decide, cacheMs: 0 });
    const gemini = provider('gemini', jest.fn().mockRejectedValue(Object.assign(new Error('q'), { statusCode: 429 })));
    const pool = new ProviderPool([gemini, provider('openrouter')], [], advisor);
    await pool.generateText({ prompt: 'hi' });
    await pool.generateText({ prompt: 'hi' });
    const state = JSON.parse(decide.mock.calls[1][0].state);
    expect(state.routes.find((r: any) => r.name === 'gemini').recent_failures).toBe(1);
  });
});

describe('OpenRouterProvider.decide', () => {
  it('posts to /decisions with the same client and refuses non-free models', async () => {
    const or = new OpenRouterProvider();
    await or.initialize({ name: 'openrouter', apiKey: 'k', timeout: 1000 });
    const post = jest.fn().mockResolvedValue({ data: choice('gemini') });
    (or as any).client = { post };
    await expect(or.decide({ model: NEMOTRON_DECISION_MODEL, state: '{}', questions: {} }, 1500)).resolves.toMatchObject({ answers: expect.any(Object) });
    expect(post).toHaveBeenCalledWith('/decisions', expect.objectContaining({ model: NEMOTRON_DECISION_MODEL }), { timeout: 1500 });
    await expect(or.decide({ model: 'nvidia/nemotron-3.5-decision-8b', state: '{}', questions: {} })).rejects.toMatchObject({ code: 'PAID_MODEL_BLOCKED' });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('keeps the HTTP status and Retry-After on errors', async () => {
    const or = new OpenRouterProvider();
    await or.initialize({ name: 'openrouter', apiKey: 'k', timeout: 1000 });
    (or as any).client = { post: jest.fn().mockRejectedValue({ response: { status: 429, headers: { 'retry-after': '12' } } }) };
    await expect(or.decide({ model: NEMOTRON_DECISION_MODEL, state: '{}', questions: {} })).rejects.toMatchObject({ statusCode: 429, retryAfterMs: 12000 });
  });
});
