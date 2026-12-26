import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import i18n from '../i18n/config';
import EntrySplash, { ENTRY_MUTED_MS, ENTRY_STILL_MS } from '../components/EntrySplash';
import SectionRail from '../components/SectionRail';
import VideoHero from '../components/VideoHero';
import { PRO_SECTIONS } from '../proSections';
import { SECTION_SOUND_FILES, SECTION_REPEAT_GAP_MS, sectionSoundFor, sound } from '../sound/sounds';
import { staggerDelay, STAGGER_CAP_MS } from '../motion';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockPlay = jest.fn();
jest.mock('expo-audio', () => ({
  createAudioPlayer: () => ({ volume: 1, play: mockPlay, pause: jest.fn(), remove: jest.fn(), seekTo: jest.fn() }),
}));

function keys(o: Record<string, unknown>, p = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  mockPlay.mockReset();
});

describe('pro copy', () => {
  it('has the same keys in English and Persian', () => {
    expect(keys((fa as Record<string, unknown>).pro as Record<string, unknown>).sort()).toEqual(keys((en as Record<string, unknown>).pro as Record<string, unknown>).sort());
  });
});

describe('section cues', () => {
  it('ships one orchestral cue per section and maps worlds onto them', () => {
    expect(Object.keys(SECTION_SOUND_FILES).sort()).toEqual(['chat', 'game', 'image', 'music', 'threeD', 'video', 'web']);
    expect(sectionSoundFor('audio')).toBe('music');
    expect(sectionSoundFor('character')).toBe('threeD');
    expect(sectionSoundFor('nope')).toBeNull();
  });

  it('plays only with sound on and never repeats the same cue right away', async () => {
    jest.useFakeTimers();
    await sound.setEnabled(false);
    expect(sound.playSection('video')).toBe(false);
    await sound.setEnabled(true);
    expect(sound.playSection('video')).toBe(true);
    expect(sound.playSection('video')).toBe(false);
    jest.advanceTimersByTime(SECTION_REPEAT_GAP_MS + 10);
    expect(sound.playSection('video')).toBe(true);
    jest.advanceTimersByTime(700);
    expect(sound.playSection('game')).toBe(true);
    await sound.setEnabled(false);
    jest.useRealTimers();
  });

  it('staggers entrances with a cap', () => {
    expect(staggerDelay(2)).toBe(140);
    expect(staggerDelay(100)).toBe(STAGGER_CAP_MS);
  });
});

describe('EntrySplash', () => {
  it('reveals the brand, offers sound and leaves on Skip', async () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    await render(<EntrySplash onDone={onDone} />);
    expect(screen.getByTestId('entry-splash')).toBeTruthy();
    expect(screen.getByLabelText('SINA AI STUDIO')).toBeTruthy();
    expect(screen.getByTestId('entry-sound')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('entry-skip'));
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(onDone).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('always ends on its own', async () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    await render(<EntrySplash onDone={onDone} />);
    await act(async () => { jest.advanceTimersByTime(ENTRY_MUTED_MS + 2500); });
    expect(onDone).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('reduce motion: a still card, no sound button, short', async () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    await render(<EntrySplash onDone={onDone} reduceMotion />);
    expect(screen.queryByTestId('entry-sound')).toBeNull();
    await act(async () => { jest.advanceTimersByTime(ENTRY_STILL_MS + 50); });
    expect(onDone).toHaveBeenCalled();
    jest.useRealTimers();
  });
});

describe('SectionRail', () => {
  it('shows the seven sections and routes a press', async () => {
    const onSelect = jest.fn();
    await render(<SectionRail active allowed={false} rtl={false} onSelect={onSelect} />);
    for (const s of PRO_SECTIONS) expect(screen.getByTestId(`section-card-${s.id}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('section-card-video'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'video', target: { kind: 'world', world: 'video' } }));
  });

  it('reads in Persian', async () => {
    await i18n.changeLanguage('fa');
    await render(<SectionRail active allowed={false} rtl onSelect={jest.fn()} />);
    expect(screen.getByText(fa.pro.sections.web.name)).toBeTruthy();
  });
});

describe('VideoHero', () => {
  it('renders the Iron Warden film-strip hero and its muzzle flash', async () => {
    await render(<VideoHero width={360} active={false} />);
    expect(screen.getByTestId('video-hero')).toBeTruthy();
    expect(screen.getByTestId('video-hero-flash')).toBeTruthy();
  });
});
