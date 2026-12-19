// @vitest-environment jsdom
import "../i18n/config";
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PreOrder from './PreOrder';

describe('PreOrder', () => {
  it('renders inside the Plus section kit with the tier picker and form', () => {
    render(<MemoryRouter><PreOrder /></MemoryRouter>);
    expect(screen.getByTestId('preorder-page')).toBeTruthy();
    expect(screen.getByTestId('section-hero-plus')).toBeTruthy();
    expect(screen.getAllByRole('radio').length).toBe(3);
  });
});
