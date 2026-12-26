/**
 * The entry's orchestral score (owner, 2026-12-24): a 12 s cut of "Epic Cinematic Intro_26sec"
 * by Grand_Project (Pixabay Content License), -14 LUFS with a clean fade — see docs/SOUND_DESIGN.md.
 *
 * Drop-in path: replacing the file at INTRO_SCORE_SRC (same name, MP3) changes the music with no
 * code change. A missing or broken file is reported through `onMissing`, so the caller can fall
 * back (the logo film's own soundtrack, or silence) instead of failing.
 *
 * Browsers allow sound only after a gesture, so `start()` must be called from inside one
 * (the "Sound on" button). It never throws.
 */
export const INTRO_SCORE_SRC = '/sfx/intro/sina-intro-orchestral.mp3';
export const INTRO_SCORE_SECONDS = 12;
export const INTRO_SCORE_VOLUME = 0.9;

export interface IntroScore {
  /** Start (or resume) at `offset` seconds. Resolves true when the browser started playback. */
  start(offset?: number): Promise<boolean>;
  /** Fade out over `ms` and stop. */
  fadeOut(ms?: number): void;
  stop(): void;
  readonly playing: boolean;
}

export function createIntroScore(opts: { src?: string; volume?: number; onMissing?: () => void } = {}): IntroScore {
  const volume = opts.volume ?? INTRO_SCORE_VOLUME;
  let el: HTMLAudioElement | null = null;
  let playing = false;
  let fadeTimer: number | undefined;
  let missingReported = false;

  const missing = () => {
    playing = false;
    if (missingReported) return;
    missingReported = true;
    opts.onMissing?.();
  };

  const ensure = (): HTMLAudioElement | null => {
    if (el) return el;
    if (typeof Audio === 'undefined') return null;
    try {
      el = new Audio(opts.src ?? INTRO_SCORE_SRC);
      el.preload = 'auto';
      el.volume = volume;
      el.addEventListener('error', missing);
      el.addEventListener('ended', () => { playing = false; });
    } catch {
      el = null;
    }
    return el;
  };

  const clearFade = () => {
    if (fadeTimer !== undefined) window.clearInterval(fadeTimer);
    fadeTimer = undefined;
  };

  return {
    get playing() { return playing; },
    async start(offset = 0) {
      const a = ensure();
      if (!a) { missing(); return false; }
      clearFade();
      try {
        if (offset > 0 && offset < INTRO_SCORE_SECONDS - 0.5) a.currentTime = offset;
        a.volume = volume;
        const p = a.play?.();
        if (p && typeof (p as Promise<void>).then === 'function') await p;
        playing = true;
        return true;
      } catch {
        // NotAllowedError (no gesture) is not a missing file; a decode / 404 error is reported by 'error'.
        playing = false;
        return false;
      }
    },
    fadeOut(ms = 900) {
      const a = el;
      if (!a || !playing) { this.stop(); return; }
      clearFade();
      const from = a.volume;
      const steps = Math.max(1, Math.round(ms / 50));
      let i = 0;
      fadeTimer = window.setInterval(() => {
        i += 1;
        try { a.volume = Math.max(0, from * (1 - i / steps)); } catch { /* ignore */ }
        if (i >= steps) { clearFade(); this.stop(); }
      }, 50);
    },
    stop() {
      clearFade();
      playing = false;
      try { el?.pause(); } catch { /* jsdom */ }
    },
  };
}
