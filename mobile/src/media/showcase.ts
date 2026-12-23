import type { ImageSourcePropType } from 'react-native';

/**
 * Showcase media for the worlds (mobile v2, owner 2026-12-19) — all original
 * to SINA AI STUDIO, no third-party footage, characters or logos:
 *
 * - PRO_GAMES (owner, 2026-12-21: "show the rally, and games that look
 *   professional"): five short muted H.264 loops recorded from SINA's own
 *   builds — the landing's in-engine scenes (desert rally, fighting duel,
 *   space shooter; drawn by code in frontend/src/components/cinematic/scenes/
 *   GameReel.tsx) and two real Godot builds with the pro 3D look (CC0 asset
 *   library): the 3D arena and the 3D lane runner. The rally leads. Each has
 *   a poster frame, used as its thumbnail and where video does not play.
 * - GENRE_SHOTS: real screenshots of builder output for the action game
 *   types (casual types — match-3, quiz, puzzles, flyer — are text only).
 * - VIDEO_SCENES: original sci-fi film stills made for SINA (a crystal titan
 *   in a night city, a starship fleet, a hover-car chase, a red-desert
 *   explorer). Generated for this project; no franchise characters.
 */
type L = { en: string; fa: string };
export interface ProGame { id: string; clip: number; poster: ImageSourcePropType; title: L; genre: L }

export const PRO_GAMES: ProGame[] = [
  { id: 'rally', clip: require('../../assets/showcase/pro-rally.mp4'), poster: require('../../assets/showcase/pro-rally.webp'), title: { en: 'Desert Rally', fa: 'رالی کویر' }, genre: { en: 'Racing · Rally', fa: 'مسابقه · رالی' } },
  { id: 'fight', clip: require('../../assets/showcase/pro-fight.mp4'), poster: require('../../assets/showcase/pro-fight.webp'), title: { en: 'Neon Duel', fa: 'دوئل نئون' }, genre: { en: 'Fighting', fa: 'مبارزه‌ای' } },
  { id: 'shooter', clip: require('../../assets/showcase/pro-shooter.mp4'), poster: require('../../assets/showcase/pro-shooter.webp'), title: { en: 'Star Strike', fa: 'حمله‌ی ستاره‌ای' }, genre: { en: 'Space shooter', fa: 'شوتر فضایی' } },
  { id: 'arena3d', clip: require('../../assets/showcase/pro-arena3d.mp4'), poster: require('../../assets/showcase/pro-arena3d.webp'), title: { en: 'Star Arena 3D', fa: 'آرنای ستاره‌ها' }, genre: { en: '3D action arena', fa: 'آرنای اکشن سه‌بعدی' } },
  { id: 'runner3d', clip: require('../../assets/showcase/pro-runner3d.mp4'), poster: require('../../assets/showcase/pro-runner3d.webp'), title: { en: 'Neon Run 3D', fa: 'دوی نئون' }, genre: { en: '3D lane runner', fa: 'دونده‌ی سه‌بعدی' } },
];

/** Casual game types: listed as text only, never as showcase visuals. */
export const CASUAL_GENRES = ['match3', 'quiz', 'slide_puzzle', 'memory_pairs', 'maze', 'flyer2d'];

export const GENRE_SHOTS: Partial<Record<string, ImageSourcePropType>> = {
  arena3d: require('../../assets/showcase/genre-arena3d.webp'),
  runner3d: require('../../assets/showcase/genre-runner3d.webp'),
  platformer2d: require('../../assets/showcase/genre-platformer2d.webp'),
  topdown_shooter2d: require('../../assets/showcase/genre-topdown_shooter2d.webp'),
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
