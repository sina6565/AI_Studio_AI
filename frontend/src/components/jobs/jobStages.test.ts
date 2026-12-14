import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import type { Job } from '../../types';
import { isActive, jobHref, jobKind, jobTitle, percentOf, stageKey, stepIndex, WEBSITE_STEPS } from './jobStages';

const job = (over: Partial<Job>): Job => ({
  id: 'j1', type: 'website_build', status: 'processing', priority: 'normal', input: { prompt: 'A site for a café' },
  createdAt: '2026-12-14T10:00:00Z', updatedAt: '2026-12-14T10:00:00Z', ...over,
});

describe('job stages', () => {
  it('maps backend stages to the six-step timeline', () => {
    expect(stepIndex(job({ status: 'queued' }))).toBe(0);
    expect(WEBSITE_STEPS[stepIndex(job({ progress: { percentage: 30, stage: 'generating_page' } }))]).toBe('generating');
    expect(WEBSITE_STEPS[stepIndex(job({ progress: { percentage: 80, stage: 'repairing' } }))]).toBe('building');
    expect(stepIndex(job({ status: 'completed' }))).toBe(WEBSITE_STEPS.length - 1);
  });

  it('has an English label for every stage key it can produce', () => {
    const stages = (en as any).stages as Record<string, string>;
    for (const stage of ['planning', 'planned', 'designing', 'generating_page', 'building', 'repairing', 'packaging', 'regenerating_section', 'applying_text_edits']) {
      const key = stageKey(job({ progress: { percentage: 1, stage } })).replace('stages.', '');
      expect(stages[key], stage).toBeTruthy();
    }
    expect(stageKey(job({ status: 'failed' }))).toBe('stages.failed');
    expect(stageKey(job({ progress: { percentage: 1, stage: 'Weird Stage!' } }))).toBe('stages.processing');
  });

  it('computes progress, activity, titles, kinds and links', () => {
    expect(percentOf(job({ progress: { percentage: 0, stage: 'planning' } }))).toBe(4);
    expect(percentOf(job({ status: 'completed' }))).toBe(100);
    expect(isActive(job({ status: 'queued' }))).toBe(true);
    expect(isActive(job({ status: 'failed' }))).toBe(false);
    expect(jobTitle(job({ output: { metadata: { plan: { siteName: 'Café Noir' } } } }))).toBe('Café Noir');
    expect(jobTitle(job({ input: { prompt: 'x'.repeat(100) } })).length).toBeLessThanOrEqual(70);
    expect(jobKind(job({ type: 'game_build' }))).toBe('game');
    expect(jobHref(job({ status: 'completed' }))).toBe('/website-builder?job=j1');
    expect(jobHref(job({ status: 'completed', type: 'game_build' }))).toBe('/play/j1');
    expect(jobHref(job({}))).toBe('/jobs');
  });
});
