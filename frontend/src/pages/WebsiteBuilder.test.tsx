// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import WebsiteBuilder, { describeStage } from './WebsiteBuilder';

const mocks = vi.hoisted(() => ({
  createWebsiteV2Job: vi.fn(),
  getJobStatus: vi.fn(),
  getWebsitePreviewUrl: vi.fn(),
  downloadWebsiteSource: vi.fn(),
  editWebsite: vi.fn(),
}));

vi.mock('../services/api', () => ({ default: mocks }));

afterEach(() => cleanup());

const v2Completed = {
  success: true,
  data: {
    id: 'website-job-1',
    status: 'completed',
    result: {
      metadata: {
        engine: 'website-builder-v2',
        plan: { siteName: 'Nova Bakery' },
        artifacts: { fileCount: 6 },
        build: { repairs: [{ iteration: 1 }] },
      },
    },
  },
};

describe('WebsiteBuilder v2', () => {
  beforeEach(async () => {
    localStorage.setItem('language', 'en');
    await i18n.changeLanguage('en');
    mocks.createWebsiteV2Job.mockReset().mockResolvedValue({ success: true, data: { jobId: 'website-job-1', status: 'queued' } });
    mocks.getJobStatus.mockReset().mockResolvedValue(v2Completed);
    mocks.getWebsitePreviewUrl.mockReset().mockResolvedValue({ success: true, data: { url: '/api/v1/website/preview/website-job-1/tok/', expiresInSeconds: 3600 } });
    mocks.editWebsite.mockReset().mockResolvedValue({ success: true, data: { jobId: 'website-job-2', status: 'queued' } });
    mocks.downloadWebsiteSource.mockReset();
  });

  it('submits one prompt and shows the sandboxed preview of the built site', async () => {
    render(<MemoryRouter><WebsiteBuilder /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('What website do you want?'), { target: { value: 'A website for Nova Bakery with a menu page' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate website' }));

    await waitFor(() => expect(mocks.createWebsiteV2Job).toHaveBeenCalledWith({ prompt: 'A website for Nova Bakery with a menu page', language: 'auto' }));
    const frame = await screen.findByTitle('Website live preview');
    expect(frame).toHaveAttribute('src', '/api/v1/website/preview/website-job-1/tok/');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-forms allow-popups');
    expect(mocks.getWebsitePreviewUrl).toHaveBeenCalledWith('website-job-1');
    expect(screen.getByText(/Website built and verified\./)).toBeInTheDocument();
    expect(screen.getByText(/1 automatic repairs/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download source/ })).toBeEnabled();
  });

  it('sends an edit instruction for the current website', async () => {
    render(<MemoryRouter><WebsiteBuilder /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('What website do you want?'), { target: { value: 'A website for Nova Bakery with a menu page' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate website' }));
    await screen.findByTitle('Website live preview');

    mocks.getJobStatus.mockResolvedValue({ ...v2Completed, data: { ...v2Completed.data, id: 'website-job-2' } });
    fireEvent.change(screen.getByLabelText('Edit with a prompt'), { target: { value: 'Make the hero darker' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply edit' }));
    await waitFor(() => expect(mocks.editWebsite).toHaveBeenCalledWith('website-job-1', 'Make the hero darker'));
    await waitFor(() => expect(mocks.getWebsitePreviewUrl).toHaveBeenLastCalledWith('website-job-2'));
  });

  it('shows the honest error when the build fails', async () => {
    mocks.getJobStatus.mockResolvedValue({ success: true, data: { id: 'website-job-1', status: 'failed', error: { code: 'WEBSITE_BUILD_FAILED', message: 'still fails after 3 repair attempts' } } });
    render(<MemoryRouter><WebsiteBuilder /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('What website do you want?'), { target: { value: 'A website for Nova Bakery' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate website' }));
    expect(await screen.findByText('still fails after 3 repair attempts')).toBeInTheDocument();
    expect(screen.queryByTitle('Website live preview')).not.toBeInTheDocument();
  });

  it('renders the template fallback when no AI provider was available', async () => {
    mocks.getJobStatus.mockResolvedValue({ success: true, data: { id: 'website-job-1', status: 'completed', result: { metadata: { engine: 'template-fallback', html: '<!doctype html><html><body><h1>Fallback site</h1></body></html>' } } } });
    render(<MemoryRouter><WebsiteBuilder /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('What website do you want?'), { target: { value: 'A website for Nova Bakery' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate website' }));
    const frame = await screen.findByTitle('Website live preview');
    expect(frame).toHaveAttribute('srcdoc', expect.stringContaining('Fallback site'));
    expect(screen.getByText(/template site was generated/)).toBeInTheDocument();
  });

  it('requires a meaningful prompt', async () => {
    render(<MemoryRouter><WebsiteBuilder /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Generate website' }));
    expect(await screen.findByText('Describe the website in at least a few words.')).toBeInTheDocument();
    expect(mocks.createWebsiteV2Job).not.toHaveBeenCalled();
  });

  it('describes progress stages, including repairs', () => {
    localStorage.setItem('language', 'en');
    const t = { stage_repairing: 'Fixing build errors (attempt', stage_generating_page: 'Writing page', stage_queued: 'Queued' };
    expect(describeStage(t, { status: 'processing', progress: { percentage: 75, stage: 'repairing', details: { iteration: 2, maxRepairs: 3 } } })).toBe('Fixing build errors (attempt 2/3)…');
    expect(describeStage(t, { status: 'processing', progress: { percentage: 40, stage: 'generating_page', details: { page: 'menu', index: 2, total: 4 } } })).toBe('Writing page 2/4 (menu)…');
    expect(describeStage(t, { status: 'queued' })).toBe('Queued');
  });

  it('renders Persian UI right-to-left', async () => {
    localStorage.setItem('language', 'fa');
    await i18n.changeLanguage('fa');
    const { container } = render(<MemoryRouter><WebsiteBuilder /></MemoryRouter>);
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'ساخت وب‌سایت' })).toBeInTheDocument();
  });
});
