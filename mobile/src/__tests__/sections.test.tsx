import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '../i18n/config';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';
import { APP_SECTION_IDS, TAB_SECTIONS, litSegments, sectionIdentity, tabTheme, type SectionId } from '../sections';
import { CineLoader, GamePanel, SectionHero, SectionScreen } from '../components/SectionKit';
import WelcomeScreen from '../screens/WelcomeScreen';
import { WELCOME_KEY, hasSeenWelcome } from '../firstRun';
import { WORLDS } from '../worlds';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await i18n.changeLanguage('en');
  await AsyncStorage.clear();
});

describe('section identity (mobile)', () => {
  it('gives every section and world its own sector code, colour and weather', () => {
    const all: SectionId[] = [...APP_SECTION_IDS, ...WORLDS.map((w) => w.id)];
    const ids = all.map(sectionIdentity);
    expect(new Set(ids.map((s) => s.code)).size).toBe(all.length);
    expect(sectionIdentity('jobs').label).toBe('MISSION CONTROL');
    expect(sectionIdentity('web').code).toBe('S-02');
    for (const k of APP_SECTION_IDS) {
      expect(en.cine.sections[k]).toBeTruthy();
      expect(fa.cine.sections[k]).toBeTruthy();
    }
  });

  it('lights energy segments only for known progress', () => {
    expect(litSegments(12, 50)).toBe(6);
    expect(litSegments(12, 250)).toBe(12);
    expect(litSegments(12)).toBe(-1);
  });
});

describe('section kit', () => {
  it('renders a level-card hero with the sector readout', async () => {
    await render(
      <SectionScreen section="projects">
        <SectionHero section="projects" title="My Projects" lead="Archive" stats={[{ label: 'Projects', value: 3 }]} />
        <GamePanel section="projects" code="ARC-NEW" title="Create"><></></GamePanel>
      </SectionScreen>,
    );
    expect(screen.getByTestId('section-hero-projects')).toBeTruthy();
    expect(screen.getByText('S-08 · ARCHIVE')).toBeTruthy();
    expect(screen.getByText('My Projects')).toBeTruthy();
    expect(screen.getByText('ARC-NEW')).toBeTruthy();
  });

  it('announces loading in words, in Persian too', async () => {
    const { unmount } = await render(<CineLoader section="jobs" />);
    expect(screen.getByLabelText('Loading sector…')).toBeTruthy();
    expect(screen.getByText('S-09 · MISSION CONTROL')).toBeTruthy();
    await unmount();
    await i18n.changeLanguage('fa');
    await render(<CineLoader section="jobs" inline />);
    expect(screen.getByText('در حال بارگذاری بخش…')).toBeTruthy();
  });
});

describe('first-run welcome', () => {
  it('enters Home once and remembers it', async () => {
    expect(await hasSeenWelcome()).toBe(false);
    const navigation = { replace: jest.fn(), navigate: jest.fn() };
    await render(<WelcomeScreen navigation={navigation} />);
    fireEvent.press(screen.getByTestId('welcome-enter'));
    expect(navigation.replace).toHaveBeenCalledWith('Home');
    await waitFor(async () => expect(await AsyncStorage.getItem(WELCOME_KEY)).toBe('1'));
    expect(await hasSeenWelcome()).toBe(true);
  });

  it('can be skipped', async () => {
    const navigation = { replace: jest.fn(), navigate: jest.fn() };
    await render(<WelcomeScreen navigation={navigation} />);
    fireEvent.press(screen.getByTestId('welcome-skip'));
    expect(navigation.replace).toHaveBeenCalledWith('Home');
  });
});

describe('tab section colours', () => {
  it('lights each bottom tab in its own section colour', () => {
    for (const [route, id] of Object.entries(TAB_SECTIONS)) {
      expect(tabTheme(route).tint).toBe(sectionIdentity(id).color);
      expect(tabTheme(route).edge).toMatch(/^#[0-9A-F]{6}66$/i);
    }
    const tints = new Set(Object.keys(TAB_SECTIONS).map((r) => tabTheme(r).tint));
    expect(tints.size).toBe(Object.keys(TAB_SECTIONS).length);
    expect(tabTheme('Unknown').tint).toBe(sectionIdentity('dashboard').color);
  });
});
