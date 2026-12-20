import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import ConnectionBanner from '../components/ConnectionBanner';
import api from '../services/api';

jest.mock('../services/api', () => ({
  __esModule: true,
  default: { healthCheck: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const health = api.healthCheck as jest.Mock;

describe('ConnectionBanner', () => {
  beforeEach(() => health.mockReset());

  it('stays hidden while the backend answers', async () => {
    health.mockResolvedValue({ status: 'ok' });
    const { queryByTestId } = await render(<ConnectionBanner />);
    await waitFor(() => expect(health).toHaveBeenCalled());
    expect(queryByTestId('connection-banner')).toBeNull();
  });

  it('shows on a network failure and recovers after retry', async () => {
    health.mockRejectedValueOnce(new Error('Network Error'));
    const { findByTestId, queryByTestId, getByTestId } = await render(<ConnectionBanner />);
    await findByTestId('connection-banner');
    health.mockResolvedValue({ status: 'ok' });
    await fireEvent.press(getByTestId('connection-retry'));
    await waitFor(() => expect(queryByTestId('connection-banner')).toBeNull());
  });

  it('treats an HTTP error status as reachable', async () => {
    health.mockRejectedValue({ response: { status: 503 } });
    const { queryByTestId } = await render(<ConnectionBanner />);
    await waitFor(() => expect(health).toHaveBeenCalled());
    expect(queryByTestId('connection-banner')).toBeNull();
  });
});
