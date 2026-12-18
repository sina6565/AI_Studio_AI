import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import '../i18n/config';
import JobsScreen from '../screens/JobsScreen';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));

const mockListJobs = jest.fn();
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  __esModule: true,
  default: {
    listJobs: () => mockListJobs(),
    cancelJob: jest.fn(),
  },
}));

const job = (status: string) => ({ id: 'j1', type: 'image_generation', status, createdAt: '2026-12-18T10:00:00Z' });

describe('JobsScreen', () => {
  beforeEach(() => mockListJobs.mockReset());

  it('offers a retry when the first load fails, then shows jobs', async () => {
    mockListJobs.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValueOnce([job('completed')]);
    await render(<JobsScreen />);
    const retry = await screen.findByTestId('jobs-retry');
    await fireEvent.press(retry);
    await waitFor(() => expect(screen.getByText('image generation')).toBeTruthy());
    expect(mockListJobs).toHaveBeenCalledTimes(2);
  });

  it('re-polls while a job is processing', async () => {
    jest.useFakeTimers();
    try {
      mockListJobs.mockResolvedValueOnce([job('processing')]).mockResolvedValue([job('completed')]);
      await render(<JobsScreen />);
      await waitFor(() => expect(screen.getByText('image generation')).toBeTruthy());
      await act(async () => {
        jest.advanceTimersByTime(5100);
      });
      await waitFor(() => expect(mockListJobs.mock.calls.length).toBeGreaterThanOrEqual(2));
      await waitFor(() => expect(screen.getAllByText('completed').length).toBeGreaterThan(0));
    } finally {
      jest.useRealTimers();
    }
  });
});
