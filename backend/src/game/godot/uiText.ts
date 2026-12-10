/**
 * Fixed in-game UI words and page control hints per language (English /
 * Persian). These are SINA's own strings; only the title, item label and
 * win/lose texts come from the plan.
 */
import type { GameGenre } from './gamePlan';

export interface UiWords {
  lives: string;
  time: string;
  distance: string;
  meter: string;
  restart: string;
  score: string;
  wave: string;
  health: string;
}

const EN: UiWords = {
  lives: 'Lives', time: 'Time', distance: 'Distance', meter: 'm', restart: 'Press Enter or tap to play again',
  score: 'Score', wave: 'Wave', health: 'Health',
};

const FA: UiWords = {
  lives: 'جان', time: 'زمان', distance: 'مسافت', meter: 'متر', restart: 'برای بازی دوباره Enter بزنید یا صفحه را لمس کنید',
  score: 'امتیاز', wave: 'موج', health: 'سلامتی',
};

export function uiWords(language: 'en' | 'fa'): UiWords {
  return language === 'fa' ? FA : EN;
}

const HINTS: Record<GameGenre, { en: string; fa: string }> = {
  arena3d: {
    en: 'Move: arrow keys / WASD · Jump: Space · Mobile: drag',
    fa: 'حرکت: کلیدهای جهت یا WASD — پرش: Space — موبایل: بکشید',
  },
  platformer2d: {
    en: 'Run: ← → or A D · Jump: Space / ↑ / W · Mobile: on-screen buttons',
    fa: 'حرکت: ← → یا A D — پرش: Space یا ↑ یا W — موبایل: دکمه‌های روی صفحه',
  },
  runner2d: {
    en: 'You run automatically · Jump: Space / ↑ / W · Mobile: jump button',
    fa: 'دویدن خودکار است — پرش: Space یا ↑ یا W — موبایل: دکمه‌ی پرش',
  },
  runner3d: {
    en: 'You run automatically · Lane: ← → / A D · Jump: ↑ / Space · Slide: ↓ · Mobile: swipe (tap = jump)',
    fa: 'دویدن خودکار است — تغییر مسیر: ← → یا A D — پرش: ↑ یا Space — سُر خوردن: ↓ — موبایل: انگشت را بکشید (لمس = پرش)',
  },
  topdown_shooter2d: {
    en: 'Move: arrow keys / WASD · Shoot: Space / J / mouse (auto-aim) · Mobile: on-screen buttons',
    fa: 'حرکت: کلیدهای جهت یا WASD — شلیک: Space یا J یا ماوس (نشانه‌گیری خودکار) — موبایل: دکمه‌های روی صفحه',
  },
};

export function controlsHint(genre: GameGenre, language: 'en' | 'fa'): string {
  return HINTS[genre][language === 'fa' ? 'fa' : 'en'];
}
