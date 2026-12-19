import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import i18n from '../i18n/config';
// jest.mock calls below are hoisted above these imports by babel-jest.
import HomeScreen from '../screens/HomeScreen';
import AuthScreen from '../screens/AuthScreen';
import { ORBIT_TILT, stageHeight } from '../components/OrbitUniverse';
import WorldScreen, { promptLanguage } from '../screens/WorldScreen';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));

let mockAuthenticated = false;
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ authenticated: mockAuthenticated, signIn: jest.fn(), signOut: jest.fn() }),
}));

const mockBuildGame = jest.fn();
const mockBuildWebsite = jest.fn();
const mockGetGameGenres = jest.fn(async () => [] as unknown[]);
const mockCreateAudio = jest.fn();
const mockGetServerProviders = jest.fn(async () => ({} as Record<string, { healthy: boolean }>));
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  __esModule: true,
  default: {
    createAudio: (...args: unknown[]) => mockCreateAudio(...args),
    getServerProviders: () => mockGetServerProviders(),
    getVoices: async () => ({ piperAvailable: false, voices: [] }),
    getAsset3DCapabilities: async () => null,
    buildGame: (...args: unknown[]) => mockBuildGame(...args),
    buildWebsite: (...args: unknown[]) => mockBuildWebsite(...args),
    getGameGenres: () => mockGetGameGenres(),
    getAuthProviders: async () => ({ email: true, google: null, phone: null }),
  },
}));


function makeNavigation() {
  return {
    navigate: jest.fn(),
    setParams: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => true),
  };
}

async function renderHome() {
  const navigation = makeNavigation();
  const utils = await render(<HomeScreen navigation={navigation as never} route={{ key: 'home', name: 'Home' } as never} />);
  return { navigation, ...utils };
}

async function renderWorld(world: string, prompt?: string) {
  const navigation = makeNavigation();
  const route = { key: 'world', name: 'World', params: { world, prompt } };
  const utils = await render(<WorldScreen navigation={navigation as never} route={route as never} />);
  return { navigation, ...utils };
}

beforeEach(async () => {
  mockAuthenticated = false;
  mockBuildGame.mockReset();
  mockBuildWebsite.mockReset();
  await i18n.changeLanguage('en');
});

describe('HomeScreen', () => {
  it('renders the SINA core, six planets, logo bar and the one-idea box in English', async () => {
    const { navigation, unmount } = await renderHome();

    expect(screen.getByText('SINA')).toBeTruthy(); // logo bar; the core is artwork
    expect(screen.getByText('AI STUDIO')).toBeTruthy();
    expect(screen.getByLabelText('SINA core. Every world is born here.')).toBeTruthy();
    // one tappable, readable planet per world: the in-front copies are hidden from screen readers
    const orbit = within(screen.getByTestId('orbit-universe'));
    for (const label of ['GAME', 'WEB', 'VIDEO', 'AUDIO', 'CHARACTER', '3D']) {
      // names are drawn in their own layer above the planets (screen readers use each planet's label)
      expect(orbit.getAllByText(label, { includeHiddenElements: true }).length).toBeGreaterThan(0);
      expect(orbit.getByLabelText(label)).toBeTruthy();
    }
    for (const id of ['game', 'web', 'video', 'audio', 'character', 'threeD']) {
      expect(screen.getByTestId(`planet-art-${id}`)).toBeTruthy();
    }
    expect(screen.getByTestId('home-tagline')).toHaveTextContent('FROM A SINGLE IDEA\nTO AN ENTIRE UNIVERSE');
    expect(screen.getByText('UNIVERSE')).toBeTruthy();
    // painted brand mark in the logo bar (the old gold-reel mark is gone)
    expect(screen.getByLabelText('SINA AI STUDIO')).toBeTruthy();
    expect(screen.getByText('EN')).toBeTruthy();
    expect(screen.getByText('فارسی')).toBeTruthy();
    expect(screen.getByPlaceholderText('Describe your idea in one sentence…')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('planet-video'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'video' });

    await fireEvent.changeText(screen.getByTestId('home-prompt'), '  a neon space runner ');
    await fireEvent.press(screen.getByTestId('home-create'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'game', prompt: 'a neon space runner' });
    // v3: one "Start creating" button picks the world from the idea
    await fireEvent.changeText(screen.getByTestId('home-prompt'), 'a website for my bakery');
    await fireEvent.press(screen.getByTestId('home-create'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'web', prompt: 'a website for my bakery' });
    // v3: no Build game / Build website boxes and no top-bar sign-in
    expect(screen.queryByTestId('home-build-game')).toBeNull();
    expect(screen.queryByTestId('home-build-web')).toBeNull();
    expect(screen.queryByTestId('account-button')).toBeNull();
    expect(screen.queryByText('Build a game')).toBeNull();
    expect(screen.queryByText('Build a website')).toBeNull();
    expect(screen.getByTestId('sound-toggle')).toBeTruthy();

    // signed-out welcome panel, as on the web landing
    expect(screen.getByText('Welcome to')).toBeTruthy();
    expect(screen.getByText('SINA AI STUDIO')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-login'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Auth', { mode: 'login' });
    await fireEvent.press(screen.getByTestId('home-signup'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Auth', { mode: 'register' });
    await unmount();
  }, 30000); // first render is cold (assets + i18n); generous on slow CI runners

  it('a planet in front of the core opens its world too', async () => {
    const { navigation, unmount } = await renderHome();
    await fireEvent.press(screen.getByTestId('planet-game-front', { includeHiddenElements: true }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'game' });
    await unmount();
  });

  it('shows a studio link instead of the welcome panel when signed in', async () => {
    mockAuthenticated = true;
    const { navigation, unmount } = await renderHome();
    expect(screen.queryByTestId('home-welcome')).toBeNull();
    await fireEvent.press(screen.getByTestId('home-open-studio'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Main');
    await fireEvent.press(screen.getByTestId('account-button'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Main');
    await unmount();
  });

  it('renders in Persian', async () => {
    await i18n.changeLanguage('fa');
    const { unmount } = await renderHome();

    expect(screen.getByTestId('home-tagline')).toHaveTextContent('از یک ایده\nتا یک جهان کامل');
    expect(screen.getByText('خوش آمدید به')).toBeTruthy();
    expect(screen.getByText('ثبت‌نام')).toBeTruthy();
    const orbit = within(screen.getByTestId('orbit-universe'));
    for (const label of ['بازی', 'وب', 'ویدئو', 'صدا', 'شخصیت', 'سه‌بعدی']) {
      expect(orbit.getAllByText(label, { includeHiddenElements: true }).length).toBeGreaterThan(0);
      expect(orbit.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByText('شروع ساخت')).toBeTruthy();
    expect(screen.queryByText('بازی بساز')).toBeNull();
    expect(screen.getAllByText('ورود')).toHaveLength(1); // welcome panel only (no top-bar sign-in)
    await unmount();
  });

  it('switches to Persian from the EN | فارسی toggle', async () => {
    const { unmount } = await renderHome();
    await fireEvent.press(screen.getByLabelText('فارسی'));
    await waitFor(() => expect(i18n.language).toBe('fa'));
    expect(await screen.findByText('جهان کامل')).toBeTruthy();
    await unmount();
  });
});

describe('WorldScreen', () => {
  it('opens a working creator (not "coming soon") in every world, in English and Persian', async () => {
    const first = await renderWorld('audio');
    expect(screen.getByText('AUDIO WORLD')).toBeTruthy();
    expect(screen.getByTestId('creator-audio')).toBeTruthy();
    expect(screen.queryByText('Coming soon')).toBeNull();
    // zoomed-in painted world with its route of steps
    expect(screen.getByTestId('world-art-audio')).toBeTruthy();
    expect(screen.getByTestId('world-steps')).toBeTruthy();
    expect(screen.getByTestId('world-step-0')).toBeTruthy();
    await first.unmount();

    await i18n.changeLanguage('fa');
    for (const id of ['video', 'character', 'threeD']) {
      const view = await renderWorld(id);
      expect(screen.getByTestId(`creator-${id}`)).toBeTruthy();
      expect(screen.queryByText('به‌زودی')).toBeNull();
      await view.unmount();
    }
    const last = await renderWorld('threeD');
    expect(screen.getByText('جهان سه‌بعدی')).toBeTruthy();
    await last.unmount();
  });

  it('keeps the idea and creator mode on the route when a signed-out user creates music', async () => {
    const { navigation, unmount } = await renderWorld('audio', 'calm night');
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(navigation.setParams).toHaveBeenCalledWith({ prompt: 'calm night', mode: 'music' });
    expect(navigation.navigate).toHaveBeenCalledWith('Auth');
    expect(mockCreateAudio).not.toHaveBeenCalled();
    await unmount();
  });

  it('sends a signed-out user to Auth and keeps the idea on the route', async () => {
    const { navigation, unmount } = await renderWorld('game', 'space racer');
    expect(screen.getByText('Sign in to build')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('builder-submit'));
    expect(navigation.setParams).toHaveBeenCalledWith({ prompt: 'space racer' });
    expect(navigation.navigate).toHaveBeenCalledWith('Auth');
    expect(mockBuildGame).not.toHaveBeenCalled();
    await unmount();
  });

  it('builds a game for a signed-in user', async () => {
    mockAuthenticated = true;
    mockBuildGame.mockResolvedValue({ jobId: 'job-42', status: 'queued', createdAt: 'now' });
    const { unmount } = await renderWorld('game');
    await fireEvent.changeText(screen.getByTestId('builder-prompt'), 'یک بازی دونده در فضا');
    await fireEvent.press(screen.getByTestId('builder-submit'));
    expect(await screen.findByTestId('world-queued')).toBeTruthy();
    expect(mockBuildGame).toHaveBeenCalledWith({ prompt: 'یک بازی دونده در فضا', language: 'fa', genre: 'auto' });
    await unmount();
  });

  it('lets the user pick a game type from the server list, with Persian names', async () => {
    mockAuthenticated = true;
    await i18n.changeLanguage('fa');
    mockGetGameGenres.mockResolvedValueOnce([
      { id: 'quiz', label: { en: 'Quiz / trivia', fa: 'کوئیز' }, summary: { en: '', fa: '' } },
      { id: 'racing2d', label: { en: 'Top-down racing', fa: 'مسابقه‌ی ماشین' }, summary: { en: '', fa: '' } },
    ]);
    mockBuildGame.mockResolvedValue({ jobId: 'job-43', status: 'queued', createdAt: 'now' });
    const { unmount } = await renderWorld('game', 'یک کوئیز درباره‌ی فضا');
    expect(await screen.findByTestId('genre-picker')).toBeTruthy();
    expect(screen.getByText('نوع بازی')).toBeTruthy();
    // the game-type tiles show every registry genre with a live preview; a tile picks the type too
    expect(screen.getByTestId('genre-tiles')).toBeTruthy();
    expect(screen.getByTestId('genre-tile-tower_defense2d')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('genre-tile-quiz'));
    expect(screen.getByTestId('genre-quiz').props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(screen.getByTestId('genre-racing2d'));
    await fireEvent.press(screen.getByTestId('builder-submit'));
    expect(await screen.findByTestId('world-queued')).toBeTruthy();
    expect(mockBuildGame).toHaveBeenCalledWith({ prompt: 'یک کوئیز درباره‌ی فضا', language: 'fa', genre: 'racing2d' });
    await unmount();
  });

  it('hides the game type picker when the server lists none', async () => {
    const { unmount } = await renderWorld('game', 'space racer');
    await waitFor(() => expect(mockGetGameGenres).toHaveBeenCalled());
    expect(screen.queryByTestId('genre-picker')).toBeNull();
    await unmount();
  });

  it('builds a website for a signed-in user in Persian UI', async () => {
    mockAuthenticated = true;
    await i18n.changeLanguage('fa');
    mockBuildWebsite.mockResolvedValue({ jobId: 'job-7', status: 'queued', createdAt: 'now' });
    const { unmount } = await renderWorld('web', 'A landing page for my coffee shop');
    expect(screen.getByText('جهان وب')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('builder-submit'));
    expect(await screen.findByText('ساختت در صف قرار گرفت')).toBeTruthy();
    expect(mockBuildWebsite).toHaveBeenCalledWith({ prompt: 'A landing page for my coffee shop', language: 'en' });
    await unmount();
  });

  it('keeps the website button disabled below the backend minimum', async () => {
    mockAuthenticated = true;
    const { unmount } = await renderWorld('web', 'short');
    await fireEvent.press(screen.getByTestId('builder-submit'));
    expect(mockBuildWebsite).not.toHaveBeenCalled();
    expect(screen.getByText('At least 8 characters')).toBeTruthy();
    await unmount();
  });
});

describe('OrbitUniverse stage', () => {
  it('fits the tilted system and its planets into a band shorter than it is wide', () => {
    expect(ORBIT_TILT).toBeGreaterThan(0.4);
    expect(ORBIT_TILT).toBeLessThan(1);
    expect(stageHeight(380)).toBeLessThan(380);
    expect(stageHeight(380)).toBeGreaterThan(380 * ORBIT_TILT * 0.8);
  });
});

describe('AuthScreen', () => {
  it('opens on sign-up when Home asks for it', async () => {
    const { unmount } = await render(<AuthScreen route={{ params: { mode: 'register' } }} />);
    expect(screen.getByText('Already have an account? Sign in')).toBeTruthy();
    await unmount();
  });
});

describe('promptLanguage', () => {
  it('detects Persian script', async () => {
    expect(promptLanguage('بازی')).toBe('fa');
    expect(promptLanguage('space game')).toBe('en');
  });
});
