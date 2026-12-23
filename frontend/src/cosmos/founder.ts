/**
 * Founder section media. Drop `founder.jpg` (portrait, ~1200 px tall, 4:5)
 * and/or `founder-talking.mp4` (talking portrait, H.264 + AAC, ≤ 8 MB) into
 * frontend/public/brand/founder/ and rebuild: vite.config.ts detects them at
 * build time, so the page never requests a file that is not there.
 */
declare const __SINA_FOUNDER__: { portrait: boolean; video: boolean } | undefined;

export const FOUNDER_DIR = '/brand/founder/';
export const FOUNDER_PORTRAIT = `${FOUNDER_DIR}founder.jpg`;
export const FOUNDER_VIDEO = `${FOUNDER_DIR}founder-talking.mp4`;

export function founderMedia(): { portrait: string | null; video: string | null } {
  const flags = typeof __SINA_FOUNDER__ !== 'undefined' && __SINA_FOUNDER__ ? __SINA_FOUNDER__ : { portrait: false, video: false };
  return { portrait: flags.portrait ? FOUNDER_PORTRAIT : null, video: flags.video ? FOUNDER_VIDEO : null };
}
