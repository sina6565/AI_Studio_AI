import type { ImageSourcePropType } from 'react-native';

/**
 * Showcase media for the worlds (mobile v2, owner 2026-12-19) — all original
 * to SINA AI STUDIO, no third-party footage, characters or logos:
 *
 * - GAMEPLAY_REEL: a 26 s muted loop cut from SINA's own games — the web
 *   landing's live in-engine scenes (fighting duel, rally stage, arcade
 *   shooter; drawn by code in frontend/src/components/cinematic/scenes/
 *   GameReel.tsx) recorded in a browser, plus real builds from SINA's Godot
 *   game builder (neon 3D arena, top-down racing, match-3, endless flyer).
 * - GAME_STILLS: four frames of that reel, for the poster and for platforms
 *   where video does not play (web preview, tests).
 * - GENRE_SHOTS: real screenshots of builder output, one per game type that
 *   has one (types without a capture keep their animated preview).
 * - VIDEO_SCENES: original sci-fi film stills made for SINA (a crystal titan
 *   in a night city, a starship fleet, a hover-car chase, a red-desert
 *   explorer). Generated for this project; no franchise characters.
 */
export const GAMEPLAY_REEL: number = require('../../assets/showcase/gameplay-reel.mp4');

export const GAME_STILLS: ImageSourcePropType[] = [
  require('../../assets/showcase/game-still-fight.webp'),
  require('../../assets/showcase/game-still-arena.webp'),
  require('../../assets/showcase/game-still-rally.webp'),
  require('../../assets/showcase/game-still-arcade.webp'),
];

export const GENRE_SHOTS: Partial<Record<string, ImageSourcePropType>> = {
  arena3d: require('../../assets/showcase/genre-arena3d.webp'),
  platformer2d: require('../../assets/showcase/genre-platformer2d.webp'),
  topdown_shooter2d: require('../../assets/showcase/genre-topdown_shooter2d.webp'),
  match3: require('../../assets/showcase/genre-match3.webp'),
  flyer2d: require('../../assets/showcase/genre-flyer2d.webp'),
  quiz: require('../../assets/showcase/genre-quiz.webp'),
  racing2d: require('../../assets/showcase/genre-racing2d.webp'),
  tower_defense2d: require('../../assets/showcase/genre-tower_defense2d.webp'),
};

export type VideoSceneId = 'titan' | 'fleet' | 'chase' | 'dunes';

export const VIDEO_SCENES: { id: VideoSceneId; still: ImageSourcePropType; thumb: ImageSourcePropType; title: string }[] = [
  { id: 'titan', still: require('../../assets/showcase/video-scene-titan.webp'), thumb: require('../../assets/showcase/video-thumb-titan.webp'), title: 'NIGHT TITAN' },
  { id: 'fleet', still: require('../../assets/showcase/video-scene-fleet.webp'), thumb: require('../../assets/showcase/video-thumb-fleet.webp'), title: 'THE ARMADA' },
  { id: 'chase', still: require('../../assets/showcase/video-scene-chase.webp'), thumb: require('../../assets/showcase/video-thumb-chase.webp'), title: 'NEON PURSUIT' },
  { id: 'dunes', still: require('../../assets/showcase/video-scene-dunes.webp'), thumb: require('../../assets/showcase/video-thumb-dunes.webp'), title: 'RED HORIZON' },
];
