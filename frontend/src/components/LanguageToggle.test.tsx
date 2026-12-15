// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from '../i18n/config';
import LanguageToggle from './LanguageToggle';

afterEach(() => cleanup());

describe('LanguageToggle', () => {
  it('shows both EN and فارسی and switches the whole document to RTL', async () => {
    await i18n.changeLanguage('en');
    render(<LanguageToggle />);
    const en = screen.getByRole('button', { name: 'EN' });
    const fa = screen.getByRole('button', { name: 'فارسی' });
    expect(en).toHaveAttribute('aria-pressed', 'true');
    expect(fa).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(fa);
    expect(await screen.findByRole('button', { name: 'فارسی', pressed: true })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
    expect(localStorage.getItem('language')).toBe('fa');

    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(await screen.findByRole('button', { name: 'EN', pressed: true })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
    expect(localStorage.getItem('language')).toBe('en');
  });
});
