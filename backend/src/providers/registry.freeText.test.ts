describe('ProviderRegistry free text route wiring', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
    jest.resetModules();
  });

  const KEY_VARS = [
    'GOOGLE_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY', 'GEMINI_ENABLED', 'GEMINI_MODEL',
    'OPENROUTER_API_KEY', 'OPENROUTER_ENABLED', 'OPENROUTER_MODEL',
    'HF_TOKEN', 'HUGGINGFACE_API_KEY', 'HUGGING_FACE_TOKEN', 'HUGGINGFACEHUB_API_TOKEN', 'HUGGINGFACE_TOKEN',
    'HUGGINGFACE_ENABLED', 'HUGGINGFACE_MODEL', 'HUGGINGFACE_FREE_MODELS',
    'OPENCODE_API_KEY', 'OPENCODE_ZEN_API_KEY', 'OPENCODE_ZEN_ALLOW_PAID', 'OPENCODE_ZEN_MODEL',
    'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN',
    'QWEN_API_KEY', 'DASHSCOPE_API_KEY', 'QWEN_CLOUD_ENABLED', 'QWEN_FREE_QUOTA_ONLY_CONFIRMED', 'QWEN_BASE_URL', 'DASHSCOPE_BASE_URL', 'QWEN_MODEL',
    'MINIMAX_API_KEY', 'MINIMAX_ALLOW_PAID', 'MINIMAX_ENABLED', 'MINIMAX_MODEL',
  ];

  async function freshRegistry(env: Record<string, string>) {
    const base: Record<string, string | undefined> = { ...originalEnv };
    for (const name of KEY_VARS) delete base[name];
    process.env = {
      ...base, AGNES_ENABLED: 'false', GROQ_ENABLED: 'false', NVIDIA_NIM_ENABLED: 'false',
      OPENCODE_FREE_ENABLED: 'false', OPENCODE_ZEN_ENABLED: 'false', OPENCODE_ACP_ENABLED: 'false',
      POLLINATIONS_ENABLED: 'false', ...env,
    } as NodeJS.ProcessEnv;
    let registry: any;
    jest.isolateModules(() => {
      // Gemini validates its key against the live API at start-up; stub that call.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { GeminiProvider } = require('./gemini/GeminiProvider');
      jest.spyOn(GeminiProvider.prototype, 'validateCredentials').mockResolvedValue(true);
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      registry = require('./registry').default;
    });
    await registry.initializeAll();
    return registry;
  }

  it('enables nothing hosted when no keys are set', async () => {
    const registry = await freshRegistry({});
    for (const name of ['gemini', 'openrouter', 'huggingface', 'opencode-zen']) expect(registry.hasProvider(name)).toBe(false);
  });

  it('enables Gemini, OpenRouter and Hugging Face from any accepted key name', async () => {
    const registry = await freshRegistry({
      GOOGLE_GEMINI_API_KEY: 'AIzaTEST', OPENROUTER_API_KEY: 'or-test', HUGGING_FACE_TOKEN: 'hf_test',
    });
    expect(registry.hasProvider('gemini')).toBe(true);
    expect(registry.hasProvider('openrouter')).toBe(true);
    expect(registry.hasProvider('huggingface')).toBe(true);
    const pool = registry.getAvailableProviders().find((p: any) => p.name === 'provider-pool');
    expect(pool).toBeDefined();
  });

  it('honors an explicit *_ENABLED=false even when the key is set', async () => {
    const registry = await freshRegistry({
      GEMINI_API_KEY: 'AIzaTEST', GEMINI_ENABLED: 'false',
      OPENROUTER_API_KEY: 'or-test', OPENROUTER_ENABLED: 'false',
      HF_TOKEN: 'hf_test', HUGGINGFACE_ENABLED: 'false',
    });
    for (const name of ['gemini', 'openrouter', 'huggingface']) expect(registry.hasProvider(name)).toBe(false);
  });

  it('skips OpenRouter / Hugging Face when a paid model is configured', async () => {
    const registry = await freshRegistry({
      OPENROUTER_API_KEY: 'or-test', OPENROUTER_MODEL: 'openai/gpt-4o',
      HF_TOKEN: 'hf_test', HUGGINGFACE_MODEL: 'deepseek-ai/DeepSeek-R1',
    });
    expect(registry.hasProvider('openrouter')).toBe(false);
    expect(registry.hasProvider('huggingface')).toBe(false);
  });

  it('never enables OpenCode Zen without the explicit paid opt-in', async () => {
    const registry = await freshRegistry({ OPENCODE_ZEN_ENABLED: 'true', OPENCODE_API_KEY: 'oc_sk_test', OPENCODE_ZEN_MODEL: 'kimi-k3' });
    expect(registry.hasProvider('opencode-zen')).toBe(false);
  });

  it('enables QwenCloud only with the key AND the Free-quota-only confirmation', async () => {
    expect((await freshRegistry({ QWEN_API_KEY: 'sk-qwen-test' })).hasProvider('qwen-cloud')).toBe(false);
    expect((await freshRegistry({ DASHSCOPE_API_KEY: 'sk-qwen-test', QWEN_FREE_QUOTA_ONLY_CONFIRMED: 'true' })).hasProvider('qwen-cloud')).toBe(true);
    expect((await freshRegistry({ QWEN_API_KEY: 'sk-qwen-test', QWEN_FREE_QUOTA_ONLY_CONFIRMED: 'true', QWEN_CLOUD_ENABLED: 'false' })).hasProvider('qwen-cloud')).toBe(false);
  });

  it('refuses QwenCloud on a non-Singapore (paid-only) region', async () => {
    const registry = await freshRegistry({
      QWEN_API_KEY: 'sk-qwen-test', QWEN_FREE_QUOTA_ONLY_CONFIRMED: 'true',
      QWEN_BASE_URL: 'https://dashscope-us.aliyuncs.com/compatible-mode/v1',
    });
    expect(registry.hasProvider('qwen-cloud')).toBe(false);
  });

  it('never enables MiniMax without MINIMAX_ALLOW_PAID=true', async () => {
    expect((await freshRegistry({ MINIMAX_API_KEY: 'mm-test' })).hasProvider('minimax')).toBe(false);
    expect((await freshRegistry({ MINIMAX_API_KEY: 'mm-test', MINIMAX_ALLOW_PAID: 'true' })).hasProvider('minimax')).toBe(true);
    expect((await freshRegistry({ MINIMAX_ALLOW_PAID: 'true' })).hasProvider('minimax')).toBe(false);
  });
});
