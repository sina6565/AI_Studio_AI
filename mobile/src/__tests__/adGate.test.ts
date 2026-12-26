import { AdGateCancelled, adGateErrorCode, adGateRequired, watchGateAd } from '../adGate';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';
import { PLUS_ONLY_FEATURES, PLUS_ONLY_WORLDS, PLUS_WORLDS } from '../monetization';

// Node built-ins inside Jest. The app's tsconfig has no Node types (React Native
// runtime), so type the two helpers we need instead of importing 'node:fs'.
declare const __dirname: string;
const { readFileSync } = jest.requireActual<{ readFileSync: (p: string, enc: 'utf8') => string }>('fs');
const { resolve } = jest.requireActual<{ resolve: (...p: string[]) => string }>('path');

const mock = {
  getMonetizationPolicy: jest.fn(),
  getMyPlan: jest.fn(),
  getAdProviders: jest.fn(),
  startAd: jest.fn(),
  completeAd: jest.fn(),
  getAdSession: jest.fn(),
};
jest.mock('../services/api', () => {
  const actual = jest.requireActual('../services/api');
  return {
    ...actual,
    __esModule: true,
    default: new Proxy({}, { get: (_t, key: string) => (...args: unknown[]) => (mock as Record<string, jest.Mock>)[key]?.(...args) }),
  };
});
jest.mock('../nativeAds', () => ({
  hasNativeAdAdapter: (id: string) => id === 'admob',
  showNativeRewarded: jest.fn(async () => ({ event: 'earned' })),
}));


const policy = (adGateEnabled: boolean, adGateExemptPlus = true) => ({ plusOnly: [], adGated: [], costs: {}, flags: { plusGatingEnabled: true, adGateEnabled, adGateExemptPlus, creditsEnforced: false } });
const devMock = { id: 'dev-mock', enabled: true, platforms: ['android', 'ios', 'web'], region: 'dev', verification: 'mock' };

afterEach(() => jest.clearAllMocks());

describe('Plus-only policy (mobile copy of the server)', () => {
  it('lists exactly website, game and 3D character, like backend/src/monetization/policy.ts', () => {
    const src = readFileSync(resolve(__dirname, '../../../backend/src/monetization/policy.ts'), 'utf8');
    const m = src.match(/export const PLUS_ONLY_FEATURES = \[([^\]]*)\]/);
    expect([...PLUS_ONLY_FEATURES]).toEqual([...m![1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]));
    expect(PLUS_ONLY_WORLDS).toEqual(['web', 'game', 'character']);
    // 3D models are free with credits now: the 3D world is never sealed.
    expect(PLUS_WORLDS).toEqual({ game: 'game_build', web: 'website_build' });
  });
});

describe('video ad gate (mobile)', () => {
  it('asks for an ad only when the server gate is on and the user is not an exempt Plus member', async () => {
    mock.getMonetizationPolicy.mockResolvedValue(policy(false));
    expect(await adGateRequired('video_generation')).toBe(false);
    mock.getMonetizationPolicy.mockResolvedValue(policy(true));
    mock.getMyPlan.mockResolvedValue({ plan: 'free' });
    expect(await adGateRequired('video_generation')).toBe(true);
    mock.getMyPlan.mockResolvedValue({ plan: 'plus' });
    expect(await adGateRequired('video_generation')).toBe(false);
    mock.getMonetizationPolicy.mockResolvedValue(policy(true, false));
    expect(await adGateRequired('video_generation')).toBe(true);
    expect(await adGateRequired('image_generation')).toBe(false);
    mock.getMonetizationPolicy.mockRejectedValue(new Error('offline'));
    expect(await adGateRequired('video_generation')).toBe(false); // the server still enforces it
  });

  it('plays the test ad on the gate placement and returns the one-time token', async () => {
    mock.startAd.mockResolvedValue({ sessionId: 'sess-1', nonce: 'nonce-1', minWatchSeconds: 0, provider: 'dev-mock' });
    mock.completeAd.mockResolvedValue({ credited: 0, balance: 3, adGateToken: 'sess-1.nonce-1' });
    const runTestAd = jest.fn(async () => true);
    await expect(watchGateAd('video_generation', runTestAd, { providers: [devMock] as never })).resolves.toBe('sess-1.nonce-1');
    expect(mock.startAd).toHaveBeenCalledWith('dev-mock', 'gate:video_generation');
    expect(mock.completeAd).toHaveBeenCalledWith('sess-1', 'nonce-1', { mockCompleted: true });
    expect(runTestAd).toHaveBeenCalledWith(1);
  });

  it('stops when the ad is skipped or no network is available', async () => {
    mock.startAd.mockResolvedValue({ sessionId: 'sess-2', nonce: 'nonce-2', minWatchSeconds: 0, provider: 'dev-mock' });
    await expect(watchGateAd('video_generation', async () => false, { providers: [devMock] as never })).rejects.toBeInstanceOf(AdGateCancelled);
    expect(mock.completeAd).not.toHaveBeenCalled();
    await expect(watchGateAd('video_generation', async () => true, { providers: [] })).rejects.toMatchObject({ reason: 'noAd' });
  });

  it('AdMob: waits for Google’s server callback instead of completing from the app', async () => {
    const admob = { id: 'admob', enabled: true, platforms: ['android', 'ios'], region: 'international', verification: 'server' };
    mock.startAd.mockResolvedValue({ sessionId: 'sess-3', nonce: 'nonce-3', minWatchSeconds: 0, provider: 'admob' });
    mock.getAdSession.mockResolvedValueOnce({ id: 'sess-3', status: 'started' }).mockResolvedValueOnce({ id: 'sess-3', status: 'completed' });
    await expect(watchGateAd('video_generation', async () => true, { providers: [admob] as never, pollMs: 1 })).resolves.toBe('sess-3.nonce-3');
    expect(mock.completeAd).not.toHaveBeenCalled();
  });

  it('recognises the server ad-gate errors', () => {
    expect(adGateErrorCode({ response: { data: { error: { code: 'AD_REQUIRED' } } } })).toBe('AD_REQUIRED');
    expect(adGateErrorCode({ response: { data: { error: { code: 'PLUS_REQUIRED' } } } })).toBeNull();
  });

  it('has the ad-gate and credit copy in English and Persian', () => {
    const keys = ['watch', 'lead', 'watching', 'skip', 'skipped', 'noAd', 'exempt'];
    for (const k of keys) {
      expect(typeof (en.create.adGate as Record<string, unknown>)[k]).toBe('string');
      expect((fa.create.adGate as unknown as Record<string, string>)[k]).toMatch(/[\u0600-\u06FF]/);
    }
    expect(Object.keys(fa.create.adGate.errors)).toEqual(Object.keys(en.create.adGate.errors));
    expect(fa.create.earn).toMatch(/[\u0600-\u06FF]/);
    expect(fa.plus.features.character_3d.title).toMatch(/[\u0600-\u06FF]/);
  });
});
