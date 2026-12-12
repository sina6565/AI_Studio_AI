import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18n from '../i18n/config';
// jest.mock calls below are hoisted above these imports by babel-jest.
import HomeScreen from '../screens/HomeScreen';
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
jest.mock('../services/api', () => ({
  __esModule: true,
  BUILD_PROMPT_LIMITS: { game: { min: 3, max: 2000 }, website: { min: 8, max: 4000 } },
  default: {
    buildGame: (...args: unknown[]) => mockBuildGame(...args),
    buildWebsite: (...args: unknown[]) => mockBuildWebsite(...args),
    getGameGenres: () => mockGetGameGenres(),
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

    expect(screen.getAllByText('SINA')).toHaveLength(2); // logo bar + core
    expect(screen.getByText('AI STUDIO')).toBeTruthy();
    expect(screen.getByTestId('sina-core')).toBeTruthy();
    for (const label of ['GAME', 'WEB', 'VIDEO', 'AUDIO', 'CHARACTER', '3D']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('ONE IDEA. MULTIPLE WORLDS.')).toBeTruthy();
    expect(screen.getByText('EN')).toBeTruthy();
    expect(screen.getByText('فارسی')).toBeTruthy();
    expect(screen.getByPlaceholderText('Describe your idea in one sentence…')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('planet-video'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'video' });

    await fireEvent.changeText(screen.getByTestId('home-prompt'), '  a neon space runner ');
    await fireEvent.press(screen.getByTestId('home-build-game'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'game', prompt: 'a neon space runner' });

    await fireEvent.press(screen.getByTestId('account-button'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Auth');
    await unmount();
  });

  it('renders in Persian', async () => {
    await i18n.changeLanguage('fa');
    const { unmount } = await renderHome();

    expect(screen.getByText('یک ایده؛ بی‌شمار جهان.')).toBeTruthy();
    for (const label of ['بازی', 'وب', 'ویدئو', 'صدا', 'شخصیت', 'سه‌بعدی']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('بازی بساز')).toBeTruthy();
    expect(screen.getByText('ورود')).toBeTruthy();
    await unmount();
  });

  it('switches to Persian from the EN | فارسی toggle', async () => {
    const { unmount } = await renderHome();
    await fireEvent.press(screen.getByLabelText('فارسی'));
    await waitFor(() => expect(i18n.language).toBe('fa'));
    expect(await screen.findByText('یک ایده؛ بی‌شمار جهان.')).toBeTruthy();
    await unmount();
  });
});

describe('WorldScreen', () => {
  it('shows coming soon for worlds without a builder, in English and Persian', async () => {
    const first = await renderWorld('audio');
    expect(screen.getByText('AUDIO WORLD')).toBeTruthy();
    expect(screen.getByText('Coming soon')).toBeTruthy();
    await first.unmount();

    await i18n.changeLanguage('fa');
    const second = await renderWorld('threeD');
    expect(screen.getByText('جهان سه‌بعدی')).toBeTruthy();
    expect(screen.getByText('به‌زودی')).toBeTruthy();
    await second.unmount();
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
    await fireEvent.press(screen.getByText('مسابقه‌ی ماشین'));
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

describe('promptLanguage', () => {
  it('detects Persian script', async () => {
    expect(promptLanguage('بازی')).toBe('fa');
    expect(promptLanguage('space game')).toBe('en');
  });
});
