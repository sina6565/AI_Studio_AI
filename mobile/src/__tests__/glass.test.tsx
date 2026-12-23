import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import GlassView from '../components/GlassView';
import { glass, rimColor, shouldBlur } from '../glass';

describe('glass tokens (landing v3 language)', () => {
  it('blurs only on iOS with Reduce Transparency off', () => {
    expect(shouldBlur('ios', false)).toBe(true);
    expect(shouldBlur('ios', true)).toBe(false);
    expect(shouldBlur('android', false)).toBe(false);
  });

  it('maps rims to gold, neon, hairline or a translucent world colour', () => {
    expect(rimColor('gold')).toBe(glass.gold);
    expect(rimColor('neon')).toBe(glass.neon);
    expect(rimColor('plain')).toBe(glass.edge);
    expect(rimColor('#FF9A2E')).toBe('#FF9A2E8C');
  });

  it('renders its content inside a glass plate', async () => {
    await render(<GlassView rim="gold" testID="plate"><Text>inside</Text></GlassView>);
    expect(await screen.findByText('inside')).toBeTruthy();
    expect(screen.getByTestId('plate')).toBeTruthy();
  });
});
