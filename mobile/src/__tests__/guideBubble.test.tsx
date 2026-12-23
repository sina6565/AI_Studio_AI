import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18n from '../i18n/config';
import SinaGuideBubble from '../components/SinaGuideBubble';
import { GREETING_KEY } from '../firstRun';
import { sound } from '../sound/sounds';
import { __setSpeechModule } from '../voice/sinaVoice';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await i18n.changeLanguage('en');
  await AsyncStorage.clear();
});

describe('SinaGuideBubble greeting', () => {
  it('greets on the first launch and remembers when it is closed', async () => {
    await render(<SinaGuideBubble active={false} onOpenGuide={jest.fn()} onPickTopic={jest.fn()} />);
    expect(await screen.findByTestId('sina-greeting')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sina-greeting-close'));
    expect(screen.queryByTestId('sina-greeting')).toBeNull();
    await waitFor(async () => expect(await AsyncStorage.getItem(GREETING_KEY)).toBe('1'));
  });

  it('starts as the small orb once the user has been greeted', async () => {
    await AsyncStorage.setItem(GREETING_KEY, '1');
    await render(<SinaGuideBubble active={false} onOpenGuide={jest.fn()} onPickTopic={jest.fn()} />);
    expect(await screen.findByTestId('sina-orb')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('sina-greeting')).toBeNull());
  });

  it('never speaks on its own — even with sound on — only when "Hear" is tapped', async () => {
    const speak = jest.fn();
    __setSpeechModule({ speak, stop: jest.fn(), getAvailableVoicesAsync: async () => [{ identifier: 'en-x', language: 'en-US' }] });
    await sound.setEnabled(true);
    await render(<SinaGuideBubble active={false} onOpenGuide={jest.fn()} onPickTopic={jest.fn()} />);
    expect(await screen.findByTestId('sina-greeting')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(speak).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('sina-listen'));
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    await sound.setEnabled(false);
    __setSpeechModule(undefined);
  });
});
