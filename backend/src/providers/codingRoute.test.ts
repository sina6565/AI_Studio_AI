import { QwenCloudProvider, QWEN_DEFAULT_MODEL, isSingaporeQwenEndpoint, isQwenQuotaOrBillingError } from './qwen/QwenCloudProvider';
import { MiniMaxProvider, MINIMAX_DEFAULT_MODEL } from './minimax/MiniMaxProvider';
import { OpenRouterProvider, OPENROUTER_FREE_CODING_MODELS } from './openrouter/OpenRouterProvider';
import { HuggingFaceProvider, HUGGINGFACE_QWEN4_MODEL } from './huggingface/HuggingFaceProvider';
import { ProviderPool } from './ProviderPool';
import { IProvider } from './interfaces/IProvider';

const FAKE_KEY = 'sk-test-not-a-real-key-qwen-0000000000';
const ENV_KEYS = [
  'QWEN_DAILY_TOKEN_BUDGET', 'QWEN_FREE_QUOTA_EXPIRES', 'QWEN_CLOUD_ENABLED', 'QWEN_ENABLE_THINKING', 'QWEN_FREE_MODELS',
  'HUGGINGFACE_ALLOW_QWEN4', 'HUGGINGFACE_FREE_MODELS', 'OPENROUTER_CODING_MODEL', 'CODING_PROVIDER_ORDER',
  'CODING_ROUTE_ENABLED', 'TEXT_PROVIDER_FALLBACK_ORDER', 'PROVIDER_POOL_MAX_ATTEMPTS', 'MINIMAX_MODELS',
];
const saved: Record<string, string | undefined> = {};
beforeEach(() => { for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; } });
afterEach(() => { for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const chat = (text: string, usage?: any) => ({ data: { model: 'm', usage, choices: [{ message: { content: text }, finish_reason: 'stop' }] } });
const httpError = (status: number, data: any = {}) => ({ response: { status, headers: {}, data } });

async function qwen(post: jest.Mock, now?: () => Date): Promise<QwenCloudProvider> {
  const provider = new QwenCloudProvider({ now });
  await provider.initialize({ name: 'qwen-cloud', apiKey: FAKE_KEY, timeout: 1000 });
  Object.assign((provider as any).client, { post });
  return provider;
}

function fake(name: string, behaviour: () => Promise<any>, coding?: string): IProvider & { calls: any[] } {
  const calls: any[] = [];
  return {
    name, capabilities: ['text_generation'], calls,
    initialize: async () => undefined,
    generateText: jest.fn(async (p: any) => { calls.push(p); return behaviour(); }),
    healthCheck: async () => true,
    validateCredentials: async () => true,
    getRateLimit: async () => ({ remaining: 0, resetTime: 0, limit: 0 }),
    validateInput: async () => ({ valid: true }),
    generateImage: jest.fn(), generateVideo: jest.fn(), generateAudio: jest.fn(), synthesizeSpeech: jest.fn(),
    ...(coding !== undefined ? { codingModel: () => coding || undefined } : {}),
  } as any;
}
const ok = (provider: string) => async () => ({ id: '1', url: '', format: 'text/plain', size: 2, text: 'ok', metadata: { provider } });
const quota = async () => { throw Object.assign(new Error('quota'), { statusCode: 429, code: 'QUOTA_EXCEEDED' }); };

describe('QwenCloudProvider (free quota only)', () => {
  it('only accepts Singapore endpoints', async () => {
    expect(isSingaporeQwenEndpoint('https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1')).toBe(true);
    expect(isSingaporeQwenEndpoint('https://dashscope-intl.aliyuncs.com/compatible-mode/v1')).toBe(true);
    expect(isSingaporeQwenEndpoint('https://ws123.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1')).toBe(true);
    expect(isSingaporeQwenEndpoint('https://dashscope-us.aliyuncs.com/compatible-mode/v1')).toBe(false);
    expect(isSingaporeQwenEndpoint('https://dashscope.aliyuncs.com/compatible-mode/v1')).toBe(false);
    const provider = new QwenCloudProvider();
    await expect(provider.initialize({ name: 'qwen-cloud', apiKey: FAKE_KEY, timeout: 1000, apiUrl: 'https://eu-central-1.maas.qwencloudapi.com/compatible-mode/v1' }))
      .rejects.toMatchObject({ code: 'PAID_REGION_BLOCKED' });
  });

  it('refuses models outside the free allow-list', async () => {
    const provider = new QwenCloudProvider();
    await expect(provider.initialize({ name: 'qwen-cloud', apiKey: FAKE_KEY, timeout: 1000, models: { text: 'qwen4-max' } }))
      .rejects.toMatchObject({ code: 'PAID_MODEL_BLOCKED' });
  });

  it('calls qwen4-35b-a3b with thinking off and counts usage', async () => {
    const post = jest.fn().mockResolvedValue(chat('<html></html>', { total_tokens: 1234 }));
    const provider = await qwen(post);
    const out = await provider.generateText({ prompt: 'build a site', maxOutputTokens: 100, model: 'qwen4-max' });
    expect(out.text).toBe('<html></html>');
    expect(post.mock.calls[0][1]).toMatchObject({ model: QWEN_DEFAULT_MODEL, enable_thinking: false, max_tokens: 100 });
    expect(provider.getUsedToday()).toBe(1234);
  });

  it('stops before the daily token budget is exceeded, and resets the next UTC day', async () => {
    process.env.QWEN_DAILY_TOKEN_BUDGET = '1000';
    let now = new Date('2026-12-10T10:00:00Z');
    const post = jest.fn().mockResolvedValue(chat('ok', { total_tokens: 900 }));
    const provider = await qwen(post, () => now);
    await provider.generateText({ prompt: 'a', maxOutputTokens: 50 });
    const err: any = await provider.generateText({ prompt: 'b', maxOutputTokens: 200 }).catch((e) => e);
    expect(err).toMatchObject({ statusCode: 429, code: 'QUOTA_EXCEEDED', reason: 'DAILY_BUDGET_EXHAUSTED' });
    expect(post).toHaveBeenCalledTimes(1);
    now = new Date('2026-12-11T00:01:00Z');
    await provider.generateText({ prompt: 'c', maxOutputTokens: 50 });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each([
    [403, { code: 'AllocationQuota.FreeTierOnly', message: 'free tier exhausted' }],
    [400, { code: 'Arrearage', message: 'Access denied, please make sure your account is in good standing.' }],
    [402, { error: { message: 'insufficient balance' } }],
    [401, { code: 'InvalidApiKey', message: 'Invalid API-key provided.' }],
  ])('latches off after a quota/billing reply (HTTP %s) and never calls again', async (status, data) => {
    const post = jest.fn().mockRejectedValue(httpError(status as number, data));
    const provider = await qwen(post);
    const first: any = await provider.generateText({ prompt: 'x', maxOutputTokens: 10 }).catch((e) => e);
    expect(first).toMatchObject({ statusCode: 429, code: 'QUOTA_EXCEEDED' });
    expect(JSON.stringify(first) + first.message).not.toContain(FAKE_KEY);
    const second: any = await provider.generateText({ prompt: 'x', maxOutputTokens: 10 }).catch((e) => e);
    expect(second).toMatchObject({ code: 'QUOTA_EXCEEDED', reason: 'LATCHED_OFF' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(provider.isDisabled()).toBe(true);
  });

  it('honors the kill switch and the free-quota expiry date', async () => {
    const post = jest.fn().mockResolvedValue(chat('ok'));
    const provider = await qwen(post, () => new Date('2027-03-10T00:00:00Z'));
    process.env.QWEN_CLOUD_ENABLED = 'false';
    await expect(provider.generateText({ prompt: 'x' })).rejects.toMatchObject({ reason: 'KILL_SWITCH' });
    delete process.env.QWEN_CLOUD_ENABLED;
    process.env.QWEN_FREE_QUOTA_EXPIRES = '2027-03-04';
    await expect(provider.generateText({ prompt: 'x' })).rejects.toMatchObject({ reason: 'FREE_QUOTA_EXPIRED' });
    expect(post).not.toHaveBeenCalled();
  });

  it('classifies plain throttling as temporary, not billing', () => {
    expect(isQwenQuotaOrBillingError(429, 'Throttling.RateQuota', 'Requests rate limit exceeded')).toBe(false);
    expect(isQwenQuotaOrBillingError(429, 'Throttling.AllocationQuota', 'Allocated quota exceeded')).toBe(true);
  });
});

describe('Free coding models on OpenRouter / Hugging Face', () => {
  it('OpenRouter coding model is the verified free Flint 1.1, and a paid override is ignored', async () => {
    const provider = new OpenRouterProvider();
    expect(OPENROUTER_FREE_CODING_MODELS).toEqual(['recursive/flint-v1.1:free']);
    expect(provider.codingModel()).toBe('recursive/flint-v1.1:free');
    process.env.OPENROUTER_CODING_MODEL = 'qwen/qwen4-35b-a3b';
    expect(provider.codingModel()).toBeUndefined();
    process.env.OPENROUTER_CODING_MODEL = 'baidu/ernie-5.5-flash-preview';
    expect(provider.codingModel()).toBeUndefined();
  });

  it('Hugging Face Qwen4 is off unless HUGGINGFACE_ALLOW_QWEN4=true', () => {
    const provider = new HuggingFaceProvider();
    expect(provider.isFreeModel(HUGGINGFACE_QWEN4_MODEL)).toBe(false);
    expect(provider.codingModel()).toBeUndefined();
    process.env.HUGGINGFACE_ALLOW_QWEN4 = 'true';
    expect(provider.isFreeModel(HUGGINGFACE_QWEN4_MODEL)).toBe(true);
    expect(provider.codingModel()).toBe(HUGGINGFACE_QWEN4_MODEL);
  });
});

describe('MiniMaxProvider (paid, opt-in)', () => {
  it('sends MiniMax-M4 with a reasoning effort and maps 401/403 to fallback', async () => {
    const provider = new MiniMaxProvider();
    await provider.initialize({ name: 'minimax', apiKey: FAKE_KEY, timeout: 1000 });
    const post = jest.fn().mockResolvedValueOnce(chat('ok')).mockRejectedValueOnce(httpError(403, { error: { message: 'no balance' } }));
    Object.assign((provider as any).client, { post });
    await provider.generateText({ prompt: 'x' });
    expect(post.mock.calls[0][1]).toMatchObject({ model: MINIMAX_DEFAULT_MODEL, reasoning_effort: 'medium' });
    await expect(provider.generateText({ prompt: 'x' })).rejects.toMatchObject({ statusCode: 429, code: 'QUOTA_EXCEEDED' });
  });
});

describe('ProviderPool coding route', () => {
  it('website_build: qwen-cloud first with qwen4-35b-a3b', async () => {
    const qwenP = fake('qwen-cloud', ok('qwen-cloud'), 'qwen4-35b-a3b');
    const gemini = fake('gemini', ok('gemini'));
    const polli = fake('pollinations', ok('pollinations'));
    const pool = new ProviderPool([polli, gemini, qwenP]);
    const out = await pool.generateText({ prompt: 'site', taskType: 'website_build' });
    expect(out.metadata?.providerPool.selectedProvider).toBe('qwen-cloud');
    expect(qwenP.calls[0].model).toBe('qwen4-35b-a3b');
  });

  it('game_build fallback: qwen quota → HF Qwen4 → OpenRouter Flint → Gemini → existing chain', async () => {
    const qwenP = fake('qwen-cloud', quota, 'qwen4-35b-a3b');
    const hf = fake('huggingface', quota, HUGGINGFACE_QWEN4_MODEL);
    const or = fake('openrouter', quota, 'recursive/flint-v1.1:free');
    const gemini = fake('gemini', quota);
    const polli = fake('pollinations', ok('pollinations'));
    const pool = new ProviderPool([polli, gemini, or, hf, qwenP]);
    const out = await pool.generateText({ prompt: 'game', taskType: 'game_build' });
    expect(out.metadata?.providerPool.attempts.map((a: any) => a.provider))
      .toEqual(['qwen-cloud', 'huggingface', 'openrouter', 'gemini', 'pollinations']);
    expect(hf.calls[0].model).toBe(HUGGINGFACE_QWEN4_MODEL);
    expect(or.calls[0].model).toBe('recursive/flint-v1.1:free');
  });

  it('HF without Qwen4 does not lead the coding route', async () => {
    const hf = fake('huggingface', ok('huggingface'), '');
    const or = fake('openrouter', ok('openrouter'), 'recursive/flint-v1.1:free');
    const pool = new ProviderPool([hf, or]);
    const out = await pool.generateText({ prompt: 'site', taskType: 'website_build' });
    expect(out.metadata?.providerPool.selectedProvider).toBe('openrouter');
  });

  it('MiniMax leads only when it is registered (paid opt-in)', async () => {
    const mm = fake('minimax', ok('minimax'), 'MiniMax-M4');
    const qwenP = fake('qwen-cloud', ok('qwen-cloud'), 'qwen4-35b-a3b');
    const withMm = await new ProviderPool([qwenP, mm]).generateText({ prompt: 'g', taskType: 'game_build' });
    expect(withMm.metadata?.providerPool.selectedProvider).toBe('minimax');
    const without = await new ProviderPool([qwenP]).generateText({ prompt: 'g', taskType: 'game_build' });
    expect(without.metadata?.providerPool.selectedProvider).toBe('qwen-cloud');
  });

  it('chat keeps the default order and never reaches qwen-cloud or minimax', async () => {
    const qwenP = fake('qwen-cloud', ok('qwen-cloud'), 'qwen4-35b-a3b');
    const mm = fake('minimax', ok('minimax'), 'MiniMax-M4');
    const gemini = fake('gemini', quota);
    const polli = fake('pollinations', quota);
    const pool = new ProviderPool([qwenP, mm, gemini, polli]);
    const err: any = await pool.generateText({ prompt: 'hello' }).catch((e) => e);
    expect(err.code).toBe('PROVIDER_POOL_EXHAUSTED');
    expect(err.attempts.map((a: any) => a.provider)).toEqual(['pollinations', 'gemini']);
    expect(qwenP.calls).toHaveLength(0);
    expect(mm.calls).toHaveLength(0);
  });

  it('CODING_ROUTE_ENABLED=false turns the coding route off', async () => {
    process.env.CODING_ROUTE_ENABLED = 'false';
    const qwenP = fake('qwen-cloud', ok('qwen-cloud'), 'qwen4-35b-a3b');
    const gemini = fake('gemini', ok('gemini'));
    const out = await new ProviderPool([qwenP, gemini]).generateText({ prompt: 's', taskType: 'website_build' });
    expect(out.metadata?.providerPool.selectedProvider).toBe('gemini');
  });
});
