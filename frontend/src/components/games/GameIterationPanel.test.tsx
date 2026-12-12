// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from '../../i18n/config';
import type { Job } from '../../types';
import GameIterationPanel, { jobBuildScore } from './GameIterationPanel';

const { createGameEditJobMock, getGameVersionsMock } = vi.hoisted(() => ({
  createGameEditJobMock: vi.fn(),
  getGameVersionsMock: vi.fn(),
}));

vi.mock('../../services/api', () => ({
  default: { createGameEditJob: createGameEditJobMock, getGameVersions: getGameVersionsMock },
}));

const score = { builds: true, soakClean: true, promptMatch: { ok: true, passed: 4, total: 4, checks: [] }, score: 100 };

function godotJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'game-1',
    type: 'game_build',
    status: 'completed',
    priority: 'normal',
    input: { prompt: 'a platformer in the forest' },
    result: { contentUrl: '', format: 'text/html', metadata: { engine: 'godot4', buildScore: score, version: { number: 1, rootJobId: 'game-1' } } },
    createdAt: '2026-12-09T12:00:00Z',
    updatedAt: '2026-12-09T12:00:00Z',
    ...overrides,
  };
}

const versions = [
  { jobId: 'game-1', type: 'game_build', status: 'completed', number: 1, parentJobId: null, prompt: 'a platformer in the forest', title: 'Forest Leap', genre: 'platformer2d', edits: null, buildScore: score, soak: { clean: true }, error: null, createdAt: '' },
  { jobId: 'game-2', type: 'game_edit', status: 'completed', number: 2, parentJobId: 'game-1', prompt: 'سریع‌تر', title: 'Forest Leap', genre: 'platformer2d', edits: { source: 'keywords', applied: ['faster'], ignored: [] }, buildScore: { ...score, score: 85, promptMatch: { ok: false, passed: 1, total: 2 } }, soak: { clean: true }, error: null, createdAt: '' },
  { jobId: 'game-3', type: 'game_edit', status: 'failed', number: null, parentJobId: 'game-2', prompt: 'jump higher', title: null, genre: null, edits: null, buildScore: null, soak: null, error: { code: 'SOAK_FAILED', message: 'softlock' }, createdAt: '' },
];

afterEach(() => cleanup());

beforeEach(async () => {
  await i18n.changeLanguage('en');
  createGameEditJobMock.mockReset().mockResolvedValue({ success: true, data: { jobId: 'game-4', status: 'queued', createdAt: '' } });
  getGameVersionsMock.mockReset().mockResolvedValue({ success: true, data: { rootJobId: 'game-1', versions } });
});

describe('GameIterationPanel', () => {
  it('shows the build score and the version history', async () => {
    render(<GameIterationPanel job={godotJob()} />);
    expect(screen.getAllByText('Score 100/100').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Soak test clean').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Prompt match 4/4').length).toBeGreaterThan(0);
    expect(await screen.findByText('Versions')).toBeInTheDocument();
    expect(screen.getByText('سریع‌تر')).toBeInTheDocument();
    expect(screen.getByText('faster')).toBeInTheDocument();
    expect(screen.getByText('SOAK_FAILED: softlock')).toBeInTheDocument();
    expect(getGameVersionsMock).toHaveBeenCalledWith('game-1');
  });

  it('submits a Persian edit prompt as a game_edit of this game', async () => {
    const onQueued = vi.fn();
    render(<GameIterationPanel job={godotJob()} onQueued={onQueued} />);
    const input = screen.getByRole('textbox', { name: 'Change this game' });
    const submit = screen.getByRole('button', { name: 'Rebuild with change' });
    expect(submit).toBeDisabled();
    fireEvent.change(input, { target: { value: '۲۰ تا ستاره' } });
    fireEvent.click(submit);
    await waitFor(() => expect(createGameEditJobMock).toHaveBeenCalledWith('game-1', '۲۰ تا ستاره'));
    expect(onQueued).toHaveBeenCalledWith('game-4');
    expect(await screen.findByText(/Edit queued as job game-4/)).toBeInTheDocument();
  });

  it('shows the score of a failed build without an edit form, in Persian', async () => {
    await i18n.changeLanguage('fa');
    const failed = godotJob({
      type: 'game_edit', status: 'failed', result: undefined,
      error: { code: 'SOAK_FAILED', message: 'softlock', details: { buildScore: { ...score, soakClean: false, score: 55, promptMatch: { ok: true, passed: 2, total: 2 } } } },
    });
    render(<GameIterationPanel job={failed} />);
    expect(screen.getAllByText('آزمون پایداری ناموفق').length).toBeGreaterThan(0);
    expect(screen.getAllByText('امتیاز 55 از ۱۰۰').length).toBeGreaterThan(0);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says the soak was not run for a genre without a soak probe (not a failure)', async () => {
    const skipped = { ...score, soakClean: false, soakSkipped: true };
    render(<GameIterationPanel job={godotJob({ result: { contentUrl: '', format: 'text/html', metadata: { engine: 'godot4', buildScore: skipped, version: { number: 1, rootJobId: 'game-1' } } } })} />);
    expect(screen.getAllByText('Soak test not run for this genre yet').length).toBeGreaterThan(0);
    expect(screen.queryByText('Soak test failed')).not.toBeInTheDocument();
    expect(await screen.findByText('Versions')).toBeInTheDocument();
  });

  it('reads build scores only when they are well-formed', () => {
    expect(jobBuildScore(godotJob())).toEqual(score);
    expect(jobBuildScore(godotJob({ result: { contentUrl: '', format: '', metadata: { buildScore: { score: 'x' } } } }))).toBeNull();
  });
});
