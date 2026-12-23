/**
 * The film shown in the VIDEO world's screen (owner, 2026-12-19: the owner
 * supplies this film; nothing is invented here).
 *
 * To add it, drop the file at mobile/assets/films/video-world.mp4 (H.264,
 * 16:9, ~10–20 s, muted loop, keep it under ~4 MB) and change the ONE line
 * below to:
 *
 *   export const VIDEO_WORLD_FILM: number | null = require('../../assets/films/video-world.mp4');
 *
 * Until then the screen shows a clean "your film here" placeholder.
 */
export const VIDEO_WORLD_FILM: number | null = null;
