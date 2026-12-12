/**
 * One-prompt game plan for the Godot builder (E1).
 *
 * The model (when a free text provider is available) only fills a small,
 * zod-validated DATA plan; scene construction uses SINA's vetted script
 * templates. Without a provider, or when the model answer is invalid, a
 * deterministic keyword planner produces the plan, so the build never
 * depends on an LLM being up.
 */
import { z } from 'zod';
import { normalizeDigits, readPromptIntent } from './promptIntent';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const gamePromptInputSchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  engine: z.enum(['godot4', 'auto']).default('auto'),
  language: z.enum(['en', 'fa', 'auto']).default('auto'),
}).strict();
export type GamePromptInput = z.infer<typeof gamePromptInputSchema>;

export function isGamePromptInput(value: unknown): boolean {
  return !!value && typeof value === 'object' && typeof (value as any).prompt === 'string' && !Array.isArray((value as any).scenes);
}

/** Game genres SINA can build from one prompt (all from vetted templates). */
export const GAME_GENRES = ['arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d'] as const;
export type GameGenre = (typeof GAME_GENRES)[number];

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

export function gameText(max: number): z.ZodEffects<z.ZodString, string, string> {
  return z.string().trim().min(1).max(max)
    .refine(isSafeGameText, 'only English/Persian letters, digits, spaces, ZWNJ and simple punctuation (no control or BiDi characters)');
}

export const gameColorsSchema = z.object({
  sky: hex, floor: hex, wall: hex, player: hex, item: hex, obstacle: hex, light: hex,
}).strict();

export const gamePlanSchema = z.object({
  genre: z.enum(GAME_GENRES).default('arena3d'),
  title: gameText(60),
  tagline: z.string().trim().max(160).default(''),
  itemLabel: gameText(20),
  winText: gameText(40),
  loseText: gameText(40).optional(),
  colors: gameColorsSchema,
  collectibleCount: z.number().int().min(3).max(30),
  obstacleCount: z.number().int().min(0).max(20),
  arenaSize: z.number().int().min(12).max(60),
  playerSpeed: z.number().min(3).max(12),
  jumpVelocity: z.number().min(0).max(10),
  timeLimitSeconds: z.number().int().min(0).max(600),
  itemShape: z.enum(['sphere', 'torus', 'box', 'prism']),
  fog: z.boolean(),
  /** 2D genres: physics and enemy numbers come from SINA presets per difficulty, never from the model. */
  difficulty: z.enum(['easy', 'normal', 'hard']).default('normal'),
  /** platformer2d: number of platforms; runner2d: finish distance in tens of metres. */
  levelLength: z.number().int().min(6).max(30).default(12),
  /** topdown_shooter2d: number of enemy waves. */
  waves: z.number().int().min(1).max(6).default(3),
  lives: z.number().int().min(1).max(9).default(3),
  /**
   * Edit steps (prompt-based iteration). Small bounded integers that scale SINA's
   * vetted presets (2D run/move and enemy speed, jump impulse, enemies per wave);
   * every 2D layout is still generated and validated with the scaled numbers.
   */
  speedStep: z.number().int().min(-2).max(3).default(0),
  jumpStep: z.number().int().min(-2).max(3).default(0),
  enemyStep: z.number().int().min(-2).max(3).default(0),
  /** Side-view genres: false = no spikes/blocks on the level ("without traps"). */
  hazards: z.boolean().default(true),
}).strict();
export type GamePlan = z.infer<typeof gamePlanSchema>;

export type BackdropStyle = 'stars' | 'hills' | 'dunes' | 'waves' | 'city';

export interface Theme {
  keys: RegExp;
  item: string;
  /** Persian plural for the pickups and a short Persian name of the world. */
  itemFa: string;
  worldFa: string;
  backdrop: BackdropStyle;
  shape: GamePlan['itemShape'];
  colors: GamePlan['colors'];
  fog: boolean;
}

export const THEMES: Theme[] = [
  { keys: /space|galax|star|planet|cosmic|فضا|کهکشان|ستاره|سیاره/i, item: 'Stars', itemFa: 'ستاره‌ها', worldFa: 'فضا', backdrop: 'stars', shape: 'prism', fog: false,
    colors: { sky: '#05060f', floor: '#1c1f3a', wall: '#2c2f5a', player: '#7fd8ff', item: '#ffe066', obstacle: '#8a5cff', light: '#cfe0ff' } },
  { keys: /lava|fire|volcan|hell|dragon|آتش|گدازه|آتشفشان|اژدها/i, item: 'Embers', itemFa: 'اخگرها', worldFa: 'آتشفشان', backdrop: 'hills', shape: 'sphere', fog: true,
    colors: { sky: '#1a0603', floor: '#3a1408', wall: '#5a1c0c', player: '#ffd27a', item: '#ff5a1f', obstacle: '#7a2a10', light: '#ffb080' } },
  { keys: /forest|jungle|tree|nature|garden|جنگل|درخت|باغ|طبیعت/i, item: 'Seeds', itemFa: 'دانه‌ها', worldFa: 'جنگل', backdrop: 'hills', shape: 'sphere', fog: true,
    colors: { sky: '#9fd3ff', floor: '#2f6b2f', wall: '#4b3621', player: '#ffcc66', item: '#b6ff5c', obstacle: '#3d5c2a', light: '#fff4d6' } },
  { keys: /ocean|sea|water|underwater|beach|island|دریا|اقیانوس|آب(?!\u200C?نبات)|جزیره|ساحل/i, item: 'Pearls', itemFa: 'مرواریدها', worldFa: 'دریا', backdrop: 'waves', shape: 'sphere', fog: true,
    colors: { sky: '#0b3d5c', floor: '#e8d7a5', wall: '#2a7a8c', player: '#ff8a5c', item: '#f2f7ff', obstacle: '#1f5f7a', light: '#d6f2ff' } },
  { keys: /snow|ice|winter|frozen|arctic|برف|یخ|زمستان/i, item: 'Crystals', itemFa: 'کریستال‌ها', worldFa: 'سرزمین یخ', backdrop: 'hills', shape: 'prism', fog: true,
    colors: { sky: '#cfe6ff', floor: '#f4f8ff', wall: '#9cc4e8', player: '#e2463b', item: '#5ad1ff', obstacle: '#a7c7e7', light: '#ffffff' } },
  { keys: /desert|sand|egypt|pyramid|بیابان|کویر|شن|هرم/i, item: 'Relics', itemFa: 'گنجینه‌ها', worldFa: 'کویر', backdrop: 'dunes', shape: 'box', fog: false,
    colors: { sky: '#f2c98a', floor: '#d9a95f', wall: '#b07a3a', player: '#3a6ea5', item: '#ffd700', obstacle: '#a06a32', light: '#fff1d0' } },
  { keys: /city|cyber|neon|robot|future|شهر|سایبر|نئون|ربات|آینده/i, item: 'Chips', itemFa: 'تراشه‌ها', worldFa: 'شهر نئونی', backdrop: 'city', shape: 'box', fog: false,
    colors: { sky: '#0a0018', floor: '#15102a', wall: '#ff2bd6', player: '#29f0ff', item: '#39ff88', obstacle: '#5b2bff', light: '#e6d9ff' } },
  { keys: /candy|sweet|cake|kids|cute|آبنبات|شیرینی|کیک|کودک/i, item: 'Candies', itemFa: 'آب‌نبات‌ها', worldFa: 'سرزمین شیرینی', backdrop: 'hills', shape: 'torus', fog: false,
    colors: { sky: '#ffe3f1', floor: '#ffd1e8', wall: '#ff9ec7', player: '#7a5cff', item: '#ff4f9a', obstacle: '#ffb3d1', light: '#ffffff' } },
];

export const DEFAULT_THEME: Theme = {
  keys: /$^/, item: 'Cores', itemFa: 'هسته‌ها', worldFa: 'سینا', backdrop: 'stars', shape: 'torus', fog: false,
  colors: { sky: '#0d1424', floor: '#22324d', wall: '#3a5a8c', player: '#ffd166', item: '#4cc9f0', obstacle: '#ef476f', light: '#ffffff' },
};

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function detectGameLanguage(prompt: string): 'en' | 'fa' {
  return /[\u0600-\u06FF]/.test(prompt) ? 'fa' : 'en';
}

/** Persian/English digits → number, used for "collect 12 stars". */
export function findCount(prompt: string): number | null {
  const normalized = normalizeDigits(prompt);
  const match = normalized.match(/(?:^|\s)(\d{1,2})\s+[A-Za-z\u0600-\u06FF]/);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 3 && value <= 30 ? value : null;
}

/** Theme (colours, pickups, backdrop) matched from the prompt's keywords. */
export function themeForPrompt(prompt: string): Theme {
  return THEMES.find((candidate) => candidate.keys.test(prompt)) || DEFAULT_THEME;
}

/** Persian word that must not continue an unrelated longer word (JS \b does not work for Arabic script). */
function fa(word: string, allowSuffix = true): string {
  return `(?<![\u0600-\u06FF])${word}${allowSuffix ? '' : '(?![\u0600-\u06FF])'}`;
}

interface GenreRule { genre: GameGenre; strong: RegExp; weak?: RegExp }

/**
 * Keyword genre detection (English + Persian). Strong keywords name the genre
 * ("platformer", "شوتر"); weak ones only hint at it ("jump", "دشمن"). The
 * genre with the highest score wins; "3D" forces the 3D arena.
 */
const GENRE_RULES: GenreRule[] = [
  {
    genre: 'runner2d',
    strong: new RegExp(['runner', 'endless', 'auto[- ]?run', 'infinite run', 'temple run', 'subway', 'dash game', 'running game',
      fa('دونده'), fa('دویدن'), fa('بی\u200C?پایان'), fa('رانر')].join('|'), 'i'),
    weak: new RegExp(['\\brun\\b', '\\brunning\\b', 'escape', 'chase', fa('فرار'), fa('بدو', false), fa('تعقیب')].join('|'), 'i'),
  },
  {
    genre: 'topdown_shooter2d',
    strong: new RegExp(['shooter', 'shoot ?em', 'top[- ]?down', 'twin[- ]?stick', 'bullet hell', 'space invaders',
      fa('تیراندازی'), fa('شوتر'), fa('تیرانداز')].join('|'), 'i'),
    weak: new RegExp(['shoot', '\\bguns?\\b', 'blast', 'zombie', 'enem(y|ies)', '\\bwaves?\\b', 'laser', 'alien',
      fa('شلیک'), fa('تفنگ'), fa('دشمن'), fa('زامبی'), fa('بیگانه'), fa('لیزر')].join('|'), 'i'),
  },
  {
    genre: 'platformer2d',
    strong: new RegExp(['platformer', 'platform game', 'platforms', 'side[- ]?scroll', 'mario', 'jump and run', "jump 'n' run",
      fa('پلتفرمر'), fa('پلتفرم'), fa('سکو'), fa('سکوها')].join('|'), 'i'),
    weak: new RegExp(['\\bjump', '\\bleap', '\\bhop\\b', 'flag', fa('پرش'), fa('بپر'), fa('پریدن'), fa('پرچم')].join('|'), 'i'),
  },
];

/**
 * Genre from the prompt. Negated phrases ("without enemies", "بدون دشمن", "no
 * jumping") are removed first and also rule genres out: a game "without
 * enemies" is never a shooter.
 */
export function detectGenre(prompt: string): GameGenre {
  return genreSignal(prompt).genre;
}

/** The detected genre and whether the prompt named one at all (score 0 = default). */
export function genreSignal(prompt: string): { genre: GameGenre; score: number; excluded: GameGenre[] } {
  const intent = readPromptIntent(prompt);
  const text = intent.positive;
  const excluded: GameGenre[] = [];
  if (intent.negated.has('enemies') || intent.negated.has('shooting')) excluded.push('topdown_shooter2d');
  if (intent.negated.has('jumping')) excluded.push('platformer2d');
  if (/\b3d\b|three[- ]?d|\barena\b|سه\s?بعدی|۳\s?بعدی|3\s?بعدی/i.test(text)) return { genre: 'arena3d', score: 3, excluded };
  let best: GameGenre = 'arena3d';
  let bestScore = 0;
  for (const rule of GENRE_RULES) {
    if (excluded.includes(rule.genre)) continue;
    const score = (rule.strong.test(text) ? 3 : 0) + (rule.weak?.test(text) ? 1 : 0);
    if (score > bestScore) { best = rule.genre; bestScore = score; }
  }
  return { genre: best, score: bestScore, excluded };
}

const TITLE_SUFFIX: Record<GameGenre, string> = { arena3d: 'Run', platformer2d: 'Leap', topdown_shooter2d: 'Blaster', runner2d: 'Dash' };

function persianTitle(genre: GameGenre, theme: Theme): string {
  switch (genre) {
    case 'platformer2d': return `پرش در ${theme.worldFa}`;
    case 'topdown_shooter2d': return `نبرد ${theme.worldFa}`;
    case 'runner2d': return `دونده‌ی ${theme.worldFa}`;
    default: return `شکار ${theme.itemFa}`;
  }
}

function toAsciiTitle(prompt: string, fallback: string, suffix = 'Run'): string {
  const words = prompt.replace(/[^A-Za-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^(the|and|with|make|game|create|build|please|where|that|for|you|collect|want|platformer|runner|shooter|endless|top|down|mario|style|like)$/i.test(w));
  const title = words.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  return title ? `${title} ${suffix}` : fallback;
}

export function heuristicPlan(prompt: string, languageOverride?: 'en' | 'fa'): GamePlan {
  const theme = themeForPrompt(prompt);
  const genre = detectGenre(prompt);
  const seed = hashString(prompt);
  const intent = readPromptIntent(prompt);
  const text = intent.positive;
  const hard = /hard|difficult|challeng|سخت|چالش/i.test(text);
  const easy = /easy|kids|child|simple|beginner|آسان|ساده|کودک|بچه/i.test(text);
  const timed = !intent.negated.has('timer') && /time|timer|fast|race|hurry|زمان|سریع|مسابقه/i.test(text);
  const count = findCount(prompt) ?? (8 + (seed % 5));
  const language = languageOverride || detectGameLanguage(prompt);
  const isFa = language === 'fa';
  const englishTitle = toAsciiTitle(prompt, `SINA ${theme.item} ${genre === 'arena3d' ? 'Quest' : TITLE_SUFFIX[genre]}`, TITLE_SUFFIX[genre]).slice(0, 60);
  return {
    genre,
    title: isFa ? persianTitle(genre, theme) : englishTitle,
    tagline: prompt.replace(/\s+/g, ' ').trim().slice(0, 160),
    itemLabel: isFa ? theme.itemFa : theme.item,
    winText: isFa ? 'بردی!' : 'You win!',
    loseText: isFa ? (genre === 'arena3d' ? 'وقت تمام شد!' : 'باختی!') : (genre === 'arena3d' ? "Time's up!" : 'Game over'),
    colors: theme.colors,
    collectibleCount: count,
    obstacleCount: hard ? 12 : 5 + (seed % 4),
    arenaSize: count > 15 ? 36 : 28,
    playerSpeed: hard ? 8 : 7,
    jumpVelocity: 5.5,
    timeLimitSeconds: timed && genre !== 'topdown_shooter2d' && genre !== 'runner2d' ? Math.max(genre === 'platformer2d' ? 60 : 30, count * 6) : 0,
    itemShape: theme.shape,
    fog: theme.fog,
    difficulty: hard ? 'hard' : easy ? 'easy' : 'normal',
    levelLength: hard ? 16 : easy ? 9 : 12,
    waves: hard ? 4 : easy ? 2 : 3,
    lives: hard ? 2 : easy ? 5 : 3,
    speedStep: 0,
    jumpStep: 0,
    enemyStep: 0,
    hazards: !intent.negated.has('hazards'),
  };
}

export const PLAN_SYSTEM_PROMPT = `You design small browser games for SINA AI STUDIO. Pick ONE genre:
"arena3d" (3D: collect all items in an arena, optional timer), "platformer2d" (2D side-scroller: run and jump across
platforms, collect items, avoid spikes, reach the flag), "topdown_shooter2d" (2D top-down: move, shoot waves of enemies),
"runner2d" (2D auto-runner: jump over obstacles and pits until the finish distance).
Return ONLY one JSON object, no prose, with exactly these keys:
{"genre": one of the four, "title": string (<=60 chars), "tagline": string (<=160 chars),
 "itemLabel": string (<=20 chars, plural noun for the pickups), "winText": string (<=40 chars), "loseText": string (<=40 chars),
 "colors": {"sky","floor","wall","player","item","obstacle","light"} each "#RRGGBB",
 "collectibleCount": integer 3..30, "obstacleCount": integer 0..20, "arenaSize": integer 12..60,
 "playerSpeed": number 3..12, "jumpVelocity": number 0..10, "timeLimitSeconds": integer 0..600 (0 = no timer),
 "itemShape": "sphere"|"torus"|"box"|"prism", "fog": boolean,
 "difficulty": "easy"|"normal"|"hard", "levelLength": integer 6..30 (platforms, or runner distance x10 m),
 "waves": integer 1..6 (shooter), "lives": integer 1..9}
title, itemLabel, winText and loseText are shown inside the game: write them in the user's language (English or
Persian/Farsi) using only letters, digits, spaces and simple punctuation (. , ! ? : - ( ) and Persian ، ؛ ؟). No emoji.
Pick colours and numbers that match the user's idea. Never include code.`;

export function planUserPrompt(prompt: string): string {
  return `Game idea from the user:\n"""${prompt.slice(0, 2000)}"""\nReturn the JSON plan now.`;
}

/** Seeded layout: collectible and obstacle positions inside the arena, away from the spawn. */
export function layoutPositions(plan: GamePlan, seedText: string): { items: Array<[number, number, number]>; obstacles: Array<{ pos: [number, number, number]; size: [number, number, number] }> } {
  let state = hashString(seedText) || 1;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const half = plan.arenaSize / 2 - 2.5;
  const items: Array<[number, number, number]> = [];
  for (let i = 0; i < plan.collectibleCount; i += 1) {
    const angle = (i / plan.collectibleCount) * Math.PI * 2 + rand() * 0.6;
    const radius = 4 + rand() * (half - 4);
    items.push([round(Math.cos(angle) * radius), 1.2, round(Math.sin(angle) * radius)]);
  }
  const obstacles: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [];
  let guard = 0;
  while (obstacles.length < plan.obstacleCount && guard < 400) {
    guard += 1;
    const x = (rand() * 2 - 1) * half;
    const z = (rand() * 2 - 1) * half;
    const sx = 1 + rand() * 2.5;
    const sz = 1 + rand() * 2.5;
    const sy = 1 + rand() * 2;
    if (Math.hypot(x, z) < 4) continue;
    if (items.some(([ix, , iz]) => Math.abs(ix - x) < sx / 2 + 1.2 && Math.abs(iz - z) < sz / 2 + 1.2)) continue;
    obstacles.push({ pos: [round(x), round(sy / 2), round(z)], size: [round(sx), round(sy), round(sz)] });
  }
  return { items, obstacles };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
