/**
 * Pure helpers for the Video, Audio, Character and 3D worlds: the modes each
 * world offers and how a user's choices become the prompt the backend gets.
 * Kept free of React so they are easy to test.
 */

export type CreatorWorldId = 'video' | 'audio' | 'character' | 'threeD';

export const CREATOR_WORLDS: CreatorWorldId[] = ['video', 'audio', 'character', 'threeD'];

export function isCreatorWorld(id: string): id is CreatorWorldId {
  return (CREATOR_WORLDS as string[]).includes(id);
}

export const CREATOR_MODES: Record<CreatorWorldId, string[]> = {
  video: ['video', 'keyframe'],
  audio: ['music', 'sfx', 'voice'],
  character: ['portrait', 'figure', 'voice'],
  threeD: ['auto', 'procedural', 'gpu'],
};

export function resolveMode(world: CreatorWorldId, requested?: string): string {
  const modes = CREATOR_MODES[world];
  return requested && modes.includes(requested) ? requested : modes[0];
}

/** Video aspect → render resolution and matching keyframe image size. */
export const VIDEO_ASPECTS = {
  wide: { resolution: '1280x720', image: '1024x576', ratio: 16 / 9 },
  tall: { resolution: '720x1280', image: '576x1024', ratio: 9 / 16 },
} as const;
export type VideoAspect = keyof typeof VIDEO_ASPECTS;

export const VIDEO_SECONDS = [4, 6, 8] as const;
export const MUSIC_SECONDS = [15, 30, 60, 120] as const;

/** Sound effects the SINA procedural audio engine knows (backend SFX_WORDS). */
export const SFX_KINDS = ['explosion', 'shoot', 'jump', 'pickup', 'hit', 'win', 'lose', 'click'] as const;
export type SfxKind = (typeof SFX_KINDS)[number];

const SFX_WORD: Record<SfxKind, { en: string; fa: string }> = {
  explosion: { en: 'explosion', fa: 'انفجار' },
  shoot: { en: 'laser shoot', fa: 'شلیک لیزر' },
  jump: { en: 'jump', fa: 'پرش' },
  pickup: { en: 'coin pickup', fa: 'جمع کردن سکه' },
  hit: { en: 'hit', fa: 'ضربه' },
  win: { en: 'victory', fa: 'پیروزی' },
  lose: { en: 'game over', fa: 'باخت' },
  click: { en: 'button click', fa: 'کلیک دکمه' },
};

/** A prompt the backend reads as one explicit sound effect (it needs "sound effect" / "جلوه صوتی"). */
export function sfxPrompt(kind: SfxKind, lang: 'en' | 'fa', extra = ''): string {
  const word = SFX_WORD[kind][lang];
  const base = lang === 'fa' ? `جلوه صوتی ${word}` : `${word} sound effect`;
  const tail = extra.trim();
  return tail ? `${base} — ${tail}` : base;
}

export const CHARACTER_STYLES = ['painted', 'anime', 'pixel', 'realistic', 'toon3d'] as const;
export type CharacterStyle = (typeof CHARACTER_STYLES)[number];

const STYLE_WORDS: Record<CharacterStyle, string> = {
  painted: 'cinematic digital painting, rich painterly light, cosmic fantasy',
  anime: 'anime key visual, clean line art, cel shading',
  pixel: '32-bit pixel art sprite, crisp pixels, limited palette',
  realistic: 'photorealistic concept art, studio lighting, detailed materials',
  toon3d: 'stylised 3D cartoon render, soft global illumination',
};

export interface CharacterBrief {
  name?: string;
  concept: string;
  style: CharacterStyle;
  traits?: string[];
}

/** Full-body concept portrait prompt (image_generation). The concept may be Persian; the style words stay English for the image model. */
export function characterPortraitPrompt(brief: CharacterBrief): string {
  const parts = [
    `Original character design${brief.name?.trim() ? ` named ${brief.name.trim()}` : ''}: ${brief.concept.trim()}`,
    brief.traits && brief.traits.length ? `personality: ${brief.traits.join(', ')}` : '',
    'full body, front three-quarter view, expressive face, readable silhouette, plain dark background',
    STYLE_WORDS[brief.style],
  ];
  return parts.filter(Boolean).join('. ');
}

/** 3D figure prompt for the procedural / GPU 3D pipeline (one object, game scale). */
export function characterFigurePrompt(brief: CharacterBrief): string {
  return `${brief.concept.trim()} character figure${brief.name?.trim() ? ` (${brief.name.trim()})` : ''}`;
}

/** The line a new character says in its voice sample. */
export function characterVoiceLine(brief: CharacterBrief, lang: 'en' | 'fa'): string {
  const name = brief.name?.trim();
  if (lang === 'fa') return name ? `سلام! من ${name} هستم. آماده‌ام با هم یک ماجرای تازه بسازیم.` : 'سلام! من شخصیت تازهٔ تو هستم. آماده‌ام با هم یک ماجرای تازه بسازیم.';
  return name ? `Hi! I'm ${name}. Ready to build a new adventure together?` : "Hi! I'm your new character. Ready to build a new adventure together?";
}

/** A storyboard keyframe for a video idea (works today with the free image route). */
export function videoKeyframePrompt(idea: string): string {
  return `Cinematic film still, key frame of: ${idea.trim()}. Dramatic lighting, shallow depth of field, anamorphic widescreen composition`;
}

/** Height presets for 3D assets, in metres (undefined = the planner decides). */
export const ASSET_HEIGHTS = { auto: undefined, prop: 0.5, human: 1.8, building: 9 } as const;
export type AssetHeight = keyof typeof ASSET_HEIGHTS;

/** Human-readable size of a byte count. */
export function formatBytes(n: number | undefined): string {
  if (!n || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
