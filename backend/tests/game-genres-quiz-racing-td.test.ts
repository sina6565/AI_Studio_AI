/**
 * quiz, racing2d and tower_defense2d: detection, plan schema, and seeded
 * layout validation. The real Godot build + self-test of each genre runs in
 * engine-godot.integration.test.ts and CI (registry samples, EN + FA).
 */
import { detectGenre, gamePlanSchema, heuristicPlan } from '../src/game/godot/gamePlan';
import { encodeQuiz, QUIZ_BANK_EN, QUIZ_BANK_FA, quizLayout, validateQuiz } from '../src/game/godot/genres/quiz';
import { RACING_PRESETS, racingLayout, turningRadius, validateRacing } from '../src/game/godot/genres/racing2d';
import { TD_COLS, TD_ROWS, tdLayout, tdPath, validateTd } from '../src/game/godot/genres/towerDefense';
import { genreDefinition } from '../src/game/godot/genres/registry';

describe('quiz / racing2d / tower_defense2d detection', () => {
  it.each([
    ['a general knowledge trivia quiz', 'quiz'],
    ['multiple choice questions about space', 'quiz'],
    ['یک کوئیز اطلاعات عمومی', 'quiz'],
    ['بازی سؤال و جواب درباره‌ی تاریخ', 'quiz'],
    ['a top-down car racing game on a desert track', 'racing2d'],
    ['kart racing in the snow', 'racing2d'],
    ['یک بازی مسابقه‌ی ماشین در پیست برفی', 'racing2d'],
    ['tower defense against goblins', 'tower_defense2d'],
    ['build towers to defend the castle', 'tower_defense2d'],
    ['یک بازی دفاع از برج در جنگل', 'tower_defense2d'],
    // unchanged neighbours
    ['a match-3 game with gems', 'match3'],
    ['flappy bird in the city', 'flyer2d'],
    ['a mario style platformer in a forest', 'platformer2d'],
  ])('%s → %s', (prompt, genre) => {
    expect(detectGenre(prompt)).toBe(genre);
    expect(gamePlanSchema.safeParse(heuristicPlan(prompt)).success).toBe(true);
  });

  it('all three are portrait 2D genres', () => {
    for (const id of ['quiz', 'racing2d', 'tower_defense2d'] as const) {
      expect(genreDefinition(id).orientation).toBe('portrait');
      expect(genreDefinition(id).dimension).toBe('2d');
    }
  });
});

describe('quiz', () => {
  const plan = (extra: Record<string, unknown> = {}) => ({ ...heuristicPlan('trivia quiz'), ...extra });

  it('the built-in banks are valid in both languages', () => {
    for (const [bank, language] of [[QUIZ_BANK_EN, 'en'], [QUIZ_BANK_FA, 'fa']] as const) {
      for (const q of bank) expect(gamePlanSchema.shape.questions.unwrap().element.safeParse(q).success).toBe(true);
      const l = quizLayout(plan({ levelLength: 30 }) as never, 's', language);
      expect(l.source).toBe('bank');
      expect(l.items.length).toBe(12);
      expect(() => validateQuiz(l.items)).not.toThrow();
      expect(encodeQuiz(l.items)[0].length).toBeGreaterThan(0);
    }
  });

  it('uses the plan questions and keeps exactly one correct answer each', () => {
    const questions = [
      { q: 'Capital of France?', correct: 'Paris', wrong: ['Rome', 'Madrid', 'Berlin'] },
      { q: 'Two plus two?', correct: '4', wrong: ['3'] },
      { q: 'Colour of the sky?', correct: 'Blue', wrong: ['Green', 'Red'] },
    ];
    const l = quizLayout(plan({ questions }) as never, 'seed', 'en');
    expect(l.source).toBe('plan');
    l.items.forEach((item, i) => {
      expect(item.answers[item.correct]).toBe(questions[i].correct);
      expect(new Set(item.answers).size).toBe(4);
    });
  });

  it('seconds per question follow difficulty, and the schema rejects duplicate answers', () => {
    expect(quizLayout(plan({ difficulty: 'hard' }) as never, 's', 'en').secondsPerQuestion).toBe(10);
    expect(quizLayout(plan({ difficulty: 'easy' }) as never, 's', 'fa').secondsPerQuestion).toBe(20);
    const bad = { ...heuristicPlan('quiz'), questions: [{ q: 'x?', correct: 'a', wrong: ['a'] }, { q: 'y?', correct: 'b', wrong: ['c'] }, { q: 'z?', correct: 'd', wrong: ['e'] }] };
    expect(gamePlanSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects data separators inside question text', () => {
    expect(() => validateQuiz([
      { q: 'a|b', answers: ['1', '2', '3', '4'], correct: 0 },
      { q: 'ok', answers: ['1', '2', '3', '4'], correct: 0 },
      { q: 'ok', answers: ['1', '2', '3', '4'], correct: 0 },
    ])).toThrow(/unsafe/);
  });
});

describe('racing2d layout', () => {
  const plan = (difficulty: 'easy' | 'normal' | 'hard', levelLength = 12) => ({ ...heuristicPlan('car racing'), difficulty, levelLength });

  it('every rival is slower than the player', () => {
    for (const p of Object.values(RACING_PRESETS)) expect(Math.max(...p.rivals)).toBeLessThan(0.97);
  });

  it('generates drivable tracks inside the self-test budget for many seeds', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      for (let i = 0; i < 30; i += 1) {
        const l = racingLayout(plan(difficulty, 6 + i % 25), `seed-${i}`);
        expect(() => validateRacing(l)).not.toThrow();
        expect(l.minRadius).toBeGreaterThanOrEqual(turningRadius(l.preset) * 1.2);
        expect(l.laps).toBeGreaterThanOrEqual(1);
        expect(l.estimatedFrames).toBeLessThanOrEqual(3450);
      }
    }
    expect(racingLayout(plan('normal'), 'a')).toEqual(racingLayout(plan('normal'), 'a'));
  });

  it('rejects a bend tighter than the car can turn', () => {
    const p = RACING_PRESETS.normal;
    const tiny = Array.from({ length: 16 }, (_, i) => [Math.round(50 * Math.cos(i / 16 * 2 * Math.PI)), Math.round(50 * Math.sin(i / 16 * 2 * Math.PI))] as [number, number]);
    expect(() => validateRacing({ points: tiny, preset: p, estimatedFrames: 100 })).toThrow(/tighter/);
  });
});

describe('tower_defense2d layout', () => {
  const plan = (difficulty: 'easy' | 'normal' | 'hard', waves = 3) => ({ ...heuristicPlan('tower defense'), difficulty, waves });

  it('paths run top to bottom without gaps, with enough build slots, for many seeds', () => {
    for (let i = 0; i < 60; i += 1) {
      const l = tdLayout(plan((['easy', 'normal', 'hard'] as const)[i % 3], 1 + (i % 6)), `seed-${i}`);
      expect(() => validateTd(l)).not.toThrow();
      expect(l.waves).toBeGreaterThanOrEqual(2);
      expect(l.waves).toBeLessThanOrEqual(8);
      expect(l.estimatedFrames).toBeLessThanOrEqual(3300);
      for (const [c, r] of l.slots) expect(l.path.some(([pc, pr]) => pc === c && pr === r)).toBe(false);
    }
  });

  it('rejects a path that jumps or leaves the board', () => {
    const path = tdPath('x');
    expect(() => validateTd({ path: [...path.slice(0, 3), ...path.slice(5)], slots: Array(10).fill([0, 0]) })).toThrow();
    expect(() => validateTd({ path: [[TD_COLS, 0], ...path.slice(1)], slots: Array(10).fill([0, 0]) })).toThrow();
    expect(path[path.length - 1][1]).toBe(TD_ROWS - 1);
  });
});
