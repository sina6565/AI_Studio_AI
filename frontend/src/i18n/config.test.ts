// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

describe('i18n bootstrap', () => {
  it('starts in English LTR for a first-time visitor', async () => {
    vi.resetModules();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    const { default: i18n } = await import('./config');
    expect(i18n.language).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
  });

  it('honours ?lang=fa, remembers it and mirrors the document', async () => {
    vi.resetModules();
    localStorage.clear();
    window.history.replaceState(null, '', '/studio?lang=fa');
    vi.doMock('i18next', async () => {
      // fresh i18next instance for this module graph
      const actual = await vi.importActual<typeof import('i18next')>('i18next');
      return { ...actual, default: actual.default.createInstance() };
    });
    const { default: i18n, setAppLanguage } = await import('./config');
    expect(i18n.language).toBe('fa');
    expect(localStorage.getItem('language')).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');

    await setAppLanguage('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(localStorage.getItem('language')).toBe('en');
    // the explicit ?lang in the address bar follows the toggle
    expect(window.location.search).toBe('?lang=en');
    vi.doUnmock('i18next');
  });
});
