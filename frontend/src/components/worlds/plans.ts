/**
 * Pure planning helpers for the creative worlds (original SINA code). They turn
 * the user's own words into a plan (shots, a portrait prompt, a music prompt);
 * nothing here pretends to be generated media.
 */

export type Aspect = '16:9' | '9:16' | '1:1';

export interface Shot {
  index: number;
  text: string;
  seconds: number;
  camera: CameraMove;
}

export type CameraMove = 'wide' | 'push' | 'orbit' | 'close' | 'tracking' | 'crane';
const CAMERA_CYCLE: CameraMove[] = ['wide', 'push', 'tracking', 'close', 'orbit', 'crane'];

/** Splits a story into sentences (Latin and Persian punctuation). */
export function splitStory(story: string): string[] {
  return story
    .split(/(?<=[.!?؟。])\s+|\n+|[;؛]\s*/u)
    .map((s) => s.trim().replace(/[.!?؟]+$/u, '').trim())
    .filter((s) => s.length > 1);
}

/**
 * A storyboard: one shot per sentence (at most 8), the total duration shared
 * across shots, a camera move per shot so the cut has rhythm.
 */
export function planShots(story: string, totalSeconds: number): Shot[] {
  const parts = splitStory(story).slice(0, 8);
  const lines = parts.length ? parts : story.trim() ? [story.trim()] : [];
  if (!lines.length) return [];
  const total = Math.max(lines.length, Math.round(totalSeconds));
  const base = Math.floor(total / lines.length);
  let rest = total - base * lines.length;
  return lines.map((text, index) => {
    const extra = rest > 0 ? 1 : 0;
    rest -= extra;
    return { index, text, seconds: base + extra, camera: CAMERA_CYCLE[index % CAMERA_CYCLE.length] };
  });
}

export const VIDEO_RESOLUTION: Record<Aspect, string> = { '16:9': '1280x720', '9:16': '720x1280', '1:1': '1024x1024' };
const IMAGE_SIZE: Record<Aspect, string> = { '16:9': '1344x768', '9:16': '768x1344', '1:1': '1024x1024' };

/** Prompt for one storyboard keyframe (an image the free image route can make). */
export function keyframePrompt(shot: Shot, style: string, aspect: Aspect = '16:9'): { prompt: string; size: string } {
  return {
    prompt: `Cinematic film still, ${shot.camera} shot: ${shot.text}. ${style} style, dramatic lighting, rich colour grade, 35mm`,
    size: IMAGE_SIZE[aspect],
  };
}

/* ---------------- character ---------------- */

export type Archetype = 'hero' | 'villain' | 'mentor' | 'mascot' | 'robot' | 'explorer';
export type ArtStyle = 'painted' | 'anime' | 'pixel' | 'realistic' | 'clay';

export interface CharacterDraft {
  name: string;
  archetype: Archetype;
  style: ArtStyle;
  look: string;
  personality: string;
}

const ARCHETYPE_WORDS: Record<Archetype, string> = {
  hero: 'brave hero', villain: 'menacing villain', mentor: 'wise mentor', mascot: 'friendly mascot',
  robot: 'expressive robot companion', explorer: 'daring explorer',
};
const STYLE_WORDS: Record<ArtStyle, string> = {
  painted: 'cinematic digital painting, painterly brush strokes, golden rim light',
  anime: 'anime key visual, clean line art, vibrant cel shading',
  pixel: '32-bit pixel art sprite, crisp pixels, limited palette',
  realistic: 'photorealistic portrait, soft studio lighting, shallow depth of field',
  clay: 'stylised 3D clay render, soft subsurface light',
};

/** The portrait prompt sent to the image route. */
export function characterPortraitPrompt(c: CharacterDraft): string {
  const who = c.name.trim() ? `${c.name.trim()}, a ${ARCHETYPE_WORDS[c.archetype]}` : `a ${ARCHETYPE_WORDS[c.archetype]}`;
  const look = c.look.trim() ? `, ${c.look.trim()}` : '';
  const mood = c.personality.trim() ? `, expression shows a ${c.personality.trim()} personality` : '';
  return `Character portrait of ${who}${look}${mood}. ${STYLE_WORDS[c.style]}, upper body, centred, deep space nebula background`;
}

/** The character sheet a user downloads (plain JSON they own). */
export function characterSheet(c: CharacterDraft, intro: string, portraitUrl: string, voice: string): Record<string, unknown> {
  return {
    schema: 'sina.character/1',
    name: c.name.trim(),
    archetype: c.archetype,
    style: c.style,
    look: c.look.trim(),
    personality: c.personality.trim(),
    intro: intro.trim(),
    voice,
    portrait: portraitUrl && !portraitUrl.startsWith('data:') ? portraitUrl : portraitUrl ? 'embedded' : '',
    createdWith: 'SINA AI STUDIO',
  };
}

/* ---------------- audio ---------------- */

export type MusicMood = 'epic' | 'calm' | 'happy' | 'dark' | 'retro' | 'tense';
export type SfxKind = 'explosion' | 'shoot' | 'jump' | 'pickup' | 'hit' | 'win' | 'lose' | 'click';
export const SFX_KINDS: SfxKind[] = ['explosion', 'shoot', 'jump', 'pickup', 'hit', 'win', 'lose', 'click'];
export const MUSIC_MOODS: MusicMood[] = ['epic', 'calm', 'happy', 'dark', 'retro', 'tense'];

/** Music prompt: the user's idea plus the chosen mood word the SINA audio engine reads. */
export function musicPrompt(idea: string, mood: MusicMood): string {
  const text = idea.trim();
  return text ? `${mood} music: ${text}` : `${mood} music loop`;
}

/** The SINA audio engine makes a sound effect when the prompt says "sound effect". */
export function sfxPrompt(kind: SfxKind): string {
  return `${kind} sound effect`;
}

/** Persian script → 'fa', otherwise 'en'. */
export function detectLanguage(text: string): 'fa' | 'en' {
  return /[\u0600-\u06FF]/.test(text) ? 'fa' : 'en';
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
