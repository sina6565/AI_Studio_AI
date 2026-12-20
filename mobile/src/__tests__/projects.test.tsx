import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import '../i18n/config';
import ProjectsScreen from '../screens/ProjectsScreen';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));

const mockList = jest.fn();
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  __esModule: true,
  default: { listProjects: () => mockList(), createProject: jest.fn() },
}));

describe('ProjectsScreen', () => {
  beforeEach(() => mockList.mockReset());

  it('shows an offline message and retries', async () => {
    mockList
      .mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' })
      .mockResolvedValueOnce([{ id: 'p1', name: 'Alpha' }]);
    await render(<ProjectsScreen />);
    expect(await screen.findByText(/offline|آفلاین/)).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('projects-retry'));
    await waitFor(() => expect(screen.getByText('Alpha')).toBeTruthy());
  });
});
