/**
 * The six SINA worlds, in journey order (owner's reference: GAME → WEB →
 * VIDEO → AUDIO → CHARACTER → 3D). Shared by the hero universe, the scroll
 * camera and the in-world scenes so order, art and destinations stay in sync.
 */

export type WorldKey = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';

export interface WorldDef {
  key: WorldKey;
  /** Planet label as in the reference art. */
  label: string;
  /** Primary theme colour (labels, glows, step orbs). */
  color: string;
  /** Secondary/accent colour. */
  accent: string;
  /** Illustrated planet (transparent WebP, 768 px) and its 384 px version. */
  planet: string;
  planetSmall: string;
  /** The world the camera enters: wide (16:9) and tall (phones) backdrops. */
  scene: string;
  sceneTall: string;
  /** Destination inside the app (auth-guarded by the page). */
  route: string;
  /**
   * True when the world opens a working page. All six do: VIDEO renders
   * storyboards/keyframes and shows an honest "needs a GPU video model" state
   * for the final clip until one is hosted.
   */
  live: boolean;
  /**
   * Where the six steps sit inside the scene, in % of the stage (LTR; mirrored
   * for RTL). A path through the world, never a card list.
   */
  path: [number, number][];
  /** Shows the gold Plus badge: a Plus-only feature (website builder, 3D character; Android export lives on game jobs). */
  plus?: boolean;
  /** The scene already paints the route (no drawn trail on wide screens). */
  paintedPath?: boolean;
}

const U = '/brand/universe/';
const asset = (k: WorldKey) => ({
  planet: `${U}planet-${k}.webp`,
  planetSmall: `${U}planet-${k}-sm.webp`,
  scene: `${U}world-${k}.webp`,
  sceneTall: `${U}world-${k}-tall.webp`,
});

export const WORLDS: WorldDef[] = [
  {
    key: 'game', label: 'GAME', color: '#ff9a2e', accent: '#ffd36b', ...asset('game'),
    route: '/studio?type=game', live: true, paintedPath: true,
    // On the scene's own glowing quest road, portal by portal up to the castle.
    path: [[59.7, 82.6], [46.2, 63.8], [49, 48.1], [63.1, 41.7], [73.5, 34.3], [82.9, 22.4]],
  },
  {
    key: 'web', label: 'WEB', color: '#38a8ff', accent: '#8fe8ff', ...asset('web'),
    route: '/website-builder', live: true, plus: true,
    path: [[44, 74], [53, 56], [62, 74], [71, 54], [80, 72], [89, 50]],
  },
  {
    key: 'video', label: 'VIDEO', color: '#ff5a3c', accent: '#ffc46b', ...asset('video'),
    route: '/studio/video', live: true,
    path: [[44, 74], [53, 58], [62, 76], [71, 58], [80, 76], [89, 56]],
  },
  {
    key: 'audio', label: 'AUDIO', color: '#b45cff', accent: '#f0a8ff', ...asset('audio'),
    route: '/studio/audio', live: true,
    path: [[44, 72], [53, 54], [62, 72], [71, 54], [80, 72], [89, 54]],
  },
  {
    key: 'character', label: 'CHARACTER', color: '#ff5fc1', accent: '#9ff3ff', ...asset('character'),
    // v3: the lab with an empty holo-stage; the heroine turns on it (scenes/CharacterTurntable).
    scene: `${U}world-character-stage.webp`, sceneTall: `${U}world-character-stage-tall.webp`,
    route: '/studio/character', live: true, plus: true,
    path: [[44, 76], [53, 60], [44, 44], [53, 28], [62, 44], [62, 76]],
  },
  {
    key: 'threeD', label: '3D', color: '#3fb8ff', accent: '#a8f4ff', ...asset('threeD'),
    route: '/studio/asset3d', live: true,
    path: [[44, 76], [53, 58], [62, 76], [71, 58], [80, 76], [89, 58]],
  },
];

export const worldIndex = (k: WorldKey): number => WORLDS.findIndex((w) => w.key === k);
