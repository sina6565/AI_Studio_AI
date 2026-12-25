/**
 * edu_learn — learning game from a pasted lesson (quiz battle, flashcard race, word game).
 */
import fs from 'fs';
import path from 'path';
import { gamePlanSchema, heuristicPlan, isSafeGameText } from '../src/game/godot/gamePlan';
import { detectGenre, genreDefinition } from '../src/game/godot/genres/registry';
import { eduLayout } from '../src/game/godot/genres/eduLearn';
import { eduModeForPrompt, lessonToQuestions } from '../src/game/godot/genres/eduLesson';
import { GodotGameBuilder } from '../src/game/godot/GodotGameBuilder';

const HEART = 'Make a word game from this lesson: The heart pumps blood through the body. Arteries carry blood away from the heart. Veins return blood to the heart. Capillaries connect arteries and veins.';
const CAPITALS = 'flashcards: Paris: capital of France. Rome: capital of Italy. Madrid: capital of Spain. Berlin: capital of Germany.';

describe('edu_learn genre', () => {
  it('detects learning-game prompts in English and Persian without stealing other genres', () => {
    expect(detectGenre(genreDefinition('edu_learn').samples.en)).toBe('edu_learn');
    expect(detectGenre(genreDefinition('edu_learn').samples.fa)).toBe('edu_learn');
    expect(detectGenre(HEART)).toBe('edu_learn');
    expect(detectGenre(genreDefinition('quiz').samples.en)).toBe('quiz');
    expect(detectGenre('یک بازی درست کن که سکه جمع کنم')).not.toBe('edu_learn'); // «درست» is not «درس»
  });

  it('picks the mode from the prompt', () => {
    expect(eduModeForPrompt(CAPITALS)).toBe('flashcard_race');
    expect(eduModeForPrompt(HEART)).toBe('word_game');
    expect(eduModeForPrompt('a learning game about the solar system')).toBe('quiz_battle');
  });

  it('turns a lesson into flashcards offline (English and Persian)', () => {
    const en = lessonToQuestions(CAPITALS, 'flashcard_race', 'en');
    expect(en.map((q) => q.correct)).toEqual(['Paris', 'Rome', 'Madrid', 'Berlin']);
    expect(en[0].q).toBe('Which term means: capital of France?');
    for (const q of en) expect(q.wrong).not.toContain(q.correct);
    const fa = lessonToQuestions(genreDefinition('edu_learn').samples.fa, 'flashcard_race', 'fa');
    expect(fa.map((q) => q.correct)).toEqual(['فتوسنتز', 'کلروفیل', 'روزنه', 'گلوکز']);
    expect(fa[0].q.startsWith('کدام واژه یعنی:')).toBe(true);
  });

  it('makes fill-the-gap cards from lesson sentences for the word game', () => {
    const cards = lessonToQuestions(HEART, 'word_game', 'en');
    expect(cards.length).toBeGreaterThanOrEqual(3);
    for (const c of cards) {
      expect(c.q).toContain('( ... )');
      expect(HEART).toContain(c.correct);
      expect([c.q, c.correct, ...c.wrong].every(isSafeGameText)).toBe(true);
    }
  });

  it('keyword plans carry the lesson cards, the mode and a lesson title; the schema accepts them', () => {
    const plan = heuristicPlan(genreDefinition('edu_learn').samples.en);
    expect(plan.genre).toBe('edu_learn');
    expect(plan.eduMode).toBe('quiz_battle');
    expect(plan.questions!.length).toBeGreaterThanOrEqual(3);
    expect(plan.title).toBe('Photosynthesis Learning Game');
    expect(gamePlanSchema.safeParse(plan).success).toBe(true);
  });

  it('lays out each mode: rival only in quiz battle, short timer + streak in flashcard race', () => {
    const battle = eduLayout(heuristicPlan(genreDefinition('edu_learn').samples.en), 's', 'en');
    expect(battle.source).toBe('plan');
    expect(battle.rivalSkill).toBeGreaterThan(0);
    const flash = eduLayout(heuristicPlan(CAPITALS), 's', 'en');
    expect(flash.mode).toBe('flashcard_race');
    expect(flash.rivalSkill).toBe(0);
    expect(flash.streakBonus).toBe(true);
    expect(flash.secondsPerQuestion).toBeLessThan(battle.secondsPerQuestion);
    const word = eduLayout(heuristicPlan(HEART), 's', 'en');
    expect(word.mode).toBe('word_game');
  });

  it('warns and falls back to the general bank only when the lesson has nothing usable', () => {
    const warnings: string[] = [];
    const plan = heuristicPlan('make an educational game');
    expect(plan.genre).toBe('edu_learn');
    const l = eduLayout(plan, 's', 'en', (w) => warnings.push(w));
    expect(l.source).toBe('bank');
    expect(warnings.length).toBe(1);
  });

  it('fills a model plan that forgot the cards from the lesson (free, offline)', async () => {
    const builder = new GodotGameBuilder({} as any);
    const raw = { ...heuristicPlan(HEART) } as Record<string, unknown>;
    delete raw.questions;
    delete raw.eduMode;
    const res = await builder.plan({ prompt: HEART, language: 'auto' } as any, { fn: async () => JSON.stringify(raw), provider: 'test' });
    expect(res.source).toBe('model');
    expect(res.plan.eduMode).toBe('word_game');
    expect(res.plan.questions!.length).toBeGreaterThanOrEqual(3);
  });

  it('the vetted quiz template keeps plain-quiz defaults and knows the learning modes', () => {
    const gd = fs.readFileSync(path.join(__dirname, '../../tools/godot-engine-runner/vetted/quiz_game.gd'), 'utf8');
    expect(gd).toContain('@export var genre_tag: String = "quiz"');
    expect(gd).toContain('@export var rival_skill: float = 0.0');
    expect(gd).toContain('SINA_AUTOTEST_PASS genre=%s');
  });
});
