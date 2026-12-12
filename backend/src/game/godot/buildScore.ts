/**
 * Build score (Phase 2): per game job {builds, soakClean, promptMatch}.
 *
 * promptMatch is deterministic: it re-reads the prompt with the same
 * negation-aware keyword rules the planner uses and checks that the built plan
 * (and the generated layout) reflect it: genre, theme, item label, counts,
 * difficulty, language, "without …" requests. For edit jobs it checks that
 * every applied edit is visible in the new plan compared with its parent.
 * Checks the prompt does not ask for are not counted.
 */
import {
  DEFAULT_THEME, GamePlan, detectGameLanguage, findCount, genreSignal, themeForPrompt,
} from './gamePlan';
import { EditOp, luminance } from './editPlan';
import { readPromptIntent } from './promptIntent';

export interface MatchCheck { check: string; expected: string; actual: string; pass: boolean }
export interface PromptMatch { ok: boolean; passed: number; total: number; checks: MatchCheck[] }
export interface BuildScore {
  builds: boolean;
  soakClean: boolean;
  promptMatch: PromptMatch;
  /** The genre has no soak probe yet, so the soak was not run (score is out of builds + prompt match). */
  soakSkipped?: boolean;
  /** 0–100: builds 40, clean soak 30, prompt match 30 (share of passed checks); without a soak, builds and prompt match scaled to 100. */
  score: number;
}

const PERSIAN = /[\u0600-\u06FF]/;

function summarize(checks: MatchCheck[]): PromptMatch {
  const passed = checks.filter((c) => c.pass).length;
  return { ok: passed === checks.length, passed, total: checks.length, checks };
}

export function buildScore(builds: boolean, soakClean: boolean, promptMatch: PromptMatch, soakSkipped = false): BuildScore {
  const share = promptMatch.total ? promptMatch.passed / promptMatch.total : 1;
  if (soakSkipped) {
    return { builds, soakClean: false, soakSkipped: true, promptMatch, score: Math.round(((builds ? 40 : 0) + share * 30) * 100 / 70) };
  }
  return { builds, soakClean, promptMatch, score: Math.round((builds ? 40 : 0) + (soakClean ? 30 : 0) + share * 30) };
}

/** Does a new game's plan reflect its prompt? */
export function promptMatchForBuild(prompt: string, plan: GamePlan, layout?: { collectibles?: number }, language?: 'en' | 'fa'): PromptMatch {
  const checks: MatchCheck[] = [];
  const intent = readPromptIntent(prompt);
  const signal = genreSignal(prompt);
  if (signal.score > 0) checks.push({ check: 'genre', expected: signal.genre, actual: plan.genre, pass: plan.genre === signal.genre });
  for (const excluded of signal.excluded) {
    checks.push({ check: 'negation', expected: `not ${excluded}`, actual: plan.genre, pass: plan.genre !== excluded });
  }
  const theme = themeForPrompt(prompt);
  if (theme !== DEFAULT_THEME) {
    const labelOk = plan.itemLabel === theme.item || plan.itemLabel === theme.itemFa;
    const colorsOk = JSON.stringify(plan.colors) === JSON.stringify(theme.colors);
    checks.push({ check: 'theme', expected: theme.item.toLowerCase(), actual: labelOk || colorsOk ? theme.item.toLowerCase() : plan.itemLabel, pass: labelOk || colorsOk });
  }
  const count = findCount(prompt);
  if (count !== null && plan.genre !== 'topdown_shooter2d') {
    const actual = layout?.collectibles ?? plan.collectibleCount;
    checks.push({ check: 'count', expected: String(count), actual: String(actual), pass: actual === count });
  }
  const text = intent.positive;
  const wantsHard = /hard|difficult|challeng|سخت|چالش/i.test(text);
  const wantsEasy = /easy|kids|child|simple|beginner|آسان|ساده|کودک|بچه/i.test(text);
  if (wantsHard !== wantsEasy) {
    const expected = wantsHard ? 'hard' : 'easy';
    checks.push({ check: 'difficulty', expected, actual: plan.difficulty, pass: plan.difficulty === expected });
  }
  if (intent.negated.has('timer')) checks.push({ check: 'no timer', expected: '0', actual: String(plan.timeLimitSeconds), pass: plan.timeLimitSeconds === 0 });
  if (intent.negated.has('hazards') && (plan.genre === 'platformer2d' || plan.genre === 'runner2d')) {
    checks.push({ check: 'no hazards', expected: 'false', actual: String(plan.hazards), pass: plan.hazards === false });
  }
  const lang = language || detectGameLanguage(prompt);
  checks.push({ check: 'language', expected: lang, actual: PERSIAN.test(`${plan.title}${plan.itemLabel}${plan.winText}`) ? 'fa' : 'en', pass: (lang === 'fa') === PERSIAN.test(`${plan.title}${plan.itemLabel}${plan.winText}`) });
  return summarize(checks);
}

/** Does an edited plan show every applied edit (compared with its parent)? */
export function promptMatchForEdit(parent: GamePlan, plan: GamePlan, ops: EditOp[], applied: string[], layout?: { collectibles?: number }): PromptMatch {
  const checks: MatchCheck[] = [];
  const push = (check: string, expected: string, actual: string, pass: boolean): void => { checks.push({ check, expected, actual, pass }); };
  for (const op of ops) {
    switch (op.kind) {
      case 'genre': push('genre', op.genre, plan.genre, plan.genre === op.genre); break;
      case 'speed': {
        const before = parent.genre === 'arena3d' && plan.genre === 'arena3d' ? parent.playerSpeed : parent.speedStep;
        const after = plan.genre === 'arena3d' ? plan.playerSpeed : plan.speedStep;
        push(op.delta > 0 ? 'faster' : 'slower', op.delta > 0 ? `> ${before}` : `< ${before}`, String(after), op.delta > 0 ? after > before : after < before);
        break;
      }
      case 'jump': {
        if (plan.genre === 'topdown_shooter2d') break;
        const before = plan.genre === 'arena3d' ? parent.jumpVelocity : parent.jumpStep;
        const after = plan.genre === 'arena3d' ? plan.jumpVelocity : plan.jumpStep;
        push(op.delta > 0 ? 'higher jump' : 'lower jump', op.delta > 0 ? `> ${before}` : `< ${before}`, String(after), op.delta > 0 ? after > before : after < before);
        break;
      }
      case 'enemies':
        if (plan.genre === 'topdown_shooter2d') {
          const before = parent.enemyStep * 10 + parent.waves;
          const after = plan.enemyStep * 10 + plan.waves;
          push(op.delta > 0 ? 'more enemies' : 'fewer enemies', op.delta > 0 ? 'more' : 'fewer', `step ${plan.enemyStep}, waves ${plan.waves}`, op.delta > 0 ? after > before : after < before);
        }
        break;
      case 'enemies_off':
        push('no enemies', 'not topdown_shooter2d', plan.genre, plan.genre !== 'topdown_shooter2d');
        break;
      case 'difficulty': {
        const order = ['easy', 'normal', 'hard'];
        const d = order.indexOf(plan.difficulty) - order.indexOf(parent.difficulty);
        if (!(op.delta > 0 && parent.difficulty === 'hard') && !(op.delta < 0 && parent.difficulty === 'easy')) {
          push(op.delta > 0 ? 'harder' : 'easier', op.delta > 0 ? 'harder' : 'easier', plan.difficulty, Math.sign(d) === op.delta);
        }
        break;
      }
      case 'count':
        if (plan.genre !== 'topdown_shooter2d') {
          const want = Math.max(3, Math.min(30, op.value));
          const actual = layout?.collectibles ?? plan.collectibleCount;
          push('count', String(want), String(actual), actual === want);
        }
        break;
      case 'color': {
        const key = op.target === 'world' ? 'sky' : op.target;
        push(`colour ${op.target}`, op.name, plan.colors[key], plan.colors[key] !== parent.colors[key] || plan.colors[key] === op.hex);
        break;
      }
      case 'mood': {
        const before = luminance(parent.colors.sky);
        const after = luminance(plan.colors.sky);
        push(op.value, op.value === 'night' ? 'darker sky' : 'brighter sky', after.toFixed(2), op.value === 'night' ? after < before || after < 0.08 : after > before || after > 0.6);
        break;
      }
      case 'timer': push(op.on ? 'timer' : 'no timer', op.on ? '> 0' : '0', String(plan.timeLimitSeconds), op.on ? plan.timeLimitSeconds > 0 || plan.genre === 'runner2d' || plan.genre === 'topdown_shooter2d' : plan.timeLimitSeconds === 0); break;
      case 'hazards':
        if (plan.genre === 'platformer2d' || plan.genre === 'runner2d') push(op.on ? 'hazards' : 'no hazards', String(op.on), String(plan.hazards), plan.hazards === op.on);
        break;
      default:
        break;
    }
  }
  if (!ops.length && applied.length) push('model patch', `${applied.length} change(s)`, applied.join(', '), true);
  return summarize(checks);
}
