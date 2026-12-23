/**
 * Per-world films for the homepage stage. The owner supplies the VIDEO world
 * film (keep it under ~4 MB, H.264 MP4, ~10–20 s, no third-party footage or
 * music); put the file in frontend/public/brand/films/ and set it here, e.g.
 *   video: { src: '/brand/films/video-world.mp4', poster: '/brand/films/video-world.webp' }
 * Mobile keeps its own copy in mobile/src/media/worldFilms.ts.
 */
export interface WorldFilm { src: string; poster?: string }
export const WORLD_FILMS: { video: WorldFilm | null } = {
  video: null,
};
