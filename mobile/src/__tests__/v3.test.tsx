import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import i18n from '../i18n/config';
import IntroFilm, { CREDIT_AT, FOUNDER_LATIN, FOUNDER_PERSIAN, INTRO_SAFETY_MS, TITLE_SECONDS, ZOOM_FROM, ZOOM_SECONDS, ZOOM_TO } from '../components/IntroFilm';
import CharacterTurntable, { TURN_FRAMES, turnFrame } from '../components/CharacterTurntable';
import SinaAvatar, { ORB_TRICKS, TRICK_EVERY_MS, trickAt } from '../components/SinaAvatar';
import SoundToggle from '../sound/SoundToggle';
import { SOUND_FILES, resolveSoundPref, sound, soundGap } from '../sound/sounds';
import { worldForIdea } from '../worlds';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// No native video module in tests: the intro falls back to its poster + timed credit.
jest.mock('expo-video', () => {
  throw new Error('no native module');
});
const mockPlay = jest.fn();
jest.mock('expo-audio', () => ({
  createAudioPlayer: () => ({ volume: 1, play: mockPlay, seekTo: jest.fn() }),
}));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  mockPlay.mockReset();
});

describe('worldForIdea (single Start creating button)', () => {
  it('routes an idea to its world in English and Persian', () => {
    expect(worldForIdea('')).toBe('game');
    expect(worldForIdea('a neon space runner')).toBe('game');
    expect(worldForIdea('a landing page for my coffee shop')).toBe('web');
    expect(worldForIdea('a short film trailer')).toBe('video');
    expect(worldForIdea('a calm piano song')).toBe('audio');
    expect(worldForIdea('a 3D model of a chair')).toBe('threeD');
    expect(worldForIdea('a cute mascot character')).toBe('character');
    expect(worldForIdea('یک سایت برای کافه')).toBe('web');
    expect(worldForIdea('یک بازی فضایی')).toBe('game');
    expect(worldForIdea('a website for my game')).toBe('web');
  });
});

describe('mobile sound', () => {
  it('ships the original sound kit', () => {
    for (const v of Object.values(SOUND_FILES)) expect(v).toBeTruthy();
  });

  it('is muted until the user taps sound on, and remembers the toggle', async () => {
    expect(resolveSoundPref(null, false)).toBe(false);
    expect(resolveSoundPref(null, true)).toBe(false);
    expect(resolveSoundPref('off', false)).toBe(false);
    expect(soundGap('click')).toBeLessThan(soundGap('chart'));
    await sound.load(false);
    expect(sound.isEnabled()).toBe(false);
    expect(sound.play('servo')).toBe(false);
    await sound.setEnabled(true);
    expect(sound.isEnabled()).toBe(true);
    expect(sound.play('servo')).toBe(true);
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(sound.play('servo')).toBe(false); // throttled
  });

  it('mutes from the Home toggle', async () => {
    await sound.load(false);
    await sound.setEnabled(true);
    await render(<SoundToggle />);
    const toggle = screen.getByTestId('sound-toggle');
    expect(toggle.props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(toggle);
    expect(sound.isEnabled()).toBe(false);
    expect(sound.play('click')).toBe(false);
    await fireEvent.press(screen.getByTestId('sound-toggle'));
    expect(sound.isEnabled()).toBe(true);
  });
});

describe('IntroFilm', () => {
  it('opens zoomed out on the founder title card, pushes in slowly, and leaves on Skip or by itself', async () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    const view = await render(<IntroFilm onDone={onDone} />);
    expect(screen.getByTestId('intro-film')).toBeTruthy();
    expect(screen.getByTestId('intro-credit')).toBeTruthy();
    expect(screen.getByText('FOUNDER')).toBeTruthy();
    expect(screen.getByText(FOUNDER_LATIN)).toBeTruthy();
    expect(FOUNDER_LATIN).toBe('M. Safarpur');
    expect(screen.getByText(FOUNDER_PERSIAN)).toBeTruthy();
    expect(CREDIT_AT).toBe(0);
    // zoomed out first, then a slow push-in (not a cut)
    expect(ZOOM_FROM).toBeLessThan(1);
    expect(ZOOM_TO).toBeGreaterThan(1.5);
    expect(TITLE_SECONDS + ZOOM_SECONDS).toBeLessThan(12);
    expect(ZOOM_SECONDS).toBeGreaterThanOrEqual(6);
    await act(async () => {
      jest.advanceTimersByTime(INTRO_SAFETY_MS + 1000);
    });
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    await view.unmount();

    const onDone2 = jest.fn();
    const v2 = await render(<IntroFilm onDone={onDone2} />);
    await fireEvent.press(screen.getByTestId('intro-skip'));
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(onDone2).toHaveBeenCalledTimes(1);
    await v2.unmount();
    jest.useRealTimers();
  });

  it('shows the Latin and Persian founder lines in the Persian UI too', async () => {
    jest.useFakeTimers();
    await i18n.changeLanguage('fa');
    const view = await render(<IntroFilm onDone={jest.fn()} />);
    expect(screen.getByText('M. Safarpur')).toBeTruthy();
    expect(screen.getByText('بنیان‌گذار: م. صفارپور')).toBeTruthy();
    await view.unmount();
    jest.useRealTimers();
  });
});

describe('character turntable', () => {
  it('turns through the 8 views, blending only at the end of each slot', () => {
    expect(turnFrame(0)).toEqual({ a: 0, b: 1, mix: 0 });
    expect(turnFrame(45).a).toBe(1);
    expect(turnFrame(359.9).b).toBe(0);
    expect(turnFrame(-45).a).toBe(TURN_FRAMES - 1);
    expect(turnFrame(20).mix).toBe(0);
    expect(turnFrame(44).mix).toBeGreaterThan(0.9);
  });

  it('renders still when motion is off', async () => {
    const view = await render(<CharacterTurntable height={200} active={false} />);
    expect(screen.getByTestId('character-turntable', { includeHiddenElements: true })).toBeTruthy();
    await view.unmount();
  });
});

describe('SINA robot tricks', () => {
  it('cycles spin → orbit → flip and shows the grabbing hands', async () => {
    expect(ORB_TRICKS).toEqual(['spin', 'orbit', 'flip']);
    expect(trickAt(0)).toBe('spin');
    expect(trickAt(4)).toBe('orbit');
    expect(trickAt(-1)).toBe('flip');
    jest.useFakeTimers();
    const view = await render(<SinaAvatar size={160} tricks testID="orb" />);
    expect(screen.getByTestId('sina-hand-a', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('sina-hand-b', { includeHiddenElements: true })).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(TRICK_EVERY_MS + 50);
    });
    await view.unmount();
    jest.useRealTimers();
  });
});
