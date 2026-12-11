const mockPost = jest.fn();
const mockGet = jest.fn();
const mockCreate = jest.fn(() => ({
  post: mockPost,
  get: mockGet,
  interceptors: { request: { use: jest.fn() } },
}));

jest.mock('axios', () => ({ __esModule: true, default: { create: mockCreate } }));

describe('MobileAPIClient', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    jest.resetModules();
    mockPost.mockReset();
    mockGet.mockReset();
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

  it('refuses prompts outside the backend limits before calling it', async () => {
    const api = loadClient();
    await expect(api.buildGame({ prompt: 'ab' })).rejects.toThrow(RangeError);
    await expect(api.buildWebsite({ prompt: 'seven!!' })).rejects.toThrow(RangeError);
    expect(mockPost).not.toHaveBeenCalled();
  });
});
