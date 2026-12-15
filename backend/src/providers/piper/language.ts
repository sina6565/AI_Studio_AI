/**
 * Speech-language helpers shared by the Piper provider and the Speech Pool.
 * An explicit language hint wins; otherwise text that is mostly Arabic-script
 * letters (Persian) is treated as "fa", everything else as "en".
 */

const PERSIAN_ALIASES = new Set(['fa', 'fa-ir', 'fa_ir', 'per', 'fas', 'farsi', 'persian', 'فارسی']);

export function normalizeSpeechLanguage(language: string | undefined): string | undefined {
  const raw = String(language || '').trim().toLowerCase();
  if (!raw || raw === 'auto') return undefined;
  if (PERSIAN_ALIASES.has(raw)) return 'fa';
  return raw.split(/[-_]/)[0];
}

/** Share of letters in the Arabic-script blocks (Persian, Arabic, presentation forms). */
export function persianScriptRatio(text: string): number {
  let letters = 0;
  let arabicScript = 0;
  for (const char of String(text || '')) {
    if (!/\p{L}/u.test(char)) continue;
    letters += 1;
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u.test(char)) arabicScript += 1;
  }
  return letters ? arabicScript / letters : 0;
}

export function detectSpeechLanguage(text: string, hint?: string): string {
  const normalized = normalizeSpeechLanguage(hint);
  if (normalized) return normalized;
  return persianScriptRatio(text) >= 0.3 ? 'fa' : 'en';
}
