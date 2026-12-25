/**
 * edu_learn — learning game from a pasted lesson or topic (owner, 2026-12-25).
 *
 * The user pastes a lesson (or names a topic) and gets a playable portrait
 * learning game in one of three modes (SINA's own designs; the owner named
 * StudyQuest, Ludiz, MowiMi and Kablam as inspiration only — nothing is
 * copied and no external service is called):
 *   quiz_battle     four-answer cards against a seeded rival; beat its score
 *   flashcard_race  term ↔ definition cards on a short timer, streak bonus
 *   word_game       fill-the-gap sentences taken from the lesson itself
 *
 * Lesson parsing lives in eduLesson.ts. Questions come from the free text route (the model plan's "questions",
 * written ONLY from the lesson); when no model answers, SINA's offline
 * extractor below turns the lesson into flashcards and fill-the-gap cards,
 * and only a lesson with nothing usable falls back to the general bank (with
 * a warning). Everything reuses the vetted quiz_game template (safe text,
 * same UI code path, same self-test and soak driver).
 */
import type { GamePlan } from '../gamePlan';
import { EDU_MODES, EDU_MODE_TITLES, type EduMode } from './eduLesson';
import { uiWords } from '../uiText';
import { encodeQuiz, quizLayout, type QuizLayout } from './quiz';
import { mixHex } from './sceneKit';
import type { GenreBuilder } from './types';

export interface EduLayout extends QuizLayout {
  mode: EduMode;
  rivalSkill: number;
  streakBonus: boolean;
  encoded: [string, string];
}

const MODE_SECONDS: Record<EduMode, Record<GamePlan['difficulty'], number>> = {
  quiz_battle: { easy: 20, normal: 15, hard: 10 },
  flashcard_race: { easy: 10, normal: 8, hard: 6 },
  word_game: { easy: 25, normal: 20, hard: 15 },
};
const RIVAL_SKILL: Record<GamePlan['difficulty'], number> = { easy: 0.45, normal: 0.6, hard: 0.75 };

export function eduLayout(plan: GamePlan, seed: string, language: 'en' | 'fa', warn: (text: string) => void = () => undefined): EduLayout {
  const mode: EduMode = plan.eduMode || 'quiz_battle';
  const base = quizLayout(plan, `edu:${seed}`, language);
  if (base.source === 'bank') warn('No usable questions came from the lesson, so general-knowledge cards were used. Paste a few sentences of the lesson for cards about it.');
  return {
    ...base,
    mode,
    secondsPerQuestion: MODE_SECONDS[mode][plan.difficulty],
    rivalSkill: mode === 'quiz_battle' ? RIVAL_SKILL[plan.difficulty] : 0,
    streakBonus: mode === 'flashcard_race',
    encoded: encodeQuiz(base.items),
  };
}

export const eduLearnBuilder: GenreBuilder<EduLayout> = {
  prepare: (plan, seed, warn, language) => eduLayout(plan, seed, language, warn),
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const fa = language === 'fa';
    await api.backdrop();
    await api.hud([], { top: 100, width: 330 });
    await api.node('.', 'CanvasLayer', 'Quiz', { layer: 4 });
    await api.node('Quiz', 'Control', 'UI');
    await api.attach('Quiz/UI', 'quiz_game', {
      hud_path: { nodePath: '../../HUD' }, score_label_path: { nodePath: '../../HUD/Score' }, status_label_path: { nodePath: '../../HUD/Status' }, message_label_path: { nodePath: '../../HUD/Message' },
      questions_a: l.encoded[0], questions_b: l.encoded[1], seconds_per_question: l.secondsPerQuestion, lives: l.lives,
      card_color: { color: mixHex(plan.colors.sky, '#000000', 0.45, 0.9) }, button_color: { color: mixHex(plan.colors.wall, '#1a1f3a', 0.35) },
      accent_color: { color: plan.colors.item },
      score_word: words.score, lives_word: words.lives, question_word: fa ? 'کارت' : 'Card',
      correct_text: fa ? 'آفرین، درست است!' : 'Correct!', wrong_text: fa ? 'نادرست' : 'Not quite', timeout_text: fa ? 'وقت تمام شد' : "Time's up",
      win_text: plan.winText, lose_text: plan.loseText || (fa ? 'دوباره تمرین کن!' : 'Practice again!'), restart_hint: words.restart,
      genre_tag: 'edu_learn', mode_title: EDU_MODE_TITLES[l.mode][language],
      rival_name: l.rivalSkill > 0 ? (fa ? 'ربات' : 'Robo') : '', rival_skill: l.rivalSkill,
      rival_seed: (l.items.length * 7919 + l.secondsPerQuestion * 104729) % 2147483647 || 1,
      rival_word: fa ? 'رقیب' : 'Rival', rival_win_text: fa ? 'رقیب برد! دوباره تلاش کن' : 'Your rival wins! Try again', streak_bonus: l.streakBonus,
    });
    // Same soak driver as the quiz (real touches on the answer buttons, timeouts, restarts).
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'quiz', still_epsilon: 6 });
  },
  summary: (l) => ({ questions: l.items.length, fromLesson: l.source === 'plan' ? 1 : 0, secondsPerQuestion: l.secondsPerQuestion, mode: EDU_MODES.indexOf(l.mode), rival: l.rivalSkill > 0 ? 1 : 0 }),
  selfTest: (l) => ({ frames: Math.min(3600, l.items.length * 100 + 300), timeoutMs: 60000 }),
};

export { EDU_MODES, EDU_MODE_TITLES, eduModeForPrompt, lessonToQuestions, type EduMode } from './eduLesson';
