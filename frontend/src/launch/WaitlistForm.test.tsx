// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/config';
import apiClient from '../services/api';
import WaitlistForm from './WaitlistForm';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const renderForm = (demo = false) => render(<MemoryRouter><WaitlistForm source="hero" demo={demo} /></MemoryRouter>);

describe('WaitlistForm', () => {
  it('validates the email and requires consent before sending', async () => {
    const join = vi.spyOn(apiClient, 'joinWaitlist').mockResolvedValue({ success: true, data: { joined: true }, timestamp: '', requestId: '' });
    renderForm();
    fireEvent.change(screen.getByTestId('waitlist-email'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('valid email');
    fireEvent.change(screen.getByTestId('waitlist-email'), { target: { value: 'neda@example.com' } });
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Privacy Policy');
    expect(join).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('waitlist-consent'));
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(await screen.findByTestId('waitlist-joined')).toBeInTheDocument();
    expect(join).toHaveBeenCalledWith({ email: 'neda@example.com', locale: 'en', source: 'hero', consent: true });
  });

  it('shows the rate-limit message on 429', async () => {
    vi.spyOn(apiClient, 'joinWaitlist').mockRejectedValue({ response: { status: 429 } });
    renderForm();
    fireEvent.change(screen.getByTestId('waitlist-email'), { target: { value: 'a@b.co' } });
    fireEvent.click(screen.getByTestId('waitlist-consent'));
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many tries');
  });

  it('503 (list not open yet) shows a friendly try-later notice', async () => {
    vi.spyOn(apiClient, 'joinWaitlist').mockRejectedValue({ response: { status: 503 } });
    renderForm();
    fireEvent.change(screen.getByTestId('waitlist-email'), { target: { value: 'a@b.co' } });
    fireEvent.click(screen.getByTestId('waitlist-consent'));
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(await screen.findByRole('status')).toHaveTextContent('opens very soon');
  });

  it('never sends from the static demo', async () => {
    const join = vi.spyOn(apiClient, 'joinWaitlist');
    renderForm(true);
    fireEvent.change(screen.getByTestId('waitlist-email'), { target: { value: 'a@b.co' } });
    fireEvent.click(screen.getByTestId('waitlist-consent'));
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(await screen.findByRole('status')).toHaveTextContent('preview');
    expect(join).not.toHaveBeenCalled();
  });
});
