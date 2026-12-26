import React from 'react';
import { render, screen } from '@testing-library/react-native';
import i18n from '../i18n/config';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';
import StagePills from '../components/StagePills';
import { V2_STAGES, stageIndex } from '../v2Stages';

describe('promo v2 stage pills', () => {
  it('maps a job onto the stages: queued first, running in the middle, done last', () => {
    expect(stageIndex(undefined, 0, 4)).toBe(0);
    expect(stageIndex('queued', 0, 4)).toBe(0);
    expect(stageIndex('processing', 0, 4)).toBe(1);
    expect(stageIndex('processing', 99, 4)).toBe(2);
    expect(stageIndex('completed', 100, 4)).toBe(3);
    expect(stageIndex('failed', 50, 4)).toBe(0);
  });

  it('games read WIREFRAME → BLOCKOUT → TEXTURED → PLAYABLE, with every label in both languages', () => {
    expect(V2_STAGES.game).toEqual(['wireframe', 'blockout', 'textured', 'playable']);
    const all = new Set(Object.values(V2_STAGES).flat());
    for (const s of all) {
      expect((en as any).v2.stages[s]).toBeTruthy();
      expect((fa as any).v2.stages[s]).toBeTruthy();
    }
    expect(Object.keys((fa as any).v2.stages).sort()).toEqual(Object.keys((en as any).v2.stages).sort());
  });

  it('renders the lit stage', async () => {
    await i18n.changeLanguage('en');
    await render(<StagePills world="game" active={2} />);
    expect(screen.getByTestId('stage-pills-game')).toBeTruthy();
    expect(screen.getByTestId('stage-pill-on-textured')).toBeTruthy();
    expect(screen.getByText('PLAYABLE')).toBeTruthy();
  });
});
