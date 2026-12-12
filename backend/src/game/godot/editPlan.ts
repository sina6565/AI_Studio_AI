/**
 * Prompt-based iteration of an existing game (game_edit jobs).
 *
 * A deterministic parser turns an edit prompt in English or Persian ("faster",
 * "سریع‌تر", "دشمن بیشتر", "رنگ آبی", "۲۰ تا ستاره", "پرش بلندتر", "شب",
 * "without enemies"…) into small typed edit operations, which are applied to
 * the parent game's DATA plan within the same zod bounds as a new plan. When
 * the parser finds nothing and a free text model is configured, the model may
 * propose a data-only patch (validated by zod, never code). The edited plan is
 * then rebuilt through every gate (layout validation, self-test, export, soak).
 */
import { z } from 'zod';
import {
  DEFAULT_THEME, GAME_GENRES, GameGenre, GamePlan, THEMES, gameColorsSchema, gamePlanSchema, genreSignal,
} from './gamePlan';
import { normalizeDigits, readPromptIntent } from './promptIntent';

export type ColorTarget = 'world' | 'player' | 'sky' | 'item' | 'floor';

export type EditOp =
  | { kind: 'speed'; delta: 1 | -1 }
  | { kind: 'jump'; delta: 1 | -1 }
  | { kind: 'enemies'; delta: 1 | -1 }
  | { kind: 'enemies_off' }
  | { kind: 'difficulty'; delta: 1 | -1 }
  | { kind: 'count'; value: number; noun: string }
  | { kind: 'color'; target: ColorTarget; hex: string; name: string }
  | { kind: 'mood'; value: 'night' | 'day' }
  | { kind: 'length'; delta: 1 | -1 }
  | { kind: 'lives'; delta: 1 | -1 }
  | { kind: 'timer'; on: boolean }
  | { kind: 'hazards'; on: boolean }
  | { kind: 'genre'; genre: GameGenre }
  | { kind: 'theme'; theme: string };

export const gameEditInputSchema = z.object({
  parentJobId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  prompt: z.string().trim().min(2).max(500),
  /** Set by the server from the parent's history, never by the client. */
  rootJobId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/).optional(),
}).strict();
export type GameEditInput = z.infer<typeof gameEditInputSchema>;

/** Client-facing schema (rootJobId is server-side only). */
export const gameEditRequestSchema = gameEditInputSchema.omit({ rootJobId: true });

const AR = '\\u0621-\\u064A\\u0671-\\u06D3';
/** Persian word at a word start (JavaScript \b does not work for Arabic script). */
const fa = (word: string, allowSuffix = true): string => `(?<![${AR}])${word}${allowSuffix ? '' : `(?![${AR}])`}`;
const rx = (parts: string[]): RegExp => new RegExp(parts.join('|'), 'i');
const TAR = '(?:\\u200C|\\s)?تر';

const P = {
  faster: rx(['\\bfaster\\b', '\\bquicker\\b', '\\bspeed (?:it )?up\\b', '\\bmore speed\\b', '\\bspeedier\\b', fa(`سریع${TAR}`), fa(`تند${TAR}`), fa('سرعت (?:را )?(?:بیشتر|زیاد)'), fa('پرسرعت')]),
  slower: rx(['\\bslower\\b', '\\bslow (?:it )?down\\b', '\\bless speed\\b', fa(`آهسته${TAR}`), fa(`کند${TAR}`), fa(`یواش${TAR}`), fa('سرعت (?:را )?(?:کمتر|کم)')]),
  jumpUp: rx(['\\bjumps? (?:higher|further|farther|more|bigger)\\b', '\\b(?:higher|bigger|longer|stronger) jumps?\\b', '\\bsuper jump\\b',
    fa(`پرش (?:بلند${TAR}|بیشتر|قوی${TAR}|بلند)`), fa(`بلند${TAR} بپر`), fa('بیشتر بپر')]),
  jumpDown: rx(['\\bjumps? lower\\b', '\\b(?:lower|smaller|shorter|weaker) jumps?\\b', fa(`پرش (?:کوتاه${TAR}|کمتر|ضعیف${TAR})`)]),
  moreEnemies: rx(['\\bmore (?:enem(?:y|ies)|monsters|zombies|aliens|foes)\\b', '\\b(?:enem(?:y|ies)|monsters|zombies) (?:more|x2|double)\\b', fa('دشمن[\\u0600-\\u06FF\\u200C]* (?:بیشتر|زیاد)'), fa('دشمن(?:\\u200C|\\s)?های بیشتر'), fa('هیولا[\\u0600-\\u06FF\\u200C]* بیشتر')]),
  fewerEnemies: rx(['\\b(?:fewer|less) (?:enem(?:y|ies)|monsters|zombies|aliens|foes)\\b', fa('دشمن[\\u0600-\\u06FF\\u200C]* کمتر'), fa('دشمن(?:\\u200C|\\s)?های کمتر')]),
  harder: rx(['\\bharder\\b', '\\bmore (?:difficult|challenging)\\b', '\\btougher\\b', fa(`سخت${TAR}`), fa(`دشوار${TAR}`), fa(`چالشی${TAR}`)]),
  easier: rx(['\\beasier\\b', '\\bsimpler\\b', '\\bless (?:difficult|hard)\\b', fa(`آسان${TAR}`), fa(`ساده${TAR}`), fa(`راحت${TAR}`)]),
  night: rx(['\\bnight(?:time)?\\b', '\\bat night\\b', '\\bdarker\\b', '\\bdark mode\\b', fa('شب(?:انه)?', false), fa('تاریک'), fa('نیمه\\u200C?شب')]),
  day: rx(['\\bday(?:time|light)?\\b', '\\bbrighter\\b', '\\bsunny\\b', fa('روز', false), fa(`روشن${TAR}`), fa('آفتابی')]),
  longer: rx(['\\blonger\\b', '\\bbigger (?:level|map|arena)\\b', '\\bmore (?:platforms|levels?)\\b', fa(`طولانی${TAR}`), fa(`بزرگ${TAR}`), fa(`دراز${TAR}`)]),
  shorter: rx(['\\bshorter (?:level|game|map)\\b', '\\bsmaller (?:level|map|arena)\\b', '\\bshorter\\b(?! jump)', fa(`کوتاه${TAR}(?! بپر)`), fa(`کوچک${TAR}`)]),
  moreLives: rx(['\\bmore lives\\b', '\\bextra lives?\\b', fa('(?:جان|جون)[\\u0600-\\u06FF\\u200C]* (?:بیشتر|اضافه)')]),
  fewerLives: rx(['\\bfewer lives\\b', '\\bless lives\\b', '\\bone life\\b', fa('(?:جان|جون)[\\u0600-\\u06FF\\u200C]* کمتر')]),
  timerOn: rx(['\\badd (?:a )?(?:timer|time limit|countdown)\\b', '\\bwith (?:a )?(?:timer|time limit)\\b', '\\btimed\\b', fa('تایمر (?:بگذار|اضافه)'), fa('زمان\\u200C?دار'), fa('با زمان'), fa('محدودیت زمان')]),
  hazardsOn: rx(['\\b(?:add|more) (?:spikes|traps|hazards|obstacles)\\b', fa('(?:تله|خار|مانع)[\\u0600-\\u06FF\\u200C]* (?:اضافه|بیشتر|بگذار)')]),
};

/** Colour words (English + Persian) → vetted palette colour. */
const COLORS: Array<{ name: string; re: RegExp; hex: string }> = [
  { name: 'blue', re: rx(['\\bblue\\b', fa('آبی')]), hex: '#2f7bff' },
  { name: 'red', re: rx(['\\bred\\b', fa('قرمز'), fa('سرخ')]), hex: '#e5383b' },
  { name: 'green', re: rx(['\\bgreen\\b', fa('سبز')]), hex: '#2fbf5a' },
  { name: 'yellow', re: rx(['\\byellow\\b', fa('زرد')]), hex: '#ffd23f' },
  { name: 'purple', re: rx(['\\bpurple\\b', '\\bviolet\\b', fa('بنفش'), fa('ارغوانی')]), hex: '#8e44ff' },
  { name: 'pink', re: rx(['\\bpink\\b', fa('صورتی')]), hex: '#ff5fa2' },
  { name: 'orange', re: rx(['\\borange\\b', fa('نارنجی')]), hex: '#ff8c1a' },
  { name: 'white', re: rx(['\\bwhite\\b', fa('سفید')]), hex: '#f4f6fb' },
  { name: 'black', re: rx(['\\bblack\\b', fa('مشکی'), fa('سیاه')]), hex: '#14161c' },
  { name: 'gold', re: rx(['\\bgold(?:en)?\\b', fa('طلایی')]), hex: '#ffc83d' },
  { name: 'cyan', re: rx(['\\bcyan\\b', '\\bturquoise\\b', fa('فیروزه\\u200C?ای')]), hex: '#22d3ee' },
];

const TARGETS: Array<{ target: ColorTarget; re: RegExp }> = [
  { target: 'player', re: rx(['\\bplayer\\b', '\\bcharacter\\b', '\\bhero\\b', fa('بازیکن'), fa('شخصیت'), fa('قهرمان'), fa('کاراکتر')]) },
  { target: 'sky', re: rx(['\\bsky\\b', '\\bbackground\\b', fa('آسمان'), fa('پس\\u200C?زمینه')]) },
  { target: 'floor', re: rx(['\\bfloor\\b', '\\bground\\b', '\\bplatforms?\\b', fa('زمین'), fa('سکو'), fa('کف')]) },
  { target: 'item', re: rx(['\\bitems?\\b', '\\bcoins?\\b', '\\bpickups?\\b', '\\bcollectibles?\\b', fa('آیتم'), fa('سکه'), fa('جایزه')]) },
];

/** Parse an edit prompt into edit operations (deterministic, no model). */
export function parseEditPrompt(prompt: string): EditOp[] {
  const intent = readPromptIntent(prompt);
  const text = normalizeDigits(intent.positive);
  const ops: EditOp[] = [];
  const add = (op: EditOp): void => { if (!ops.some((o) => JSON.stringify(o) === JSON.stringify(op))) ops.push(op); };

  // Negated concepts ("without enemies", "بدون دشمن", "no timer", "بدون تله").
  if (intent.negated.has('enemies') || intent.negated.has('shooting')) add({ kind: 'enemies_off' });
  if (intent.negated.has('timer')) add({ kind: 'timer', on: false });
  if (intent.negated.has('hazards')) add({ kind: 'hazards', on: false });

  if (P.jumpUp.test(text)) add({ kind: 'jump', delta: 1 });
  else if (P.jumpDown.test(text)) add({ kind: 'jump', delta: -1 });
  if (P.faster.test(text)) add({ kind: 'speed', delta: 1 });
  else if (P.slower.test(text)) add({ kind: 'speed', delta: -1 });
  if (P.moreEnemies.test(text)) add({ kind: 'enemies', delta: 1 });
  else if (P.fewerEnemies.test(text)) add({ kind: 'enemies', delta: -1 });
  if (P.harder.test(text)) add({ kind: 'difficulty', delta: 1 });
  else if (P.easier.test(text)) add({ kind: 'difficulty', delta: -1 });
  if (P.night.test(text)) add({ kind: 'mood', value: 'night' });
  else if (P.day.test(text)) add({ kind: 'mood', value: 'day' });
  if (P.longer.test(text)) add({ kind: 'length', delta: 1 });
  else if (P.shorter.test(text)) add({ kind: 'length', delta: -1 });
  if (P.moreLives.test(text)) add({ kind: 'lives', delta: 1 });
  else if (P.fewerLives.test(text)) add({ kind: 'lives', delta: -1 });
  if (P.timerOn.test(text) && !intent.negated.has('timer')) add({ kind: 'timer', on: true });
  if (P.hazardsOn.test(text) && !intent.negated.has('hazards')) add({ kind: 'hazards', on: true });

  // "20 stars", "۲۰ تا ستاره", "collect 15 gems"
  const count = text.match(/(?:^|[^\d])(\d{1,2})\s*(?:تا|عدد|x)?\s*([A-Za-z\u0600-\u06FF\u200C]+)/);
  if (count) {
    const value = Number(count[1]);
    const noun = count[2];
    if (!/^(?:sec|secs|seconds?|s|ثانیه|دقیقه|minutes?|lives?|جان|waves?|موج|levels?|مرحله|enem(?:y|ies)|دشمن[\u0600-\u06FF\u200C]*)$/i.test(noun)) {
      add({ kind: 'count', value, noun });
    }
  }

  // Colours: "رنگ آبی", "blue player", "make the sky purple".
  for (const color of COLORS) {
    const m = color.re.exec(text);
    if (!m) continue;
    // The target named nearest to the colour word (default: the whole world palette).
    let target: ColorTarget = 'world';
    let bestDistance = Infinity;
    for (const t of TARGETS) {
      const tm = t.re.exec(text);
      if (tm && Math.abs(tm.index - m.index) < bestDistance && Math.abs(tm.index - m.index) < 30) { bestDistance = Math.abs(tm.index - m.index); target = t.target; }
    }
    add({ kind: 'color', target, hex: color.hex, name: color.name });
  }

  // Genre switch only on a strong genre word ("make it a runner", "پلتفرمر کن").
  const signal = genreSignal(prompt);
  if (signal.score >= 3) add({ kind: 'genre', genre: signal.genre });

  // A new world theme ("make it space", "در کویر") when no colour was asked for.
  if (!ops.some((o) => o.kind === 'color')) {
    const theme = THEMES.find((th) => th.keys.test(intent.positive));
    const countNoun = ops.find((o) => o.kind === 'count') as Extract<EditOp, { kind: 'count' }> | undefined;
    if (theme && !(countNoun && theme.keys.test(countNoun.noun) && !theme.keys.test(intent.positive.replace(countNoun.noun, '')))) {
      add({ kind: 'theme', theme: theme.item });
    }
  }
  return ops;
}

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Relative luminance 0..1 of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const ORDER: GamePlan['difficulty'][] = ['easy', 'normal', 'hard'];
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface EditResult {
  plan: GamePlan;
  applied: string[];
  ignored: Array<{ op: string; reason: string }>;
  ops: EditOp[];
}

/** Apply edit operations to a plan. Every change stays inside the plan schema's bounds. */
export function applyEdits(parent: GamePlan, ops: EditOp[], language: 'en' | 'fa'): EditResult {
  let plan: GamePlan = { ...parent, colors: { ...parent.colors } };
  const applied: string[] = [];
  const ignored: Array<{ op: string; reason: string }> = [];
  const skip = (op: EditOp, reason: string): void => { ignored.push({ op: op.kind, reason }); };
  // Genre first, so the other edits apply to the new genre.
  const ordered = [...ops.filter((o) => o.kind === 'genre'), ...ops.filter((o) => o.kind !== 'genre')];
  for (const op of ordered) {
    const g = plan.genre;
    const is2dSide = g === 'platformer2d' || g === 'runner2d';
    switch (op.kind) {
      case 'genre':
        if (op.genre === g) { skip(op, `already a ${g} game`); break; }
        plan.genre = op.genre;
        if (op.genre === 'topdown_shooter2d' || op.genre === 'runner2d') plan.timeLimitSeconds = 0;
        applied.push(`genre → ${op.genre}`);
        break;
      case 'speed':
        if (g === 'arena3d') {
          const next = clamp(Math.round((plan.playerSpeed + op.delta * 1.5) * 10) / 10, 3, 12);
          if (next === plan.playerSpeed) { skip(op, 'speed is already at its limit'); break; }
          plan.playerSpeed = next;
        } else {
          const next = clamp(plan.speedStep + op.delta, -2, 3);
          if (next === plan.speedStep) { skip(op, 'speed is already at its limit'); break; }
          plan.speedStep = next;
        }
        applied.push(op.delta > 0 ? 'faster' : 'slower');
        break;
      case 'jump':
        if (g === 'topdown_shooter2d') { skip(op, 'the top-down shooter has no jumping'); break; }
        if (g === 'arena3d') {
          const next = clamp(plan.jumpVelocity + op.delta, 0, 10);
          if (next === plan.jumpVelocity) { skip(op, 'jump is already at its limit'); break; }
          plan.jumpVelocity = next;
        } else {
          const next = clamp(plan.jumpStep + op.delta, -2, 3);
          if (next === plan.jumpStep) { skip(op, 'jump is already at its limit'); break; }
          plan.jumpStep = next;
        }
        applied.push(op.delta > 0 ? 'higher jump' : 'lower jump');
        break;
      case 'enemies':
        if (is2dSide) {
          // Side-view games have hazards instead of enemies.
          if (op.delta > 0 && !plan.hazards) { plan.hazards = true; applied.push('more hazards'); break; }
          const index = ORDER.indexOf(plan.difficulty);
          const next = ORDER[clamp(index + op.delta, 0, 2)];
          if (next === plan.difficulty) { skip(op, `hazards are already at their ${op.delta > 0 ? 'most' : 'fewest'}`); break; }
          plan.difficulty = next;
          applied.push(op.delta > 0 ? 'more hazards' : 'fewer hazards');
          break;
        }
        if (g !== 'topdown_shooter2d') { skip(op, 'this game has no enemies'); break; }
        {
          const step = clamp(plan.enemyStep + op.delta, -2, 3);
          const waves = clamp(plan.waves + op.delta, 1, 6);
          if (step === plan.enemyStep && waves === plan.waves) { skip(op, 'enemy count is already at its limit'); break; }
          plan.enemyStep = step;
          plan.waves = waves;
        }
        applied.push(op.delta > 0 ? 'more enemies' : 'fewer enemies');
        break;
      case 'enemies_off':
        if (g === 'topdown_shooter2d') { skip(op, 'a shooter needs enemies; ask for another genre (for example a platformer)'); break; }
        if (is2dSide) {
          if (!plan.hazards) { skip(op, 'the level already has no hazards'); break; }
          plan.hazards = false;
          applied.push('no enemies or hazards');
          break;
        }
        skip(op, 'this game has no enemies');
        break;
      case 'difficulty': {
        const index = ORDER.indexOf(plan.difficulty);
        const next = ORDER[clamp(index + op.delta, 0, 2)];
        if (next === plan.difficulty) { skip(op, `already the ${op.delta > 0 ? 'hardest' : 'easiest'} difficulty`); break; }
        plan.difficulty = next;
        if (g === 'arena3d') {
          plan.obstacleCount = clamp(plan.obstacleCount + op.delta * 3, 0, 20);
          if (op.delta > 0 && plan.timeLimitSeconds > 0) plan.timeLimitSeconds = clamp(Math.round(plan.timeLimitSeconds * 0.8), 10, 600);
        }
        plan.lives = clamp(plan.lives - op.delta, 1, 9);
        applied.push(`difficulty → ${next}`);
        break;
      }
      case 'count': {
        if (g === 'topdown_shooter2d') { skip(op, 'the shooter has no collectibles'); break; }
        const value = clamp(op.value, 3, 30);
        plan.collectibleCount = value;
        if (g === 'arena3d' && value > 15) plan.arenaSize = Math.max(plan.arenaSize, 36);
        const theme = THEMES.find((th) => th.keys.test(op.noun));
        if (theme) plan.itemLabel = language === 'fa' ? theme.itemFa : theme.item;
        applied.push(`${value} ${theme ? plan.itemLabel : 'items'}${value !== op.value ? ` (limit 3–30)` : ''}`);
        break;
      }
      case 'color': {
        const c = plan.colors;
        if (op.target === 'player') c.player = op.hex;
        else if (op.target === 'item') c.item = op.hex;
        else if (op.target === 'sky') c.sky = mix(op.hex, '#000000', 0.25);
        else if (op.target === 'floor') { c.floor = op.hex; c.wall = mix(op.hex, '#000000', 0.3); }
        else {
          c.sky = mix(c.sky, op.hex, 0.65);
          c.floor = mix(c.floor, op.hex, 0.45);
          c.wall = mix(c.wall, op.hex, 0.45);
          c.obstacle = mix(c.obstacle, op.hex, 0.35);
          c.light = mix(c.light, op.hex, 0.15);
        }
        applied.push(`${op.target === 'world' ? 'colour' : op.target} → ${op.name}`);
        break;
      }
      case 'mood': {
        const c = plan.colors;
        if (op.value === 'night') {
          c.sky = mix(c.sky, '#050816', 0.85);
          c.light = mix(c.light, '#8fa6ff', 0.5);
          c.floor = mix(c.floor, '#000000', 0.45);
          c.wall = mix(c.wall, '#000000', 0.45);
          c.obstacle = mix(c.obstacle, '#000000', 0.3);
          plan.fog = true;
        } else {
          c.sky = mix(c.sky, '#8fd0ff', 0.75);
          c.light = mix(c.light, '#fff6e0', 0.6);
          c.floor = mix(c.floor, '#ffffff', 0.2);
          c.wall = mix(c.wall, '#ffffff', 0.2);
        }
        applied.push(op.value);
        break;
      }
      case 'length':
        if (g === 'topdown_shooter2d') {
          const waves = clamp(plan.waves + op.delta, 1, 6);
          if (waves === plan.waves) { skip(op, 'wave count is already at its limit'); break; }
          plan.waves = waves;
        } else if (g === 'arena3d') {
          const size = clamp(plan.arenaSize + op.delta * 8, 12, 60);
          if (size === plan.arenaSize) { skip(op, 'arena size is already at its limit'); break; }
          plan.arenaSize = size;
        } else {
          const len = clamp(plan.levelLength + op.delta * 4, 6, 30);
          if (len === plan.levelLength) { skip(op, 'level length is already at its limit'); break; }
          plan.levelLength = len;
        }
        applied.push(op.delta > 0 ? 'longer' : 'shorter');
        break;
      case 'lives':
        if (g === 'arena3d') { skip(op, 'the 3D arena has no lives'); break; }
        if (g === 'topdown_shooter2d') { skip(op, 'the shooter uses health, not lives'); break; }
        {
          const lives = clamp(plan.lives + op.delta * 2, 1, 9);
          if (lives === plan.lives) { skip(op, 'lives are already at their limit'); break; }
          plan.lives = lives;
        }
        applied.push(op.delta > 0 ? 'more lives' : 'fewer lives');
        break;
      case 'timer':
        if (!op.on) {
          if (plan.timeLimitSeconds === 0) { skip(op, 'there is no timer'); break; }
          plan.timeLimitSeconds = 0;
          applied.push('no timer');
        } else {
          if (g === 'runner2d' || g === 'topdown_shooter2d') { skip(op, `the ${g} genre has no timer`); break; }
          if (plan.timeLimitSeconds > 0) { skip(op, 'the game already has a timer'); break; }
          plan.timeLimitSeconds = Math.max(g === 'platformer2d' ? 60 : 30, plan.collectibleCount * 6);
          applied.push('timer');
        }
        break;
      case 'hazards':
        if (!is2dSide) { skip(op, 'only side-view games have hazards'); break; }
        if (plan.hazards === op.on) { skip(op, op.on ? 'the level already has hazards' : 'the level already has no hazards'); break; }
        plan.hazards = op.on;
        applied.push(op.on ? 'hazards' : 'no hazards');
        break;
      case 'theme': {
        const theme = THEMES.find((th) => th.item === op.theme) || DEFAULT_THEME;
        plan.colors = { ...theme.colors };
        plan.itemLabel = language === 'fa' ? theme.itemFa : theme.item;
        plan.itemShape = theme.shape;
        plan.fog = theme.fog;
        applied.push(`world → ${theme.item.toLowerCase()}`);
        break;
      }
      default:
        break;
    }
  }
  plan = gamePlanSchema.parse(plan);
  return { plan, applied, ignored, ops };
}

// ------------------------------------------------------------ model patch

/** A data-only patch the model may return: any subset of the plan's keys (colours may be partial). */
export function patchSchema() {
  const shape = { ...gamePlanSchema.shape, colors: gameColorsSchema.partial().strict() };
  return z.object(shape).partial().strict();
}

export const EDIT_SYSTEM_PROMPT = `You edit a small browser game for SINA AI STUDIO. You get the current game plan (JSON) and the user's
change request (English or Persian). Return ONLY one JSON object containing just the plan keys that must change, with
values in the same format and bounds as the current plan (colours "#RRGGBB"; you may give only some colour keys).
Allowed keys: ${Object.keys(gamePlanSchema.shape).join(', ')}. genre is one of ${GAME_GENRES.join(', ')}.
Text shown in the game must stay in the game's language. Never include code or prose. If nothing should change, return {}.`;

export function editUserPrompt(plan: GamePlan, prompt: string): string {
  return `Current plan:\n${JSON.stringify(plan)}\nChange request:\n"""${prompt.slice(0, 500)}"""\nReturn the JSON patch now.`;
}

/** Validate and merge a model patch; returns null when the patch is invalid or empty. */
export function applyModelPatch(parent: GamePlan, raw: unknown): { plan: GamePlan; changed: string[] } | null {
  const parsed = patchSchema().safeParse(raw);
  if (!parsed.success || !raw || typeof raw !== 'object') return null;
  // zod 4 fills .default() values even inside .partial(): keep only the keys the model actually sent.
  const sent = new Set(Object.keys(raw as Record<string, unknown>));
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => sent.has(k))) as Partial<GamePlan> & { colors?: Partial<GamePlan['colors']> };
  const merged = { ...parent, ...patch, colors: { ...parent.colors, ...(patch.colors || {}) } };
  const valid = gamePlanSchema.safeParse(merged);
  if (!valid.success) return null;
  const changed = (Object.keys(patch) as Array<keyof GamePlan>).filter((k) => JSON.stringify(parent[k]) !== JSON.stringify(valid.data[k]));
  if (!changed.length) return null;
  return { plan: valid.data, changed };
}

