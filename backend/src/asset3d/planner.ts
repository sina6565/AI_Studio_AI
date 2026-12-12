/**
 * SINA AI STUDIO - deterministic prompt -> parametric asset plan.
 *
 * Original SINA code. Reads English and Persian keywords (kind, colour, size,
 * style) and always returns the same plan for the same prompt + seed. No model
 * call is made, so this planner is free and works offline.
 */
import { z } from 'zod';
import { hashString } from './geometry/noise';

export const ASSET_KINDS = [
  'crystal', 'tree', 'rock', 'chest', 'coin', 'tower', 'robot', 'planet', 'crate',
  'barrel', 'sword', 'house', 'mushroom', 'artifact',
] as const;
export type AssetKind = typeof ASSET_KINDS[number];

/** Keywords per kind, longest phrases first inside each list. Persian is matched on normalised text. */
const KIND_KEYWORDS: Record<Exclude<AssetKind, 'artifact'>, string[]> = {
  crystal: ['crystal', 'gem', 'gemstone', 'shard', 'quartz', 'diamond', 'kristal', 'کریستال', 'بلور', 'جواهر', 'الماس', 'سنگ قیمتی'],
  tree: ['pine tree', 'oak tree', 'tree', 'pine', 'oak', 'fir', 'spruce', 'درخت', 'کاج', 'بلوط', 'سرو', 'چنار'],
  rock: ['boulder', 'rock', 'stone', 'pebble', 'cliff', 'صخره', 'سنگ', 'تخته سنگ'],
  chest: ['treasure chest', 'chest', 'loot box', 'treasure', 'صندوقچه', 'صندوق گنج', 'صندوق', 'گنج'],
  coin: ['coin', 'token', 'medal', 'سکه', 'مدال'],
  tower: ['watchtower', 'castle tower', 'tower', 'turret', 'castle', 'keep', 'برج', 'قلعه', 'دژ'],
  robot: ['robot', 'android', 'mech', 'droid', 'cyborg', 'bot', 'ربات', 'روبات', 'آدم آهنی'],
  planet: ['planet', 'moon', 'globe', 'world', 'سیاره', 'کره', 'ماه', 'زحل'],
  crate: ['wooden crate', 'crate', 'wooden box', 'box', 'cargo', 'جعبه', 'کارتن', 'محموله'],
  barrel: ['barrel', 'keg', 'cask', 'drum', 'بشکه', 'خمره'],
  sword: ['sword', 'blade', 'katana', 'dagger', 'شمشیر', 'خنجر', 'تیغ'],
  house: ['cottage', 'house', 'hut', 'home', 'cabin', 'خانه', 'کلبه', 'منزل'],
  mushroom: ['mushroom', 'toadstool', 'fungus', 'قارچ'],
};

/** sRGB hex colours (game-friendly, slightly desaturated). */
const COLOR_KEYWORDS: Array<{ words: string[]; hex: string }> = [
  { words: ['gold', 'golden', 'طلایی', 'طلا'], hex: '#e8b33a' },
  { words: ['silver', 'نقره', 'نقره‌ای', 'نقره ای'], hex: '#c9ced6' },
  { words: ['red', 'crimson', 'ruby', 'قرمز', 'سرخ', 'یاقوت'], hex: '#d23a3a' },
  { words: ['blue', 'sapphire', 'آبی', 'لاجوردی'], hex: '#3a6fd8' },
  { words: ['cyan', 'turquoise', 'teal', 'فیروزه', 'فیروزه‌ای', 'فیروزه ای'], hex: '#2fc4c4' },
  { words: ['green', 'emerald', 'سبز', 'زمرد'], hex: '#3aa655' },
  { words: ['purple', 'violet', 'amethyst', 'بنفش', 'ارغوانی'], hex: '#8a4fd8' },
  { words: ['pink', 'magenta', 'صورتی'], hex: '#e46fb0' },
  { words: ['orange', 'نارنجی'], hex: '#ec8a2e' },
  { words: ['yellow', 'زرد'], hex: '#f0d43a' },
  { words: ['brown', 'قهوه‌ای', 'قهوه ای'], hex: '#7a5232' },
  { words: ['black', 'obsidian', 'dark', 'سیاه', 'مشکی', 'تیره'], hex: '#2a2a30' },
  { words: ['white', 'ivory', 'snow', 'سفید', 'برفی'], hex: '#ecebe6' },
];

/**
 * Words that usually describe a material rather than the object ("stone tower",
 * "wooden box"). They choose the kind only when no other kind word is present.
 */
const WEAK_KIND_WORDS = new Set(['stone', 'box', 'سنگ', 'world', 'globe', 'treasure', 'گنج']);

const VARIANT_KEYWORDS: Partial<Record<AssetKind, Array<{ variant: string; words: string[] }>>> = {
  tree: [
    { variant: 'pine', words: ['pine', 'fir', 'spruce', 'conifer', 'christmas', 'کاج', 'سرو', 'صنوبر'] },
    { variant: 'oak', words: ['oak', 'maple', 'apple', 'بلوط', 'چنار', 'سیب', 'افرا'] },
  ],
};

const SIZE_KEYWORDS: Array<{ words: string[]; factor: number }> = [
  { words: ['giant', 'huge', 'colossal', 'massive', 'غول', 'عظیم', 'خیلی بزرگ'], factor: 2.5 },
  { words: ['big', 'large', 'tall', 'بزرگ', 'بلند'], factor: 1.5 },
  { words: ['tiny', 'mini', 'miniature', 'ریز', 'مینیاتوری', 'خیلی کوچک'], factor: 0.45 },
  { words: ['small', 'little', 'short', 'کوچک', 'کوتاه'], factor: 0.7 },
];

const LOWPOLY_WORDS = ['low poly', 'low-poly', 'lowpoly', 'faceted', 'stylized', 'stylised', 'کم پلی', 'کم‌پلی', 'لوپلی', 'فانتزی'];
const GLOW_WORDS = ['glow', 'glowing', 'neon', 'magic', 'magical', 'emissive', 'shining', 'درخشان', 'نئون', 'جادویی', 'نورانی'];
const SCIFI_WORDS = ['sci-fi', 'scifi', 'futuristic', 'cyber', 'space', 'علمی تخیلی', 'آینده', 'فضایی', 'سایبر'];

/** Default real-world height in metres of each kind at size factor 1 (game scale). */
export const DEFAULT_HEIGHT_M: Record<AssetKind, number> = {
  crystal: 0.9, tree: 4.5, rock: 1.1, chest: 0.75, coin: 0.32, tower: 9, robot: 1.8, planet: 2,
  crate: 0.9, barrel: 1.1, sword: 1.0, house: 4.2, mushroom: 0.6, artifact: 1.2,
};

export const assetPlanSchema = z.object({
  kind: z.enum(ASSET_KINDS),
  matchedKeyword: z.string().nullable(),
  seed: z.number().int().nonnegative(),
  heightM: z.number().positive().max(200),
  primaryColor: z.string().regex(/^#[0-9a-f]{6}$/),
  colorFromPrompt: z.boolean(),
  lowPoly: z.boolean(),
  variant: z.string().nullable(),
  glow: z.boolean(),
  sciFi: z.boolean(),
  language: z.enum(['en', 'fa']),
}).strict();
export type AssetPlan = z.infer<typeof assetPlanSchema>;

export interface PlanOptions {
  seed?: number;
  heightM?: number;
}

/** Lower-cases, unifies Arabic/Persian letter variants and Persian digits, collapses spaces. */
export function normalizePrompt(prompt: string): string {
  return prompt
    .normalize('NFC')
    .toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsWord(text: string, word: string): number {
  const w = normalizePrompt(word);
  if (/^[a-z0-9 -]+$/.test(w)) {
    const match = new RegExp(`(^|[^a-z])${w.replace(/[-]/g, '[- ]?')}s?($|[^a-z])`).exec(text);
    return match ? match.index : -1;
  }
  // Persian: whole word, allowing the plural / ezafe suffixes ها، های، ی
  const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(^|[^\\u0600-\\u06FF])${escaped}(ها|های|ی)?($|[^\\u0600-\\u06FF])`).exec(text);
  return match ? match.index : -1;
}

export function detectLanguage(prompt: string): 'en' | 'fa' {
  return /[\u0600-\u06FF]/.test(prompt) ? 'fa' : 'en';
}

/**
 * Builds the plan. The earliest kind keyword in the prompt wins (so "a crystal
 * on a rock" is a crystal); unknown prompts become a seeded "artifact".
 */
export function planAsset(prompt: string, options: PlanOptions = {}): AssetPlan {
  const text = normalizePrompt(prompt);
  let best: { kind: AssetKind; word: string; at: number; len: number; weak: boolean } | undefined;
  for (const [kind, words] of Object.entries(KIND_KEYWORDS) as Array<[AssetKind, string[]]>) {
    for (const word of words) {
      const at = containsWord(text, word);
      if (at < 0) continue;
      const len = normalizePrompt(word).length;
      const weak = WEAK_KIND_WORDS.has(word);
      const better = !best
        || (best.weak && !weak)
        || (best.weak === weak && (at < best.at || (at === best.at && len > best.len)));
      if (better) best = { kind, word, at, len, weak };
    }
  }
  const kind: AssetKind = best?.kind || 'artifact';

  let colorHit: { hex: string; at: number } | undefined;
  for (const entry of COLOR_KEYWORDS) {
    for (const word of entry.words) {
      const at = containsWord(text, word);
      if (at >= 0 && (!colorHit || at < colorHit.at)) colorHit = { hex: entry.hex, at };
    }
  }
  let factor = 1;
  for (const entry of SIZE_KEYWORDS) {
    if (entry.words.some((word) => containsWord(text, word) >= 0)) { factor = entry.factor; break; }
  }
  const has = (words: string[]) => words.some((word) => containsWord(text, word) >= 0);
  const seed = (options.seed ?? hashString(text)) >>> 0;
  const heightM = options.heightM && options.heightM > 0
    ? Math.min(200, options.heightM)
    : Math.round(DEFAULT_HEIGHT_M[kind] * factor * 1000) / 1000;

  const variants = VARIANT_KEYWORDS[kind] || [];
  const variantHit = variants.find((entry) => entry.words.some((word) => containsWord(text, word) >= 0));
  const variant = variantHit ? variantHit.variant : (variants.length ? variants[seed % variants.length].variant : null);

  const plan: AssetPlan = {
    kind,
    matchedKeyword: best ? best.word : null,
    seed,
    heightM,
    primaryColor: colorHit?.hex || defaultColor(kind),
    colorFromPrompt: Boolean(colorHit),
    variant,
    lowPoly: has(LOWPOLY_WORDS) || kind === 'rock' || kind === 'crystal',
    glow: has(GLOW_WORDS) || kind === 'crystal',
    sciFi: has(SCIFI_WORDS) || kind === 'robot',
    language: detectLanguage(prompt),
  };
  return assetPlanSchema.parse(plan);
}

export function defaultColor(kind: AssetKind): string {
  switch (kind) {
  case 'crystal': return '#5fb8ff';
  case 'tree': return '#3f8a3a';
  case 'rock': return '#8a857c';
  case 'chest': return '#8a5a2e';
  case 'coin': return '#e8b33a';
  case 'tower': return '#9a948a';
  case 'robot': return '#b9c2cc';
  case 'planet': return '#c9824a';
  case 'crate': return '#a8763e';
  case 'barrel': return '#8a5a2e';
  case 'sword': return '#c9ced6';
  case 'house': return '#c9a27a';
  case 'mushroom': return '#d23a3a';
  default: return '#8a6fd8';
  }
}
