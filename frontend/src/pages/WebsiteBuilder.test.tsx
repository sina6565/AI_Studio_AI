// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import WebsiteBuilder from './WebsiteBuilder';

const mocks = vi.hoisted(() => ({
  createWebsiteV2Job: vi.fn(),
  getJobStatus: vi.fn(),
  getWebsitePreviewUrl: vi.fn(),
  downloadWebsiteSource: vi.fn(),
  editWebsite: vi.fn(),
  shareWebsite: vi.fn(),
  getWebsiteOptions: vi.fn(),
}));
vi.mock('../services/api', () => ({ default: mocks }));

const plan = {
  siteName: 'Noor Café', tagline: 'Brunch above Shiraz', language: 'en',
  pages: [{ id: 'home', title: 'Home', path: '/', sections: [{ id: 'hero', kind: 'hero', heading: 'Brunch with a view' }, { id: 'menu', kind: 'menu', heading: 'Our menu' }] }],
};
const completed = (id: string) => ({
  success: true,
  data: { id, type: 'website_build', status: 'completed', result: { metadata: { engine: 'website-builder-v2', plan, artifacts: { fileCount: 7 }, build: { iterations: 1 }, provider: 'gemini' } } },
});

function renderAt(path = '/website-builder') {
  render(<MemoryRouter initialEntries={[path]}><WebsiteBuilder /></MemoryRouter>);
}

describe('Website builder (step by step)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    mocks.getWebsiteOptions.mockRejectedValue(new Error('offline'));
    mocks.getWebsitePreviewUrl.mockResolvedValue({ success: true, data: { url: '/api/v1/website/preview/w1/tok/', expiresInSeconds: 3600 } });
  });
  afterEach(cleanup);

  it('walks idea → sections → design → generate → preview with live stages and sends the brief', async () => {
    mocks.createWebsiteV2Job.mockResolvedValue({ success: true, data: { jobId: 'w1' } });
    mocks.getJobStatus
      .mockResolvedValueOnce({ success: true, data: { id: 'w1', status: 'processing', progress: { percentage: 40, stage: 'generating_page', details: { index: 1, total: 2 } } } })
      .mockResolvedValue(completed('w1'));
    renderAt();

    fireEvent.click(screen.getByTestId('next-plan'));
    expect(screen.getByTestId('builder-error')).toHaveTextContent('at least a few words');
    fireEvent.change(screen.getByTestId('builder-prompt'), { target: { value: 'A website for Noor, a rooftop café in Shiraz' } });
    fireEvent.click(screen.getByTestId('type-restaurant'));
    fireEvent.click(screen.getByTestId('next-plan'));

    expect(screen.getByTestId('section-order')).toHaveTextContent('Menu');
    fireEvent.click(screen.getByTestId('add-faq'));
    fireEvent.click(screen.getByTestId('next-design'));
    fireEvent.click(screen.getByTestId('theme-sunset'));
    fireEvent.click(screen.getByTestId('next-build'));

    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByTestId('generate'));
    expect(await screen.findByText(/Writing pages…/)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    vi.useRealTimers();

    expect(await screen.findByTestId('preview-frame')).toHaveAttribute('src', '/api/v1/website/preview/w1/tok/');
    expect(mocks.createWebsiteV2Job).toHaveBeenCalledWith({
      prompt: 'A website for Noor, a rooftop café in Shiraz', language: 'auto',
      brief: { siteType: 'restaurant', sections: ['hero-image', 'menu', 'about', 'gallery', 'contact', 'faq'], pages: ['menu', 'contact'], theme: 'sunset' },
    });
  });

  it('opens an existing site from ?job=, toggles devices and applies inline text edits without AI', async () => {
    mocks.getJobStatus.mockResolvedValue(completed('w1'));
    mocks.editWebsite.mockResolvedValue({ success: true, data: { jobId: 'w2' } });
    renderAt('/website-builder?job=w1');
    expect(await screen.findByTestId('preview-frame')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('device-phone'));
    expect(document.querySelector('.wb-frame-stage')).toHaveClass('is-phone');

    fireEvent.click(screen.getByTestId('edit-tab-text'));
    fireEvent.change(screen.getByTestId('text-section:home:hero'), { target: { value: 'Breakfast in the sky' } });
    mocks.getJobStatus.mockResolvedValue(completed('w2'));
    fireEvent.click(screen.getByTestId('apply-texts'));
    await waitFor(() => expect(mocks.editWebsite).toHaveBeenCalledWith('w1', { textEdits: [{ from: 'Brunch with a view', to: 'Breakfast in the sky' }] }));
    expect(await screen.findByText('Done: the preview shows the new version.')).toBeInTheDocument();
  });

  it('regenerates one section with focus', async () => {
    mocks.getJobStatus.mockResolvedValue(completed('w1'));
    mocks.editWebsite.mockResolvedValue({ success: true, data: { jobId: 'w3' } });
    renderAt('/website-builder?job=w1');
    await screen.findByTestId('preview-frame');
    fireEvent.change(screen.getByTestId('focus-section'), { target: { value: 'menu' } });
    fireEvent.click(screen.getByTestId('regenerate'));
    await waitFor(() => expect(mocks.editWebsite).toHaveBeenCalledWith('w1', expect.objectContaining({ focus: { pageId: 'home', sectionId: 'menu' } })));
    expect(mocks.editWebsite.mock.calls[0][1].instruction).toContain('Our menu');
  });

  it('exports and creates a share link', async () => {
    mocks.getJobStatus.mockResolvedValue(completed('w1'));
    mocks.shareWebsite.mockResolvedValue({ success: true, data: { url: 'https://api.example.com/api/v1/website/preview/w1/long/', expiresInSeconds: 2592000, expiresAt: '2027-01-13T00:00:00Z' } });
    renderAt('/website-builder?job=w1');
    fireEvent.click(await screen.findByTestId('next-publish'));
    fireEvent.click(screen.getByTestId('create-share'));
    expect(await screen.findByTestId('share-url')).toHaveValue('https://api.example.com/api/v1/website/preview/w1/long/');
    expect(screen.getByTestId('download-zip')).toBeEnabled();
  });

  it('shows the honest error and refund note when a build fails', async () => {
    mocks.createWebsiteV2Job.mockResolvedValue({ success: true, data: { jobId: 'w9' } });
    mocks.getJobStatus.mockResolvedValue({ success: true, data: { id: 'w9', status: 'failed', error: { code: 'WEBSITE_BUILD_FAILED', message: 'Still fails after 3 repairs' } } });
    renderAt('/website-builder?prompt=A%20site%20for%20my%20bakery');
    fireEvent.click(screen.getByTestId('next-plan'));
    fireEvent.click(screen.getByTestId('next-design'));
    fireEvent.click(screen.getByTestId('next-build'));
    fireEvent.click(screen.getByTestId('generate'));
    expect(await screen.findByTestId('builder-error')).toHaveTextContent('Still fails after 3 repairs');
    expect(screen.getByTestId('builder-error')).toHaveTextContent('refunded');
    expect(screen.getByTestId('generate')).toHaveTextContent('Try again');
  });

  it('renders the Persian UI', async () => {
    await act(async () => { await i18n.changeLanguage('fa'); });
    renderAt();
    expect(screen.getByText('وب‌سایتت را قدم‌به‌قدم بساز')).toBeInTheDocument();
    expect(screen.getByTestId('step-design')).toHaveTextContent('طراحی رابط کاربری');
  });
});
