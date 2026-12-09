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

export const gamePlanSchema = z.object({
  title: z.string().trim().min(1).max(60),
  tagline: z.string().trim().max(160).default(''),
  itemLabel: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9 '!-]+$/, 'ASCII only (rendered by the in-game font)'),
  winText: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9 '!.,-]+$/, 'ASCII only'),
  colors: z.object({
    sky: hex, floor: hex, wall: hex, player: hex, item: hex, obstacle: hex, light: hex,
  }).strict(),
  collectibleCount: z.number().int().min(3).max(30),
  obstacleCount: z.number().int().min(0).max(20),
  arenaSize: z.number().int().min(12).max(60),
  playerSpeed: z.number().min(3).max(12),
  jumpVelocity: z.number().min(0).max(10),
  timeLimitSeconds: z.number().int().min(0).max(600),
  itemShape: z.enum(['sphere', 'torus', 'box', 'prism']),
  fog: z.boolean(),
}).strict();
export type GamePlan = z.infer<typeof gamePlanSchema>;

interface Theme {
  keys: RegExp;
  item: string;
  shape: GamePlan['itemShape'];
  colors: GamePlan['colors'];
  fog: boolean;
}

const THEMES: Theme[] = [
  { keys: /space|galax|star|planet|cosmic|فضا|کهکشان|ستاره|سیاره/i, item: 'Stars', shape: 'prism', fog: false,
    colors: { sky: '#05060f', floor: '#1c1f3a', wall: '#2c2f5a', player: '#7fd8ff', item: '#ffe066', obstacle: '#8a5cff', light: '#cfe0ff' } },
  { keys: /lava|fire|volcan|hell|dragon|آتش|گدازه|آتشفشان|اژدها/i, item: 'Embers', shape: 'sphere', fog: true,
    colors: { sky: '#1a0603', floor: '#3a1408', wall: '#5a1c0c', player: '#ffd27a', item: '#ff5a1f', obstacle: '#7a2a10', light: '#ffb080' } },
  { keys: /forest|jungle|tree|nature|garden|جنگل|درخت|باغ|طبیعت/i, item: 'Seeds', shape: 'sphere', fog: true,
    colors: { sky: '#9fd3ff', floor: '#2f6b2f', wall: '#4b3621', player: '#ffcc66', item: '#b6ff5c', obstacle: '#3d5c2a', light: '#fff4d6' } },
  { keys: /ocean|sea|water|underwater|beach|island|دریا|اقیانوس|آب|جزیره|ساحل/i, item: 'Pearls', shape: 'sphere', fog: true,
    colors: { sky: '#0b3d5c', floor: '#e8d7a5', wall: '#2a7a8c', player: '#ff8a5c', item: '#f2f7ff', obstacle: '#1f5f7a', light: '#d6f2ff' } },
  { keys: /snow|ice|winter|frozen|arctic|برف|یخ|زمستان/i, item: 'Crystals', shape: 'prism', fog: true,
    colors: { sky: '#cfe6ff', floor: '#f4f8ff', wall: '#9cc4e8', player: '#e2463b', item: '#5ad1ff', obstacle: '#a7c7e7', light: '#ffffff' } },
  { keys: /desert|sand|egypt|pyramid|بیابان|کویر|شن|هرم/i, item: 'Relics', shape: 'box', fog: false,
    colors: { sky: '#f2c98a', floor: '#d9a95f', wall: '#b07a3a', player: '#3a6ea5', item: '#ffd700', obstacle: '#a06a32', light: '#fff1d0' } },
  { keys: /city|cyber|neon|robot|future|شهر|سایبر|نئون|ربات|آینده/i, item: 'Chips', shape: 'box', fog: false,
    colors: { sky: '#0a0018', floor: '#15102a', wall: '#ff2bd6', player: '#29f0ff', item: '#39ff88', obstacle: '#5b2bff', light: '#e6d9ff' } },
  { keys: /candy|sweet|cake|kids|cute|آبنبات|شیرینی|کیک|کودک/i, item: 'Candies', shape: 'torus', fog: false,
    colors: { sky: '#ffe3f1', floor: '#ffd1e8', wall: '#ff9ec7', player: '#7a5cff', item: '#ff4f9a', obstacle: '#ffb3d1', light: '#ffffff' } },
];

const DEFAULT_THEME: Theme = {
  keys: /$^/, item: 'Cores', shape: 'torus', fog: false,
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

function toAsciiTitle(prompt: string, fallback: string): string {
  const words = prompt.replace(/[^A-Za-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^(the|and|with|make|game|create|build|please|where|that|for|you|collect|want)$/i.test(w));
  const title = words.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  return title ? `${title} Run` : fallback;
}

/** Persian/English digits → number, used for "collect 12 stars". */
function findCount(prompt: string): number | null {
  const normalized = prompt.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const match = normalized.match(/(?:^|\s)(\d{1,2})\s+[A-Za-z\u0600-\u06FF]/);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 3 && value <= 30 ? value : null;
}

export function heuristicPlan(prompt: string): GamePlan {
  const theme = THEMES.find((candidate) => candidate.keys.test(prompt)) || DEFAULT_THEME;
  const seed = hashString(prompt);
  const hard = /hard|difficult|challenge|سخت|چالش/i.test(prompt);
  const timed = /time|timer|fast|race|hurry|زمان|سریع|مسابقه/i.test(prompt);
  const count = findCount(prompt) ?? (8 + (seed % 5));
  const language = detectGameLanguage(prompt);
  return {
    title: language === 'fa' ? `SINA ${theme.item} Quest` : toAsciiTitle(prompt, `SINA ${theme.item} Quest`).slice(0, 60),
    tagline: prompt.replace(/\s+/g, ' ').trim().slice(0, 160),
    itemLabel: theme.item,
    winText: 'You win!',
    colors: theme.colors,
    collectibleCount: count,
    obstacleCount: hard ? 12 : 5 + (seed % 4),
    arenaSize: count > 15 ? 36 : 28,
    playerSpeed: hard ? 8 : 7,
    jumpVelocity: 5.5,
    timeLimitSeconds: timed ? Math.max(30, count * 6) : 0,
    itemShape: theme.shape,
    fog: theme.fog,
  };
}

export const PLAN_SYSTEM_PROMPT = `You design small 3D "collect them all" browser games for SINA AI STUDIO.
Return ONLY one JSON object, no prose, with exactly these keys:
{"title": string (<=60 chars, ASCII), "tagline": string (<=160 chars, any language),
 "itemLabel": string (<=20 chars, ASCII letters, plural noun for the pickups),
 "winText": string (<=40 chars, ASCII),
 "colors": {"sky","floor","wall","player","item","obstacle","light"} each "#RRGGBB",
 "collectibleCount": integer 3..30, "obstacleCount": integer 0..20, "arenaSize": integer 12..60,
 "playerSpeed": number 3..12, "jumpVelocity": number 0..10, "timeLimitSeconds": integer 0..600 (0 = no timer),
 "itemShape": "sphere"|"torus"|"box"|"prism", "fog": boolean}
Pick colors and numbers that match the user's idea. Never include code.`;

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
