/**
 * Language selection for the web app.
 *
 * Rules (owner decision, 2026-12-10):
 *  - English (LTR) is the default for every visitor. The browser's language is
 *    deliberately ignored.
 *  - `?lang=fa` / `?lang=en` in the URL wins and is remembered.
 *  - Otherwise the last choice made with the language toggle (localStorage).
 *  - Persian flips the whole document to RTL (`<html dir="rtl" lang="fa">`).
 */
export const SUPPORTED_LANGUAGES = ['en', 'fa'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: AppLanguage = 'en';
export const LANGUAGE_STORAGE_KEY = 'language';
export const LANGUAGE_QUERY_PARAM = 'lang';

/** Accepts `fa`, `fa-IR`, `FA`, `en-US`, … and returns a supported code or null. */
export function normalizeLanguage(value: string | null | undefined): AppLanguage | null {
  if (!value) return null;
  const base = value.trim().toLowerCase().split(/[-_]/)[0];
  if (base === 'fa' || base === 'per' || base === 'fas') return 'fa';
  if (base === 'en' || base === 'eng') return 'en';
  return null;
}

export function isRtl(lang: string | null | undefined): boolean {
  return normalizeLanguage(lang) === 'fa';
}

export function directionOf(lang: string | null | undefined): 'rtl' | 'ltr' {
  return isRtl(lang) ? 'rtl' : 'ltr';
}

export function readUrlLanguage(search?: string): AppLanguage | null {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  try {
    return normalizeLanguage(new URLSearchParams(query).get(LANGUAGE_QUERY_PARAM));
  } catch {
    return null;
  }
}

export function readStoredLanguage(): AppLanguage | null {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function storeLanguage(lang: AppLanguage): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    /* private mode / storage disabled: the choice still applies to this page view */
  }
}

/** URL parameter → stored choice → English. Never the browser language. */
export function resolveInitialLanguage(search?: string): AppLanguage {
  return readUrlLanguage(search) ?? readStoredLanguage() ?? DEFAULT_LANGUAGE;
}

/** Sets `lang`/`dir` on <html> so the whole layout mirrors for Persian. */
export function applyDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.lang = lang;
  root.dir = directionOf(lang);
  root.classList.toggle('lang-fa', lang === 'fa');
  root.classList.toggle('lang-en', lang === 'en');
}

/**
 * Keeps an explicit `?lang=` in the address bar in sync with a toggle, so a
 * reload or a shared link shows the language the user just picked.
 */
export function syncUrlLanguage(lang: AppLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(LANGUAGE_QUERY_PARAM)) return;
    url.searchParams.set(LANGUAGE_QUERY_PARAM, lang);
    window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    /* ignore */
  }
}
