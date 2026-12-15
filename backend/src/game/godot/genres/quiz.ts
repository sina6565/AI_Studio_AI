/**
 * quiz — trivia quiz (portrait, Persian-friendly). Questions come from the
 * model plan when it wrote them on the user's topic (zod-validated safe
 * text), otherwise from SINA's own general-knowledge banks in English and
 * Persian (written for SINA, no third-party content). Answer order is
 * shuffled from the seed; the vetted template checks the data and its
 * autopilot answers every question through the real UI code path.
 */
import type { GamePlan, QuizQuestion } from '../gamePlan';
import { hashString, isSafeGameText } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex, seededRandom } from './sceneKit';
import type { GenreBuilder } from './types';

/** SINA's own general-knowledge questions (English). */
export const QUIZ_BANK_EN: QuizQuestion[] = [
  { q: 'How many days are in a leap year?', correct: '366', wrong: ['365', '364', '360'] },
  { q: 'Which planet is known as the Red Planet?', correct: 'Mars', wrong: ['Venus', 'Jupiter', 'Saturn'] },
  { q: 'What is the largest ocean on Earth?', correct: 'Pacific Ocean', wrong: ['Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'] },
  { q: 'How many legs does a spider have?', correct: '8', wrong: ['6', '10', '12'] },
  { q: 'Which gas do plants take in from the air to make food?', correct: 'Carbon dioxide', wrong: ['Oxygen', 'Nitrogen', 'Helium'] },
  { q: 'What is 9 times 7?', correct: '63', wrong: ['56', '72', '49'] },
  { q: 'Which is the largest planet in our solar system?', correct: 'Jupiter', wrong: ['Saturn', 'Neptune', 'Earth'] },
  { q: 'At sea level, water boils at how many degrees Celsius?', correct: '100', wrong: ['90', '80', '120'] },
  { q: 'How many continents are there on Earth?', correct: '7', wrong: ['5', '6', '8'] },
  { q: 'Which animal is the largest mammal?', correct: 'Blue whale', wrong: ['Elephant', 'Giraffe', 'Hippo'] },
  { q: 'Water freezes at how many degrees Celsius?', correct: '0', wrong: ['10', '-10', '4'] },
  { q: 'How many minutes are in one hour?', correct: '60', wrong: ['100', '30', '90'] },
  { q: 'Which shape has exactly three sides?', correct: 'Triangle', wrong: ['Square', 'Circle', 'Pentagon'] },
  { q: 'What do honeybees make?', correct: 'Honey', wrong: ['Milk', 'Silk', 'Wool'] },
  { q: 'What is the closest star to Earth?', correct: 'The Sun', wrong: ['Sirius', 'Polaris', 'Vega'] },
];

/** SINA's own general-knowledge questions (Persian). */
export const QUIZ_BANK_FA: QuizQuestion[] = [
  { q: 'سال کبیسه چند روز دارد؟', correct: '۳۶۶', wrong: ['۳۶۵', '۳۶۴', '۳۶۰'] },
  { q: 'کدام سیاره به سیاره‌ی سرخ معروف است؟', correct: 'مریخ', wrong: ['زهره', 'مشتری', 'زحل'] },
  { q: 'بزرگ‌ترین اقیانوس زمین کدام است؟', correct: 'اقیانوس آرام', wrong: ['اقیانوس اطلس', 'اقیانوس هند', 'اقیانوس منجمد شمالی'] },
  { q: 'عنکبوت چند پا دارد؟', correct: '۸', wrong: ['۶', '۱۰', '۱۲'] },
  { q: 'پایتخت ایران کدام شهر است؟', correct: 'تهران', wrong: ['اصفهان', 'شیراز', 'تبریز'] },
  { q: 'حاصل ۹ ضرب در ۷ چند است؟', correct: '۶۳', wrong: ['۵۶', '۷۲', '۴۹'] },
  { q: 'بلندترین قله‌ی ایران کدام است؟', correct: 'دماوند', wrong: ['سبلان', 'علم‌کوه', 'تفتان'] },
  { q: 'آب در سطح دریا در چند درجه‌ی سانتی‌گراد می‌جوشد؟', correct: '۱۰۰', wrong: ['۹۰', '۸۰', '۱۲۰'] },
  { q: 'شاهنامه را چه کسی سروده است؟', correct: 'فردوسی', wrong: ['حافظ', 'سعدی', 'مولوی'] },
  { q: 'بزرگ‌ترین دریاچه‌ی جهان کدام است؟', correct: 'دریای خزر', wrong: ['دریاچه‌ی ارومیه', 'دریاچه‌ی بایکال', 'دریاچه‌ی ویکتوریا'] },
  { q: 'یک ساعت چند دقیقه است؟', correct: '۶۰', wrong: ['۱۰۰', '۳۰', '۹۰'] },
  { q: 'کدام شکل دقیقا سه ضلع دارد؟', correct: 'مثلث', wrong: ['مربع', 'دایره', 'پنج‌ضلعی'] },
  { q: 'زنبور عسل چه می‌سازد؟', correct: 'عسل', wrong: ['شیر', 'ابریشم', 'پشم'] },
  { q: 'نزدیک‌ترین ستاره به زمین کدام است؟', correct: 'خورشید', wrong: ['شباهنگ', 'ستاره‌ی قطبی', 'نسر واقع'] },
  { q: 'استان گیلان در کدام بخش ایران است؟', correct: 'شمال', wrong: ['جنوب', 'شرق', 'غرب'] },
];

export interface QuizItem { q: string; answers: [string, string, string, string]; correct: number }
export interface QuizLayout { items: QuizItem[]; source: 'plan' | 'bank'; secondsPerQuestion: number; lives: number }

const SECONDS: Record<GamePlan['difficulty'], number> = { easy: 20, normal: 15, hard: 10 };
/** Filler wrong answers when a model question has fewer than three. */
const FILLER = { en: ['None of these', 'Not sure', 'All of these'], fa: ['هیچ‌کدام', 'نمی‌دانم', 'همه‌ی موارد'] };

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function quizLayout(plan: GamePlan, seed: string, language: 'en' | 'fa'): QuizLayout {
  const rand = seededRandom(hashString(`quiz:${seed}`));
  const count = Math.max(5, Math.min(12, Math.round(plan.levelLength * 0.8)));
  const fromPlan = plan.questions && plan.questions.length >= 3;
  const pool = fromPlan ? plan.questions! : shuffle(language === 'fa' ? QUIZ_BANK_FA : QUIZ_BANK_EN, rand).slice(0, count);
  const items: QuizItem[] = pool.map((question) => {
    const wrong = [...question.wrong];
    for (const filler of FILLER[language]) if (wrong.length < 3 && filler !== question.correct && !wrong.includes(filler)) wrong.push(filler);
    const answers = shuffle([question.correct, ...wrong.slice(0, 3)], rand) as [string, string, string, string];
    return { q: question.q, answers, correct: answers.indexOf(question.correct) };
  });
  validateQuiz(items);
  return { items, source: fromPlan ? 'plan' : 'bank', secondsPerQuestion: SECONDS[plan.difficulty], lives: Math.max(1, Math.min(5, plan.lives)) };
}

/** Every item: safe text without the data separators, four different answers, one correct index. */
export function validateQuiz(items: QuizItem[]): void {
  if (items.length < 3) throw new Error('a quiz needs at least 3 questions');
  items.forEach((item, i) => {
    const texts = [item.q, ...item.answers];
    if (texts.some((t) => !t.trim() || !isSafeGameText(t) || /[|~]/.test(t))) throw new Error(`question ${i + 1} has unsafe or empty text`);
    if (new Set(item.answers).size !== 4) throw new Error(`question ${i + 1} repeats an answer`);
    if (item.correct < 0 || item.correct > 3) throw new Error(`question ${i + 1} has no correct answer`);
  });
}

/** "q|a|b|c|d|i" per question joined with "~", split into script variables of at most 1900 chars. */
export function encodeQuiz(items: QuizItem[]): [string, string] {
  const chunks: [string, string] = ['', ''];
  let slot = 0;
  for (const item of items) {
    const text = [item.q, ...item.answers, String(item.correct)].join('|');
    const next = chunks[slot] ? `${chunks[slot]}~${text}` : text;
    if (next.length > 1900) {
      if (slot === 1) throw new Error('quiz text is too long');
      slot = 1;
      chunks[1] = text;
    } else {
      chunks[slot] = next;
    }
  }
  return chunks;
}

export const quizBuilder: GenreBuilder<QuizLayout & { encoded: [string, string] }> = {
  prepare: (plan, seed, _warn, language) => {
    const l = quizLayout(plan, seed, language);
    return { ...l, encoded: encodeQuiz(l.items) };
  },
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
      score_word: words.score, lives_word: words.lives, question_word: fa ? 'سؤال' : 'Question',
      correct_text: fa ? 'درست است!' : 'Correct!', wrong_text: fa ? 'نادرست' : 'Wrong', timeout_text: fa ? 'وقت تمام شد' : "Time's up",
      win_text: plan.winText, lose_text: plan.loseText || (fa ? 'باختی!' : 'Game over'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): taps the answer buttons through real touches, lets some questions time out and restarts through the end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'quiz', still_epsilon: 6 });
  },
  summary: (l) => ({ questions: l.items.length, fromPlan: l.source === 'plan' ? 1 : 0, secondsPerQuestion: l.secondsPerQuestion }),
  selfTest: (l) => ({ frames: Math.min(3600, l.items.length * 100 + 300), timeoutMs: 60000 }),
};
