/**
 * The seven studio sections shown as glowing cards (owner's reference mockups, 2026-12-24):
 * Chat, Image, Video, 3D, Game, Music/Audio and Website. Each owns its hero art
 * (/brand/sections/<id>.webp, made for SINA — see docs/SOUND_DESIGN.md §art), its colour,
 * its orchestral entry cue (sfx.section) and the planet it flies into.
 */
import type { SectionCue } from '../components/cinematic/fx/sfx';
import type { CosmosKey } from '../cosmos/cosmosWorlds';

export interface ProSection {
  id: SectionCue;
  /** Card art (square WebP). */
  art: string;
  color: string;
  glow: string;
  /** The planet a tap dives into; null = Chat (opens the SINA guide). */
  world: CosmosKey | null;
}

const A = '/brand/sections/';
export const PRO_SECTIONS: ProSection[] = [
  { id: 'chat', art: `${A}chat.webp`, color: '#4fc3ff', glow: 'rgba(79,195,255,.55)', world: null },
  { id: 'image', art: `${A}image.webp`, color: '#ff6fd8', glow: 'rgba(255,111,216,.5)', world: 'image' },
  { id: 'video', art: `${A}video.webp`, color: '#ff9a3c', glow: 'rgba(255,154,60,.55)', world: 'video' },
  { id: 'threeD', art: `${A}3d.webp`, color: '#a78bfa', glow: 'rgba(167,139,250,.55)', world: 'threeD' },
  { id: 'game', art: `${A}game.webp`, color: '#7c8bff', glow: 'rgba(124,139,255,.55)', world: 'game' },
  { id: 'music', art: `${A}music.webp`, color: '#ff5fa2', glow: 'rgba(255,95,162,.5)', world: 'audio' },
  { id: 'web', art: `${A}web.webp`, color: '#38a8ff', glow: 'rgba(56,168,255,.55)', world: 'web' },
];

/** The card for a cosmos world (audio → music, character → 3D). */
export function sectionForWorld(key: CosmosKey): ProSection | undefined {
  const id = key === 'audio' ? 'music' : key === 'character' ? 'threeD' : key;
  return PRO_SECTIONS.find((s) => s.id === id);
}

export const PRO_ART = {
  conductor: `${A}hero-conductor.webp`,
  conductorSmall: `${A}hero-conductor-sm.webp`,
  videoCity: `${A}video-city.webp`,
  ironWarden: `${A}iron-warden.webp`,
  /** Film-strip frames: SINA's own keyframes from the video showcase. */
  filmFrames: ['/showcase/video-chase.webp', '/showcase/video-titan.webp', '/showcase/video-fleet.webp', '/showcase/video-dunes.webp', `${A}video.webp`],
  /** Muzzle position on the Iron Warden art, in % of the image (for the flash). */
  muzzle: { x: 65.5, y: 8.6 },
};

/** Same rule as the mobile Home's "Start creating": the earliest mentioned kind wins (EN + FA). Default: game. */
const IDEA_WORLDS: [CosmosKey, RegExp][] = [
  ['web', /\b(web ?site|site|landing|web ?page|portfolio|shop|store|blog)\b|وب|سایت|صفحه|فروشگاه/i],
  ['video', /\b(video|film|movie|clip|trailer|animation)\b|ویدئو|ویدیو|فیلم|کلیپ|انیمیشن/i],
  ['audio', /\b(music|song|audio|voice|podcast|beat|soundtrack)\b|موسیقی|آهنگ|صدا|پادکست|ترانه/i],
  ['image', /\b(image|picture|photo|poster|logo|art|painting|illustration)\b|تصویر|عکس|پوستر|لوگو|نقاشی/i],
  ['threeD', /\b(3d|3-d|three ?d|model|mesh|sculpt)\b|سه.?بعدی|مدل/i],
  ['character', /\b(character|avatar|hero|mascot|persona)\b|شخصیت|کاراکتر|آواتار/i],
  ['game', /\b(game|play|level|runner|racer|shooter|puzzle)\b|بازی/i],
];

export function ideaWorld(idea: string): CosmosKey {
  const text = idea.trim();
  if (!text) return 'game';
  let best: { id: CosmosKey; at: number } | null = null;
  for (const [id, re] of IDEA_WORLDS) {
    const m = re.exec(text);
    if (m && (best === null || m.index < best.at)) best = { id, at: m.index };
  }
  return best?.id ?? 'game';
}

/** The home's idea, carried into the world's "Open studio" link (session only, never sent anywhere). */
export const HOME_IDEA_KEY = 'sina-home-idea';

export function studioLinkWithIdea(studio: string, idea: string | null): string {
  const text = (idea ?? '').trim().slice(0, 500);
  if (!text) return studio;
  return `${studio}${studio.includes('?') ? '&' : '?'}prompt=${encodeURIComponent(text)}`;
}
