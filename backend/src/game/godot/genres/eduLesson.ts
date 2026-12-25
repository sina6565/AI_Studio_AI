/**
 * edu_learn lesson tools: modes and the offline lesson → cards extractor
 * (no model, no network). Kept free of gamePlan imports so the plan schema
 * can use EDU_MODES without an import cycle. See eduLearn.ts.
 */
import { isSafeGameText } from '../safeText';

/** Same shape as gamePlan's QuizQuestion (kept structural to avoid an import cycle). */
export interface LessonQuestion { q: string; correct: string; wrong: string[] }

export const EDU_MODES = ['quiz_battle', 'flashcard_race', 'word_game'] as const;
export type EduMode = (typeof EDU_MODES)[number];

export const EDU_MODE_TITLES: Record<EduMode, { en: string; fa: string }> = {
  quiz_battle: { en: 'Quiz battle', fa: 'نبرد کوئیز' },
  flashcard_race: { en: 'Flashcard race', fa: 'مسابقه‌ی فلش‌کارت' },
  word_game: { en: 'Word game', fa: 'بازی کلمه' },
};

/** Mode from the prompt (English + Persian); quiz battle when nothing points elsewhere. */
export function eduModeForPrompt(prompt: string): EduMode {
  if (/flash\s?cards?|memory cards?|term|definition|فلش\s?\u200C?کارت|کارت حافظه|تعریف/i.test(prompt)) return 'flashcard_race';
  if (/word game|spelling|vocab|fill (in )?the (gap|blank)|missing word|cloze|بازی (با )?کلمه|واژه|لغت|جای خالی|املا/i.test(prompt)) return 'word_game';
  return 'quiz_battle';
}

const STOP_EN = new Set('the a an and or but of to in on at for with from by is are was were be been being this that these those it its as into than then there their they them which who whom what when where why how can could will would should may might must also such not no yes have has had do does did your you our we he she his her make game learning lesson study through about after before between during other some many more most very into onto'.split(' '));
const STOP_FA = new Set('و در به از که این آن با برای را تا یا هم نیز است هست بود شد شود می ها های یک هر اما اگر چون چه کرد کند کنند دارد دارند بازی درس آموزشی بساز'.split(' '));
/** The user's request around the lesson ("make a learning game from this lesson:"), never lesson content. */
const GAME_REQUEST = /\b(game|quiz|flash\s?cards?|play|make|build|create)\b|بازی|بساز|درست کن|فلش\s?\u200C?کارت/i;
/** A lesson line that is really part of the request. */
const REQUEST_LINE = /\b(game|quiz)\b|بازی|بساز/i;

/** Keep only characters the in-game font and text policy allow. */
export function cleanLessonText(text: string): string {
  return text
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[“”"]/g, '')
    .replace(/[^A-Za-z0-9\u0600-\u06FF\u200C '!?.,:()\-\u060C\u061B\u061F\u00AB\u00BB\n]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 3);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trim()}...`;
}

function words(sentence: string): string[] {
  return sentence.split(/[\s.,:;!?()\u060C\u061B\u061F\u00AB\u00BB-]+/).filter(Boolean);
}

function keyword(sentence: string, fa: boolean): string | null {
  const stop = fa ? STOP_FA : STOP_EN;
  const candidates = words(sentence).filter((w) => w.length >= 4 && w.length <= 24 && !stop.has(w.toLowerCase()));
  if (!candidates.length) return null;
  return candidates.reduce((best, w) => (w.length > best.length ? w : best));
}

interface Card { term: string; definition: string }

const DEF_PATTERNS: RegExp[] = [
  /^(.{2,40}?)\s*[:\u061B]\s+(.{8,})$/,
  /^(.{2,40}?)\s+[-\u2013]\s+(.{8,})$/,
  /^(.{2,40}?)\s+(?:is|are|means|refers to)\s+(.{8,})$/i,
  /^(.{2,40}?)\s+(?:یعنی|عبارت است از|به معنای)\s+(.{8,})$/,
];

function cardsFrom(lines: string[]): Card[] {
  const out: Card[] = [];
  for (const line of lines) {
    for (const re of DEF_PATTERNS) {
      const m = re.exec(line);
      if (!m) continue;
      const term = m[1].trim().replace(/[.,]+$/, '');
      const definition = m[2].trim().replace(/[.]+$/, '');
      if (words(term).length <= 5 && term.length >= 2 && term.length <= 40 && !REQUEST_LINE.test(term)) out.push({ term, definition });
      break;
    }
  }
  return out;
}

/**
 * Offline lesson → cards (no model, no network). Flashcards from "term: definition",
 * "term - definition", "X is Y" / "X یعنی Y" lines; fill-the-gap cards from the other
 * sentences, blanking their most specific word. Wrong answers are other terms or key
 * words from the same lesson, so every card stays on the lesson's own vocabulary.
 */
export function lessonToQuestions(lesson: string, mode: EduMode, language: 'en' | 'fa', max = 10): LessonQuestion[] {
  const fa = language === 'fa';
  let text = cleanLessonText(lesson);
  // "Make a learning game from this lesson: ..." → keep only the lesson after the request.
  const colon = text.search(/[:\u061B]/);
  if (colon > 0 && colon < 120 && GAME_REQUEST.test(text.slice(0, colon))) text = text.slice(colon + 1).trim();
  else {
    const m = /^(.{0,120}?(?:lesson|notes|text|درس|متن)[^.\n]{0,20}?)[.\n]/i.exec(text);
    if (m && GAME_REQUEST.test(m[1])) text = text.slice(m[0].length).trim();
  }
  const lines = text
    .split(/\n+|(?<=[.!?\u061F])\s+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 12 && l.length <= 400 && !(REQUEST_LINE.test(l) && l.length < 90));
  const cards = cardsFrom(lines);
  const terms = [...new Set(cards.map((c) => c.term))];
  const keywords = [...new Set(lines.map((l) => keyword(l, fa)).filter((k): k is string => !!k))];
  const out: LessonQuestion[] = [];
  const seen = new Set<string>();
  const add = (q: string, correct: string, pool: string[]): void => {
    const wrong = [...new Set(pool.filter((p) => p !== correct && p.length <= 40))].slice(0, 3);
    if (!wrong.length || seen.has(q)) return;
    const item = { q: clip(q, 120), correct: clip(correct, 40), wrong: wrong.map((w) => clip(w, 40)) };
    if (![item.q, item.correct, ...item.wrong].every((t) => isSafeGameText(t) && !/[|~]/.test(t))) return;
    if (new Set([item.correct, ...item.wrong]).size !== item.wrong.length + 1) return;
    seen.add(q);
    out.push(item);
  };
  const flash = (): void => {
    cards.forEach((c, i) => {
      const others = [...terms.slice(i + 1), ...terms.slice(0, i), ...keywords];
      add(fa ? `کدام واژه یعنی: ${clip(c.definition, 100)}؟` : `Which term means: ${clip(c.definition, 98)}?`, c.term, others);
    });
  };
  const gaps = (): void => {
    lines.forEach((l, i) => {
      if (cards.some((c) => l.startsWith(c.term)) && mode !== 'word_game') return;
      const k = keyword(l, fa);
      if (!k) return;
      const blanked = l.replace(k, '( ... )');
      const pos = blanked.indexOf('( ... )');
      const start = Math.max(0, pos - 60);
      const q = `${start > 0 ? '...' : ''}${blanked.slice(start, start + 112)}`;
      const near = [...keywords.slice(i + 1), ...keywords.slice(0, i)].sort((a, b) => Math.abs(a.length - k.length) - Math.abs(b.length - k.length));
      add(q, k, near);
    });
  };
  if (mode === 'flashcard_race') { flash(); if (out.length < 3) gaps(); }
  else if (mode === 'word_game') { gaps(); if (out.length < 3) flash(); }
  else { flash(); gaps(); }
  return out.slice(0, max);
}

