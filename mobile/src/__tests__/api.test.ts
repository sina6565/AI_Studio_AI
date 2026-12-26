const mockPost = jest.fn();
const mockGet = jest.fn();
const mockDelete = jest.fn();
const mockCreate = jest.fn(() => ({
  post: mockPost,
  get: mockGet,
  delete: mockDelete,
  interceptors: { request: { use: jest.fn() } },
}));

jest.mock('axios', () => ({ __esModule: true, default: { create: mockCreate }, create: mockCreate }));

describe('MobileAPIClient', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    jest.resetModules();
    mockPost.mockReset();
    mockGet.mockReset();
    mockDelete.mockReset();
    mockCreate.mockClear();
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_API_URL = ORIGINAL;
  });

  function loadClient() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../services/api').default;
  }

  it('uses EXPO_PUBLIC_API_URL as the axios base URL', () => {
    process.env.EXPO_PUBLIC_API_URL = 'https://sina-staging.onrender.com/api/';
    loadClient();
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ baseURL: 'https://sina-staging.onrender.com/api' }),
    );
  });

  it('maps studio capabilities to backend job types', async () => {
    mockPost.mockResolvedValue({ data: { success: true, data: { jobId: 'j1', status: 'queued', createdAt: 'now' } } });
    const api = loadClient();

    await api.generate('image', { prompt: 'a red planet' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', {
      type: 'image_generation',
      input: { prompt: 'a red planet' },
    });

    await api.generate('game', { prompt: 'space racer' }, 'build');
    expect(mockPost).toHaveBeenLastCalledWith(
      '/v1/jobs',
      expect.objectContaining({ type: 'game_build' }),
    );
  });

  it('stores the token on login and clears it on logout', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 't0k', user: { id: 'u1' } } } });
    mockPost.mockResolvedValueOnce({ data: { success: true } });
    const api = loadClient();

    await api.login('a@b.c', 'pw');
    expect(api.isAuthenticated()).toBe(true);
    await api.logout();
    expect(api.isAuthenticated()).toBe(false);
  });

  it('deletes the account with the DELETE confirmation and clears the token', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 't0k', user: { id: 'u1' } } } });
    mockDelete.mockResolvedValueOnce({ data: { success: true, data: { deleted: true } } });
    const api = loadClient();

    await api.login('a@b.c', 'pw');
    await api.deleteAccount('pw');
    expect(mockDelete).toHaveBeenCalledWith('/v1/auth/account', { data: { confirm: 'DELETE', password: 'pw' } });
    expect(api.isAuthenticated()).toBe(false);
  });

  it('keeps the session when account deletion is refused', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 't0k', user: { id: 'u1' } } } });
    mockDelete.mockRejectedValueOnce(new Error('401'));
    const api = loadClient();

    await api.login('a@b.c', 'pw');
    await expect(api.deleteAccount('bad')).rejects.toThrow();
    expect(api.isAuthenticated()).toBe(true);
  });

  it('sends one-prompt game and website builds in the backend shape', async () => {
    mockPost.mockResolvedValue({ data: { success: true, data: { jobId: 'j2', status: 'queued', createdAt: 'now' } } });
    const api = loadClient();

    await api.buildGame({ prompt: '  neon runner  ', language: 'en' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', {
      type: 'game_build',
      input: { prompt: 'neon runner', language: 'en' },
    });

    await api.buildWebsite({ prompt: 'سایت کافه با منو و ساعت کاری' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', {
      type: 'website_build',
      input: { prompt: 'سایت کافه با منو و ساعت کاری', language: 'auto' },
    });
  });

  it('sends a picked game type, never auto or an unsafe id', async () => {
    mockPost.mockResolvedValue({ data: { success: true, data: { jobId: 'j3', status: 'queued', createdAt: 'now' } } });
    const api = loadClient();
    await api.buildGame({ prompt: 'castle defense', language: 'en', genre: 'tower_defense2d' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', {
      type: 'game_build',
      input: { prompt: 'castle defense', language: 'en', genre: 'tower_defense2d' },
    });
    await api.buildGame({ prompt: 'castle defense', language: 'en', genre: 'auto' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', {
      type: 'game_build',
      input: { prompt: 'castle defense', language: 'en' },
    });
    await expect(api.buildGame({ prompt: 'castle defense', genre: '../x' })).rejects.toThrow(RangeError);
  });

  it('reads the game type list and filters bad entries; empty on failure', async () => {
    mockGet.mockResolvedValueOnce({ data: { success: true, data: { genres: [
      { id: 'quiz', label: { en: 'Quiz', fa: 'کوئیز' }, summary: { en: '', fa: '' } },
      { id: 'bad id!', label: { en: 'x', fa: 'x' }, summary: { en: '', fa: '' } },
    ] } } });
    const api = loadClient();
    expect((await api.getGameGenres()).map((g: { id: string }) => g.id)).toEqual(['quiz']);
    expect(mockGet).toHaveBeenLastCalledWith('/v1/game/genres');
    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await api.getGameGenres()).toEqual([]);
  });

  it('refuses prompts outside the backend limits before calling it', async () => {
    const api = loadClient();
    await expect(api.buildGame({ prompt: 'ab' })).rejects.toThrow(RangeError);
    await expect(api.buildWebsite({ prompt: 'seven!!' })).rejects.toThrow(RangeError);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('sends the creative worlds in the backend shapes', async () => {
    mockPost.mockResolvedValue({ data: { success: true, data: { jobId: 'j9', status: 'queued', createdAt: 'now' } } });
    const api = loadClient();

    await api.createAudio({ prompt: ' calm night ', duration: 500 });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', { type: 'audio_generation', input: { prompt: 'calm night', duration: 120 } });

    await api.createVideo({ prompt: 'rain', duration: 30, resolution: '720x1280' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', { type: 'video_generation', input: { prompt: 'rain', duration: 10, resolution: '720x1280' } });

    await api.createImage({ prompt: 'a hero', size: '768x1024' });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/jobs', { type: 'image_generation', input: { prompt: 'a hero', size: '768x1024' } });

    await api.createAsset3D({ prompt: 'crystal', mode: 'procedural', heightM: 0.5 });
    expect(mockPost).toHaveBeenLastCalledWith('/v1/assets3d', { prompt: 'crystal', mode: 'procedural', heightM: 0.5 });

    mockPost.mockResolvedValueOnce({ data: { success: true, data: { provider: 'piper', url: 'data:audio/wav;base64,AA' } } });
    await api.synthesizeSpeech('سلام', { language: 'fa' });
    expect(mockPost).toHaveBeenLastCalledWith(
      '/v1/tts/synthesize',
      { text: 'سلام', format: 'wav', language: 'fa' },
      expect.objectContaining({ params: { response: 'json' } }),
    );
  });

  it('reads server capabilities and is null when the server is unreachable', async () => {
    const api = loadClient();
    mockGet.mockResolvedValueOnce({ status: 503, data: { providers: { agnes: { healthy: true } } } });
    const providers = await api.getServerProviders();
    expect(providers).toEqual({ agnes: { healthy: true } });
    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await api.getServerProviders()).toBeNull();
    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await api.getVoices()).toBeNull();
    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await api.getAsset3DCapabilities()).toBeNull();
  });

  it('tells a missing provider apart from other errors', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { isProviderUnavailable, hasHealthyProvider, VIDEO_PROVIDER_NAMES } = require('../services/api');
    expect(isProviderUnavailable({ response: { status: 500, data: { error: { message: 'No provider available for video_generation' } } } })).toBe(true);
    expect(isProviderUnavailable({ response: { status: 503, data: { error: { code: 'TTS_UNAVAILABLE' } } } })).toBe(true);
    expect(isProviderUnavailable({ response: { status: 400, data: { error: { code: 'VALIDATION_ERROR', message: 'Prompt is required' } } } })).toBe(false);
    expect(isProviderUnavailable({ response: { status: 503, data: { error: { code: 'RATE_LIMITED' } } } })).toBe(false);
    expect(hasHealthyProvider({ agnes: { healthy: false } }, VIDEO_PROVIDER_NAMES)).toBe(false);
    expect(hasHealthyProvider({ agnes: { healthy: true } }, VIDEO_PROVIDER_NAMES)).toBe(true);
    expect(hasHealthyProvider(null, VIDEO_PROVIDER_NAMES)).toBe(false);
  });
});
