/**
 * Fixed in-game UI words and page control hints per language (English /
 * Persian). These are SINA's own strings; only the title, item label and
 * win/lose texts come from the plan.
 */
import { GameGenre, genreDefinition } from './genres/registry';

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

/** Page controls hint for a genre (declared in the genre registry). */
export function controlsHint(genre: GameGenre, language: 'en' | 'fa'): string {
  return genreDefinition(genre).controls[language === 'fa' ? 'fa' : 'en'];
}
