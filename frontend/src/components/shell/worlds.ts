/** The six worlds as app entry tiles; every world opens its own working page. */
export type WorldKey = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';

export interface AppWorld {
  key: WorldKey;
  live: boolean;
  route: string;
  image: string;
  /** Neon accent of the world, used for its tile edge and glow. */
  color: string;
}

export const APP_WORLDS: AppWorld[] = [
  { key: 'game', live: true, route: '/studio?type=game', image: '/brand/island-game.webp', color: '#ffab3d' },
  { key: 'web', live: true, route: '/website-builder', image: '/brand/island-web.webp', color: '#4fc3ff' },
  { key: 'video', live: true, route: '/studio/video', image: '/brand/island-video.webp', color: '#c084fc' },
  { key: 'audio', live: true, route: '/studio/audio', image: '/brand/island-audio.webp', color: '#5fe08a' },
  { key: 'character', live: true, route: '/studio/character', image: '/brand/island-character.webp', color: '#ff6fb5' },
  { key: 'threeD', live: true, route: '/studio/asset3d', image: '/brand/island-3d.webp', color: '#2fe0d0' },
];
