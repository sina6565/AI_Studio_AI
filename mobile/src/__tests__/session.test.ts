const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => { mockStore.set(k, v); }),
  deleteItemAsync: jest.fn(async (k: string) => { mockStore.delete(k); }),
}));

const mockPost = jest.fn();
const mockGet = jest.fn();
const mockCreate = jest.fn(() => ({
  post: mockPost,
  get: mockGet,
  interceptors: {
    request: { use: jest.fn() },
    response: { use: jest.fn((_ok: unknown, err: (e: unknown) => Promise<unknown>) => { mockOnError = err; }) },
  },
}));
let mockOnError: ((e: unknown) => Promise<unknown>) | null = null;
jest.mock('axios', () => ({ __esModule: true, default: { create: mockCreate }, create: mockCreate }));

const flush = () => new Promise((r) => setTimeout(r, 0));

function loadClient() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../services/api').default;
}

beforeEach(() => {
  jest.resetModules();
  mockStore.clear();
  mockPost.mockReset();
  mockOnError = null;
});

describe('session persistence', () => {
  it('saves the token on sign-in and restores it on the next launch', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 'token-abcdefghijk', user: { id: 'u1' } } } });
    await loadClient().login('a@b.co', 'pw');
    await flush();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SESSION_KEY } = require('../services/session');
    expect(mockStore.get(SESSION_KEY)).toBe('token-abcdefghijk');

    jest.resetModules();
    const next = loadClient();
    expect(next.isAuthenticated()).toBe(false);
    await expect(next.restoreSession()).resolves.toBe(true);
    expect(next.getToken()).toBe('token-abcdefghijk');
  });

  it('forgets the token on sign-out', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 'token-abcdefghijk', user: { id: 'u1' } } } });
    mockPost.mockResolvedValueOnce({ data: { success: true } });
    const api = loadClient();
    await api.login('a@b.co', 'pw');
    await api.logout();
    await flush();
    expect(mockStore.size).toBe(0);
    await expect(loadClient().restoreSession()).resolves.toBe(false);
  });

  it('drops a token the server rejects and notifies the app', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 'token-abcdefghijk', user: { id: 'u1' } } } });
    const api = loadClient();
    await api.login('a@b.co', 'pw');
    const listener = jest.fn();
    api.onUnauthorized(listener);
    await expect(mockOnError!({ response: { status: 401 }, config: { url: '/v1/jobs' } })).rejects.toBeTruthy();
    await flush();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(api.isAuthenticated()).toBe(false);
    expect(mockStore.size).toBe(0);
  });

  it('keeps the session when a sign-in attempt itself returns 401', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, data: { token: 'token-abcdefghijk', user: { id: 'u1' } } } });
    const api = loadClient();
    await api.login('a@b.co', 'pw');
    const listener = jest.fn();
    api.onUnauthorized(listener);
    await expect(mockOnError!({ response: { status: 401 }, config: { url: '/v1/auth/phone/verify' } })).rejects.toBeTruthy();
    expect(listener).not.toHaveBeenCalled();
    expect(api.isAuthenticated()).toBe(true);
  });
});
