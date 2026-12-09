/**
 * The six SINA worlds, in journey order. Shared by the WebGL planets and the
 * in-world HTML scenes so colors, order and destinations stay in sync.
 * Theme colors follow the owner's six-worlds reference (game orange, web blue,
 * video purple, audio green, character pink, 3D teal).
 */

export type WorldKey = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';

export interface WorldDef {
  key: WorldKey;
  /** Planet label in the hero (as in the reference art). */
  label: string;
  /** Primary theme color. */
  color: string;
  /** Secondary/accent color. */
  accent: string;
  /** Planet surface palette: deep, mid, emissive. */
  surface: [string, string, string];
  /** Surface style used by the planet shader: 0 rocky, 1 banded gas, 2 tech lattice. */
  pattern: 0 | 1 | 2;
  /** Orbit angle (radians) at t=0, chosen to echo the reference layout. */
  angle: number;
  /** Planet radius in scene units. */
  radius: number;
  /** Illustration from the owner's six-worlds artwork. */
  island: string;
  /** Destination inside the app (auth-guarded by the page). */
  route: string;
  /** Atmosphere strength override (darker palettes need more rim light). */
  atmo?: number;
  /** How far above the planet the world camera looks, in planet radii (lower = planet higher in frame). */
  lookLift?: number;
}

const deg = (d: number): number => (d * Math.PI) / 180;

export const WORLDS: WorldDef[] = [
  {
    key: 'game', label: 'GAME', color: '#ff8a1f', accent: '#ffd36b',
    surface: ['#2a0d04', '#b8420c', '#ffb347'], pattern: 0, angle: deg(-160), radius: 0.72,
    island: '/brand/island-game.webp', route: '/studio?type=game',
  },
  {
    key: 'web', label: 'WEB', color: '#2f9bff', accent: '#7fe3ff',
    surface: ['#04122e', '#0f4fa8', '#6fd8ff'], pattern: 2, angle: deg(-114), radius: 0.68,
    island: '/brand/island-web.webp', route: '/website-builder',
  },
  {
    key: 'video', label: 'VIDEO', color: '#a855f7', accent: '#f0abfc',
    // Brighter palette + stronger rim and a higher framing so the planet reads clearly behind the film strip.
    surface: ['#2a0b52', '#7c3aed', '#f0abfc'], pattern: 1, angle: deg(-54), radius: 0.7,
    island: '/brand/island-video.webp', route: '/studio?type=video', atmo: 2.1, lookLift: 1.05,
  },
  {
    key: 'audio', label: 'AUDIO', color: '#34e27a', accent: '#b6ff6b',
    surface: ['#031a0c', '#13804a', '#8dff9f'], pattern: 1, angle: deg(158), radius: 0.74,
    island: '/brand/island-audio.webp', route: '/studio?type=audio',
  },
  {
    key: 'character', label: 'CHARACTER', color: '#ff4fb8', accent: '#ffc2ec',
    surface: ['#2a0418', '#a3195f', '#ff8fd0'], pattern: 0, angle: deg(112), radius: 0.8,
    island: '/brand/island-character.webp', route: '/studio?type=image',
  },
  {
    key: 'threeD', label: '3D', color: '#19e0d0', accent: '#9bfff5',
    surface: ['#021c1d', '#0b7f86', '#7ffff0'], pattern: 2, angle: deg(30), radius: 0.78,
    island: '/brand/island-3d.webp', route: '/studio/3d',
  },
];

export const ORBIT_RADIUS = 6.1;
/** Orbit angular speed (rad/s): one revolution takes ~17 minutes. */
export const ORBIT_SPEED = 0.006;
