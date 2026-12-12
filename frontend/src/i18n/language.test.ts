// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyDocumentLanguage,
  directionOf,
  normalizeLanguage,
  readUrlLanguage,
  resolveInitialLanguage,
} from './language';

describe('language selection', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('defaults to English even when the browser prefers Persian', () => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('fa-IR');
    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fa-IR', 'fa']);
    expect(resolveInitialLanguage('')).toBe('en');
  });

  it('uses the saved toggle choice when there is no ?lang', () => {
    localStorage.setItem('language', 'fa');
    expect(resolveInitialLanguage('')).toBe('fa');
  });

  it('lets ?lang= win over the saved choice', () => {
    localStorage.setItem('language', 'fa');
    expect(resolveInitialLanguage('?lang=en')).toBe('en');
    localStorage.setItem('language', 'en');
    expect(resolveInitialLanguage('?x=1&lang=fa')).toBe('fa');
  });

  it('ignores unsupported values', () => {
    expect(readUrlLanguage('?lang=de')).toBeNull();
    localStorage.setItem('language', 'xx');
    expect(resolveInitialLanguage('?lang=de')).toBe('en');
  });

  it('normalises regional codes', () => {
    expect(normalizeLanguage('fa-IR')).toBe('fa');
    expect(normalizeLanguage('EN-us')).toBe('en');
    expect(normalizeLanguage('')).toBeNull();
    expect(directionOf('fa')).toBe('rtl');
    expect(directionOf('en')).toBe('ltr');
  });

  it('flips <html> dir and lang', () => {
    applyDocumentLanguage('fa');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
    applyDocumentLanguage('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
  });
});
