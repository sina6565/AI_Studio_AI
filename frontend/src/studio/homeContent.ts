/**
 * What the studio home shows. Every demo card is a real SINA output already in
 * frontend/public (see showcase/worldShowcase.ts for provenance) — no mock-ups,
 * no invented runs. Status chips describe what actually happened to that output.
 */
export type WorkKind = 'video' | 'image' | 'audio';
export interface WorkItem {
  id: 'rally' | 'arena' | 'saffron' | 'parvaz' | 'chase' | 'voice';
  kind: WorkKind;
  poster: string;
  src?: { webm?: string; mp4?: string; mp3?: string };
  status: 'tested' | 'built' | 'rtl' | 'storyboard' | 'voiced' | 'engine';
  size: 'xl' | 'md' | 'sm';
  world: string;
}

export const WORK: WorkItem[] = [
  { id: 'rally', kind: 'video', poster: '/stage/game/pro-rally.webp', src: { webm: '/stage/game/pro-rally.webm', mp4: '/stage/game/pro-rally.mp4' }, status: 'tested', size: 'xl', world: 'game' },
  { id: 'saffron', kind: 'image', poster: '/showcase/web-saffron-en.webp', status: 'built', size: 'md', world: 'web' },
  { id: 'parvaz', kind: 'image', poster: '/showcase/web-parvaz-fa.webp', status: 'rtl', size: 'md', world: 'web' },
  { id: 'chase', kind: 'image', poster: '/showcase/video-chase.webp', status: 'storyboard', size: 'sm', world: 'video' },
  { id: 'arena', kind: 'image', poster: '/stage/game/pro-arena3d.webp', status: 'engine', size: 'sm', world: 'game' },
  { id: 'voice', kind: 'audio', poster: '/site/world-character.webp', src: { mp3: '/showcase/voice-fa-piper.mp3' }, status: 'voiced', size: 'sm', world: 'audio' },
];

export type WorldId = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';
export const WORLDS: { id: WorldId; art: string; route: string }[] = [
  { id: 'game', art: '/site/world-game.webp', route: '/world/game' },
  { id: 'web', art: '/site/world-web.webp', route: '/world/web' },
  { id: 'video', art: '/site/world-video.webp', route: '/world/video' },
  { id: 'audio', art: '/site/world-audio.webp', route: '/world/audio' },
  { id: 'character', art: '/site/world-character.webp', route: '/world/character' },
  { id: 'threeD', art: '/brand/island-3d.webp', route: '/world/threeD' },
];

export const PROMPT_WORLDS = ['web', 'game', 'video', 'audio', 'threeD'] as const;
export type PromptWorld = (typeof PROMPT_WORLDS)[number];

/** Providers SINA actually routes to (docs/FREE_PROVIDERS_2026-12.md). Initials only — no third-party logos. */
export const PROVIDERS = ['cloudflare', 'gemini', 'groq', 'openrouter', 'hf', 'piper', 'godot', 'horde'] as const;

export const STEPS = ['plan', 'build', 'qa', 'publish'] as const;
export const USES = ['business', 'creators', 'games', 'teachers'] as const;
