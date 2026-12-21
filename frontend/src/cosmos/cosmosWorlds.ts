/**
 * The seven worlds of the cinematic universe (/universe) and their world pages
 * (/world/:key). Each world owns its identity: colours, planet art, backdrop,
 * soundtrack and the studio it opens. Copy lives in locales/cosmos.*.json.
 */
import type { WorldMusic } from '../components/cinematic/fx/sfx';

export type CosmosKey = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD' | 'image';

export interface CosmosWorld {
  key: CosmosKey;
  /** Short label on the planet (Latin, as in the brand art). */
  label: string;
  /** Primary, secondary and deep background colours. */
  color: string;
  accent: string;
  deep: string;
  planet: string;
  planetSmall: string;
  /** Wide (16:9) and tall backdrops of the world. */
  scene: string;
  sceneTall: string;
  /** The working studio of this world. */
  studio: string;
  /** SINA's own score for this world (under /sfx). */
  music: WorldMusic;
  /** Display face for the kinetic headline. */
  type: 'serif' | 'grotesk' | 'mono' | 'display';
}

const U = '/brand/universe/';
const art = (k: string) => ({
  planet: `${U}planet-${k}.webp`,
  planetSmall: `${U}planet-${k}-sm.webp`,
  scene: `${U}world-${k}.webp`,
  sceneTall: `${U}world-${k}-tall.webp`,
});

export const COSMOS_WORLDS: CosmosWorld[] = [
  { key: 'game', label: 'GAME', color: '#ff9a2e', accent: '#ffd36b', deep: '#1a0b02', ...art('game'), studio: '/studio?type=game', music: 'music-game', type: 'display' },
  { key: 'web', label: 'WEB', color: '#38a8ff', accent: '#8fe8ff', deep: '#020d1c', ...art('web'), studio: '/website-builder', music: 'music-web', type: 'grotesk' },
  { key: 'video', label: 'VIDEO', color: '#ff5a3c', accent: '#ffc46b', deep: '#1a0603', ...art('video'), studio: '/studio/video', music: 'music-video', type: 'serif' },
  { key: 'audio', label: 'AUDIO', color: '#b45cff', accent: '#f0a8ff', deep: '#0f0420', ...art('audio'), studio: '/studio/audio', music: 'music-audio', type: 'grotesk' },
  {
    key: 'character', label: 'CHARACTER', color: '#ff5fc1', accent: '#9ff3ff', deep: '#18041a', ...art('character'),
    scene: `${U}world-character-stage.webp`, sceneTall: `${U}world-character-stage-tall.webp`,
    studio: '/studio/character', music: 'music-character', type: 'serif',
  },
  { key: 'threeD', label: '3D', color: '#3fb8ff', accent: '#a8f4ff', deep: '#021220', ...art('threeD'), studio: '/studio/asset3d', music: 'music-threeD', type: 'mono' },
  {
    key: 'image', label: 'IMAGE', color: '#ff6fd8', accent: '#7ff7e6', deep: '#12041a', ...art('image'),
    // The image world opens on SINA's own keyframes.
    scene: '/showcase/video-chase.webp', sceneTall: '/showcase/video-fleet.webp',
    studio: '/studio', music: 'music-home', type: 'display',
  },
];

export const COSMOS_KEYS = COSMOS_WORLDS.map((w) => w.key);

export function isCosmosKey(v: unknown): v is CosmosKey {
  return typeof v === 'string' && (COSMOS_KEYS as string[]).includes(v);
}

export function cosmosWorld(k: CosmosKey): CosmosWorld {
  return COSMOS_WORLDS.find((w) => w.key === k) as CosmosWorld;
}

/** The world after / before `k`, wrapping around the ring. */
export function neighbour(k: CosmosKey, step: 1 | -1): CosmosWorld {
  const i = COSMOS_KEYS.indexOf(k);
  const n = COSMOS_WORLDS.length;
  return COSMOS_WORLDS[(i + step + n) % n];
}

export const worldPath = (k: CosmosKey): string => `/world/${k}`;
