/**
 * The six SINA worlds, in journey order. Shared by the WebGL planets and the
 * in-world HTML scenes so colors, order and destinations stay in sync.
 * Theme colors follow the owner's six-worlds reference (game orange, web blue,
 * video purple, audio green, character pink, 3D teal).
 */

export type PlanetKind = 'terran' | 'gas' | 'rocky' | 'ice';

export const PLANET_KIND_INDEX: Record<PlanetKind, number> = { terran: 0, gas: 1, rocky: 2, ice: 3 };

export type WorldKey = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';

export interface WorldDef {
  key: WorldKey;
  /** Planet label in the hero (as in the reference art). */
  label: string;
  /** Primary theme color. */
  color: string;
  /** Secondary/accent color. */
  accent: string;
  /** Planet surface palette: deep (oceans/plains), mid (land/bands), high (peaks/highlights). */
  surface: [string, string, string];
  /** Self-lit night-side features: city lights, lava rifts, glowing ice cracks. */
  night: string;
  /** Procedural planet type: terran (oceans, land, clouds), gas giant, rocky/volcanic, ice. */
  kind: PlanetKind;
  /** Optional planetary ring (inner/outer in planet radii). */
  ring?: { inner: number; outer: number; colors: [string, string] };
  /** Axial tilt in radians. */
  tilt: number;
  /** Orbit angle (radians) at t=0, chosen to echo the reference layout. */
  angle: number;
  /** Planet radius in scene units. */
  radius: number;
  /** Illustration from the owner's six-worlds artwork. */
  island: string;
  /** Destination inside the app (auth-guarded by the page). */
  route: string;
  /** How far above the planet the world camera looks, in planet radii (lower = planet higher in frame). */
  lookLift?: number;
}

const deg = (d: number): number => (d * Math.PI) / 180;

export const WORLDS: WorldDef[] = [
  {
    key: 'game', label: 'GAME', color: '#ff8a1f', accent: '#ffd36b',
    surface: ['#3a1206', '#b5531c', '#f2b36a'], night: '#ff7a1a', kind: 'rocky', tilt: 0.18, angle: deg(-160), radius: 0.72,
    island: '/brand/island-game.webp', route: '/studio?type=game',
  },
  {
    key: 'web', label: 'WEB', color: '#2f9bff', accent: '#7fe3ff',
    surface: ['#0a3c8c', '#2f7d6a', '#b9d9a8'], night: '#6fe3ff', kind: 'terran', tilt: 0.41, angle: deg(-132), radius: 0.7,
    island: '/brand/island-web.webp', route: '/website-builder',
  },
  {
    key: 'video', label: 'VIDEO', color: '#a855f7', accent: '#f0abfc',
    surface: ['#3b1670', '#9a5ae6', '#f3d2ff'], night: '#e879f9', kind: 'gas', tilt: 0.47,
    ring: { inner: 1.35, outer: 2.25, colors: ['#b98ae8', '#f6e3ff'] }, angle: deg(-54), radius: 0.8,
    island: '/brand/island-video.webp', route: '/studio?type=video',
    // Higher framing so the planet rises clearly behind the film strip.
    lookLift: 1.05,
  },
  {
    key: 'audio', label: 'AUDIO', color: '#34e27a', accent: '#b6ff6b',
    surface: ['#1d6b45', '#6fcf8e', '#e8ffd6'], night: '#8dff9f', kind: 'gas', tilt: 0.12, angle: deg(171), radius: 0.8,
    island: '/brand/island-audio.webp', route: '/studio?type=audio',
  },
  {
    key: 'character', label: 'CHARACTER', color: '#ff4fb8', accent: '#ffc2ec',
    surface: ['#3a0a3e', '#c2477e', '#ffc7de'], night: '#ff8fd0', kind: 'terran', tilt: 0.3, angle: deg(106), radius: 0.8,
    island: '/brand/island-character.webp', route: '/studio?type=image',
  },
  {
    key: 'threeD', label: '3D', color: '#19e0d0', accent: '#9bfff5',
    surface: ['#0a5a63', '#5fc9c4', '#eafffd'], night: '#7ffff0', kind: 'ice', tilt: 0.35,
    ring: { inner: 1.4, outer: 1.95, colors: ['#5fd6cc', '#dafffa'] }, angle: deg(30), radius: 0.74,
    island: '/brand/island-3d.webp', route: '/studio/3d',
  },
];

export const ORBIT_RADIUS = 6.1;
/** Orbit angular speed (rad/s): one revolution takes ~17 minutes. */
export const ORBIT_SPEED = 0.006;
