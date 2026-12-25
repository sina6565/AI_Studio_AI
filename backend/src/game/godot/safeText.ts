// Shared in-game text policy (moved out of gamePlan.ts so small modules can use it without an import cycle).
/**
 * In-game text (title, item label, win/lose text). English and Persian are
 * allowed: Latin letters, the Arabic-script block used by Persian, digits
 * (ASCII and Persian), spaces, ZWNJ (U+200C, needed in Persian words) and a
 * small set of punctuation. Control characters, BiDi overrides/isolates
 * (U+202A-202E, U+2066-2069), LRM/RLM/ALM, BOM, Arabic number signs and
 * everything else are refused, so a model cannot smuggle layout tricks or
 * glyphs the bundled Vazirmatn font does not cover into the game.
 */
const GAME_TEXT_CHARS = /^[A-Za-z0-9\u0600-\u06FF\u200C '!?.,:()\-\u060C\u061B\u061F\u00AB\u00BB]+$/;
const GAME_TEXT_FORBIDDEN = /[\u0000-\u001F\u007F-\u009F\u0600-\u0605\u061C\u06DD\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/;

export function isSafeGameText(value: string): boolean {
  return GAME_TEXT_CHARS.test(value) && !GAME_TEXT_FORBIDDEN.test(value);
}
