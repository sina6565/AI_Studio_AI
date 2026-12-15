describe('ProviderRegistry Cloudflare Workers AI wiring', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    jest.resetModules();
  });

  function freshRegistry(env: Record<string, string | undefined>) {
    process.env = { ...originalEnv, AGNES_ENABLED: 'false', GROQ_ENABLED: 'false', GEMINI_ENABLED: 'false',
      NVIDIA_NIM_ENABLED: 'false', OPENCODE_FREE_ENABLED: 'false', OPENCODE_ZEN_ENABLED: 'false', OPENCODE_ACP_ENABLED: 'false',
      POLLINATIONS_ENABLED: 'true', CLOUDFLARE_ACCOUNT_ID: undefined, CLOUDFLARE_API_TOKEN: undefined, ...env };
    for (const [key, value] of Object.entries(process.env)) if (value === undefined) delete process.env[key];
    let registry: any;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      registry = require('./registry').default;
    });
    return registry;
  }

  it('skips Cloudflare and keeps Pollinations as the direct image route when credentials are unset', async () => {
    const registry = freshRegistry({});
    await registry.initializeAll();
    expect(registry.hasProvider('cloudflare-workers-ai')).toBe(false);
    const names = registry.getAvailableProviders().map((p: any) => p.name);
    expect(names).not.toContain('image-pool');
    expect(names).toContain('pollinations');
  });

  it('registers Cloudflare and puts the Image Pool first when credentials are set', async () => {
    const registry = freshRegistry({
      CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      CLOUDFLARE_API_TOKEN: 'placeholder',
    });
    await registry.initializeAll();
    expect(registry.hasProvider('cloudflare-workers-ai')).toBe(true);
    expect(registry.getProvider('cloudflare-workers-ai').capabilities).toEqual(['image_generation']);
    const providers = registry.getAvailableProviders();
    expect(providers[0].name).toBe('image-pool');
    expect(providers[0].orderedProviders().map((p: any) => p.name)).toEqual(['cloudflare-workers-ai', 'pollinations']);
    // Cloudflare text stays out of the text pool unless explicitly enabled.
    const textPool = providers.find((p: any) => p.name === 'provider-pool');
    expect(textPool.orderedProviders().map((p: any) => p.name)).toEqual(['pollinations']);
  });

  it('adds Cloudflare to the text pool only when CLOUDFLARE_AI_TEXT_ENABLED=true', async () => {
    const registry = freshRegistry({
      CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      CLOUDFLARE_API_TOKEN: 'placeholder',
      CLOUDFLARE_AI_TEXT_ENABLED: 'true',
      TEXT_PROVIDER_FALLBACK_ORDER: undefined,
    });
    await registry.initializeAll();
    const textPool = registry.getAvailableProviders().find((p: any) => p.name === 'provider-pool');
    expect(textPool.orderedProviders().map((p: any) => p.name)).toEqual(['pollinations', 'cloudflare-workers-ai']);
  });

  it('can be disabled explicitly with CLOUDFLARE_AI_ENABLED=false', async () => {
    const registry = freshRegistry({
      CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      CLOUDFLARE_API_TOKEN: 'placeholder',
      CLOUDFLARE_AI_ENABLED: 'false',
    });
    await registry.initializeAll();
    expect(registry.hasProvider('cloudflare-workers-ai')).toBe(false);
  });
});
