/**
 * Promo v2 (owner, 2026-12-25): every creation screen shows the build as
 * stage pills under the prompt, as in the official promo films
 * (WIREFRAME → BLOCKOUT → TEXTURED → PLAYABLE for games). Pure data + maths
 * shared with the web (frontend/src/components/demoV2/demoV2.ts).
 */
export type StageWorld = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';

export const V2_STAGES: Record<StageWorld, readonly string[]> = {
  game: ['wireframe', 'blockout', 'textured', 'playable'],
  web: ['layout', 'hero', 'copy', 'published'],
  video: ['storyboard', 'keyframes', 'motion', 'cut'],
  audio: ['compose', 'arrange', 'mix', 'master'],
  character: ['sketch', 'model', 'texture', 'voice'],
  threeD: ['wireframe', 'blockout', 'textured', 'ready'],
};

/**
 * Which stage is lit for a job: nothing yet / queued / failed → the first;
 * running → spread over the middle stages by percent; completed → the last.
 */
export function stageIndex(status: string | null | undefined, percent: number | null | undefined, n: number): number {
  if (n <= 1) return 0;
  if (status === 'completed') return n - 1;
  if (status === 'processing' || status === 'running' || status === 'in_progress') {
    const p = Math.max(0, Math.min(100, percent ?? 0));
    return Math.min(n - 2, 1 + Math.floor((p / 100) * (n - 2)));
  }
  return 0;
}
