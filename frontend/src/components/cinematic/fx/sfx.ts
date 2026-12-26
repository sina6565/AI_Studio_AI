/**
 * SINA sound engine (v3) — one bus for every interface sound on the web app.
 *
 * - Pages fire named cues (`sfx.cue('zoom-in')`, `sfx.cue('ui-hover')`…) at
 *   story beats; anything can subscribe (analytics, haptics, tests).
 * - Sounds are short original MP3s rendered from code by
 *   `tools/audio/render-ui-sounds.ts` (served from `/sfx`), plus the older
 *   WebAudio synth tones as a fallback and for the per-world entry colours.
 * - Autoplay rules: nothing is ever played before the visitor's first
 *   interaction (pointer, key or touch). The browser's audio context is only
 *   created inside that gesture.
 * - Preference: on by default, OFF by default for `prefers-reduced-motion`;
 *   the mute toggle stores the choice (`localStorage['sina-sound']`).
 *   Ambience loops (space, city, robot bay) never play with reduced motion.
 * - Samples load lazily (fetch + decode) after the first gesture, ~0.1 MB for
 *   the UI set; ambience loops load only when a scene asks for them.
 */
import type { SfxCueName } from './worldFx';

export type SfxListener = (cue: SfxCueName, detail?: Record<string, unknown>) => void;
export type WorldMusic = 'music-home' | 'music-game' | 'music-web' | 'music-video' | 'music-audio' | 'music-character' | 'music-threeD';
/** Ambience beds (space, city, robot bay) and SINA's own soft score per world (shared with the mobile app). */
export type Ambience = 'space' | 'city' | 'robot' | WorldMusic;

interface Tone { f0: number; f1: number; dur: number; type: OscillatorType; gain: number; noise?: boolean }

/** Synth recipe per cue (frequencies in Hz, duration in s) — fallback while samples load. */
export const TONES: Record<SfxCueName, Tone> = {
  'intro-hit': { f0: 55, f1: 38, dur: 1.6, type: 'sine', gain: 0.22 },
  warp: { f0: 180, f1: 820, dur: 0.9, type: 'sawtooth', gain: 0.035, noise: true },
  'enter-forge': { f0: 90, f1: 60, dur: 0.8, type: 'square', gain: 0.05 },
  'enter-digital': { f0: 880, f1: 1320, dur: 0.35, type: 'square', gain: 0.03 },
  'enter-cinema': { f0: 220, f1: 165, dur: 1.1, type: 'triangle', gain: 0.06 },
  'enter-sonic': { f0: 330, f1: 660, dur: 0.7, type: 'sine', gain: 0.07 },
  'enter-soul': { f0: 523, f1: 784, dur: 0.9, type: 'sine', gain: 0.05 },
  'enter-forma': { f0: 440, f1: 220, dur: 0.6, type: 'triangle', gain: 0.05 },
  'enter-section': { f0: 140, f1: 420, dur: 0.5, type: 'triangle', gain: 0.04 },
  'ui-select': { f0: 660, f1: 990, dur: 0.12, type: 'triangle', gain: 0.04 },
  'ui-hover': { f0: 1200, f1: 1300, dur: 0.05, type: 'sine', gain: 0.015 },
  whoosh: { f0: 120, f1: 900, dur: 1.2, type: 'sine', gain: 0.03, noise: true },
  'zoom-in': { f0: 110, f1: 440, dur: 1.4, type: 'sine', gain: 0.04, noise: true },
  transition: { f0: 300, f1: 900, dur: 0.5, type: 'sine', gain: 0.02, noise: true },
  chart: { f0: 660, f1: 1320, dur: 0.3, type: 'triangle', gain: 0.03 },
  hit: { f0: 220, f1: 70, dur: 0.18, type: 'square', gain: 0.04 },
  engine: { f0: 70, f1: 95, dur: 0.6, type: 'sawtooth', gain: 0.02 },
  servo: { f0: 220, f1: 420, dur: 0.4, type: 'sawtooth', gain: 0.02 },
  success: { f0: 523, f1: 1046, dur: 0.5, type: 'triangle', gain: 0.04 },
};

/** Sample file (under /sfx) per cue, and its playback gain. */
export const SAMPLES: Partial<Record<SfxCueName, { file: string; gain: number }>> = {
  'intro-hit': { file: 'whoosh', gain: 0.55 },
  whoosh: { file: 'whoosh', gain: 0.6 },
  warp: { file: 'transition', gain: 0.35 },
  'zoom-in': { file: 'zoom', gain: 0.55 },
  transition: { file: 'transition', gain: 0.45 },
  'enter-section': { file: 'transition', gain: 0.4 },
  'ui-select': { file: 'click', gain: 0.5 },
  'ui-hover': { file: 'hover', gain: 0.28 },
  chart: { file: 'chart', gain: 0.35 },
  hit: { file: 'hit', gain: 0.4 },
  engine: { file: 'engine', gain: 0.25 },
  servo: { file: 'servo', gain: 0.4 },
  success: { file: 'success', gain: 0.5 },
};

export const AMBIENCE_FILES: Record<Ambience, { file: string; gain: number }> = {
  space: { file: 'ambience-space', gain: 0.16 },
  city: { file: 'ambience-city', gain: 0.2 },
  robot: { file: 'ambience-robot', gain: 0.14 },
  // Soft per-world score (owner, 2026-12-19), the same original loops as the mobile app
  // (mobile/assets/sfx/music-*.mp3, rendered by tools/audio/music.ts). Muted until the visitor turns sound on.
  'music-home': { file: 'music-home', gain: 0.22 },
  'music-game': { file: 'music-game', gain: 0.22 },
  'music-web': { file: 'music-web', gain: 0.22 },
  'music-video': { file: 'music-video', gain: 0.22 },
  'music-audio': { file: 'music-audio', gain: 0.24 },
  'music-character': { file: 'music-character', gain: 0.22 },
  'music-threeD': { file: 'music-threeD', gain: 0.22 },
};

/** The soft score for a world on the homepage stage (null = the home score). */
export function musicForWorld(world: string | null | undefined): WorldMusic {
  const k = ['game', 'web', 'video', 'audio', 'character', 'threeD'].includes(String(world)) ? String(world) : 'home';
  return `music-${k}` as WorldMusic;
}

/** Per-section ambience on the landing: neon/wire cities hum, the character bay whirs, everything else is deep space. */
export function ambienceForWorld(world: string | null | undefined): Ambience {
  if (world === 'web' || world === 'threeD') return 'city';
  if (world === 'character') return 'robot';
  return 'space';
}

/**
 * Orchestral entry cue per section (2026-12-25): short cuts of a licensed orchestral track
 * (Grand_Project, Pixabay Content License; see docs/SOUND_DESIGN.md), one colour per section.
 * Built by tools/audio/licensed/build-intro-and-cues.sh into /sfx/section-<id>.mp3.
 */
export type SectionCue = 'chat' | 'image' | 'video' | 'threeD' | 'game' | 'music' | 'web';
export const SECTION_CUES: readonly SectionCue[] = ['chat', 'image', 'video', 'threeD', 'game', 'music', 'web'];
export const SECTION_CUE_GAIN = 0.7;

/** The section cue for a world / section key (audio → music, character → 3D). Unknown keys → null. */
export function sectionCueFor(key: string | null | undefined): SectionCue | null {
  if (key === 'audio') return 'music';
  if (key === 'character' || key === '3d') return 'threeD';
  return (SECTION_CUES as readonly string[]).includes(String(key)) ? (key as SectionCue) : null;
}

export const SOUND_PREF_KEY = 'sina-sound';

/** Minimum gap per cue so a fast scroll never machine-guns a sound (ms). */
export function cueGap(name: SfxCueName): number {
  if (name === 'ui-hover') return 70;
  if (name === 'chart') return 450;
  if (name === 'hit') return 120;
  return 280;
}

/** The stored preference, or the default (off for reduced motion). Pure, for tests. */
export function resolveSoundPref(stored: string | null, reducedMotion: boolean): boolean {
  if (stored === 'on') return true;
  if (stored === 'off') return false;
  // Owner, 2026-12-19: soft music is muted by default; the visitor turns it on.
  void reducedMotion;
  return false;
}

type StateListener = (state: { enabled: boolean; unlocked: boolean; pref: boolean }) => void;

const hasWindow = () => typeof window !== 'undefined';
const prefersReduced = () => hasWindow() && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isJsdom = () => typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);

class SfxBus {
  private listeners = new Set<SfxListener>();
  private stateListeners = new Set<StateListener>();
  private pref = false;
  private unlocked = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private last = new Map<SfxCueName, number>();
  private ambienceWanted: Ambience | null = null;
  private ambienceNow: { name: Ambience; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private installed = false;

  constructor() {
    if (!hasWindow()) return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(SOUND_PREF_KEY);
    } catch {
      stored = null;
    }
    this.pref = resolveSoundPref(stored, prefersReduced());
  }

  /** Listen for the first gesture (idempotent). Called by the app shell / landing. */
  install(): void {
    if (this.installed || !hasWindow()) return;
    this.installed = true;
    const unlock = () => {
      this.unlock();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('touchstart', unlock, true);
  }

  /** True when sounds actually play: preference on and a gesture has happened. */
  isEnabled(): boolean {
    return this.pref && this.unlocked;
  }

  /** The visitor's preference (what the mute toggle shows). */
  isPreferred(): boolean {
    return this.pref;
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Mute toggle: stores the choice. Turning on also counts as the unlocking gesture. */
  setEnabled(on: boolean): void {
    this.pref = on;
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, on ? 'on' : 'off');
    } catch {
      /* private mode */
    }
    if (on) this.unlock();
    else this.stopAmbience();
    if (this.ctx) {
      if (on) void this.ctx.resume().catch(() => undefined);
      else void this.ctx.suspend().catch(() => undefined);
    }
    this.emitState();
  }

  /** Called from inside a user gesture. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    if (this.pref) {
      this.ensureCtx();
      this.preload();
      if (this.ambienceWanted) this.startAmbience(this.ambienceWanted);
    }
    this.emitState();
  }

  on(fn: SfxListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  subscribe(fn: StateListener): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  cue(name: SfxCueName, detail?: Record<string, unknown>): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.last.get(name) ?? -Infinity;
    if (now - prev < cueGap(name)) return;
    this.last.set(name, now);
    this.listeners.forEach((fn) => {
      try {
        fn(name, detail);
      } catch {
        /* a listener must never break the page */
      }
    });
    if (this.isEnabled()) this.play(name);
  }

  /**
   * Play a section's orchestral entry cue (falls back to the soft 'enter-section' tone while
   * the sample loads). Listeners get 'enter-section' with `{ section }`.
   */
  section(key: string | null | undefined): void {
    const id = sectionCueFor(key);
    if (!id) return;
    this.listeners.forEach((fn) => {
      try {
        fn('enter-section', { section: id });
      } catch {
        /* ignore */
      }
    });
    if (!this.isEnabled()) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const file = `section-${id}`;
    const asked = typeof performance !== 'undefined' ? performance.now() : Date.now();
    void this.load(file).then((buf) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      // A cue that arrives late would no longer belong to the tap; play the soft tone instead.
      if (!buf || now - asked > 900) { this.play('enter-section'); return; }
      try {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.value = SECTION_CUE_GAIN;
        src.connect(g);
        g.connect(this.master ?? ctx.destination);
        src.start();
      } catch {
        /* decoration only */
      }
    });
  }

  /** Ask for an ambience bed (null = silence). Crossfades; respects mute and reduced motion. */
  setAmbience(name: Ambience | null): void {
    this.ambienceWanted = name;
    if (!this.isEnabled() || prefersReduced()) {
      if (!name) this.stopAmbience();
      return;
    }
    if (name) this.startAmbience(name);
    else this.stopAmbience();
  }

  private emitState(): void {
    const s = { enabled: this.isEnabled(), unlocked: this.unlocked, pref: this.pref };
    this.stateListeners.forEach((fn) => {
      try {
        fn(s);
      } catch {
        /* ignore */
      }
    });
  }

  private ensureCtx(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (!hasWindow() || isJsdom()) return null;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private load(file: string): Promise<AudioBuffer | null> {
    const hit = this.buffers.get(file);
    if (hit) return Promise.resolve(hit);
    const pending = this.loading.get(file);
    if (pending) return pending;
    const ctx = this.ensureCtx();
    if (!ctx || typeof fetch !== 'function') return Promise.resolve(null);
    const p = fetch(`/sfx/${file}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => ctx.decodeAudioData(data))
      .then((buf) => {
        this.buffers.set(file, buf);
        return buf;
      })
      .catch(() => null);
    this.loading.set(file, p);
    return p;
  }

  private preload(): void {
    const files = new Set(Object.values(SAMPLES).map((s) => s!.file));
    SECTION_CUES.forEach((id) => files.add(`section-${id}`));
    files.forEach((f) => void this.load(f));
  }

  private play(name: SfxCueName): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const sample = SAMPLES[name];
    const buf = sample ? this.buffers.get(sample.file) : undefined;
    try {
      if (sample && buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.value = sample.gain;
        src.connect(g);
        g.connect(this.master ?? ctx.destination);
        src.start();
        // World entries keep their own synth colour on top of the sample.
        return;
      }
      if (sample) void this.load(sample.file);
      this.synth(ctx, TONES[name]);
    } catch {
      /* audio is decoration only */
    }
  }

  private synth(ctx: AudioContext, tone: Tone): void {
    const t0 = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(tone.gain, t0 + Math.min(0.08, tone.dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.dur);
    g.connect(this.master ?? ctx.destination);
    const o = ctx.createOscillator();
    o.type = tone.type;
    o.frequency.setValueAtTime(tone.f0, t0);
    o.frequency.exponentialRampToValueAtTime(tone.f1, t0 + tone.dur);
    o.connect(g);
    o.start(t0);
    o.stop(t0 + tone.dur + 0.05);
    if (tone.noise) {
      const len = Math.floor(ctx.sampleRate * tone.dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(600, t0);
      bp.frequency.exponentialRampToValueAtTime(3200, t0 + tone.dur);
      src.connect(bp);
      bp.connect(g);
      src.start(t0);
    }
  }

  private startAmbience(name: Ambience): void {
    if (this.ambienceNow?.name === name) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const spec = AMBIENCE_FILES[name];
    void this.load(spec.file).then((buf) => {
      if (!buf || this.ambienceWanted !== name || !this.isEnabled()) return;
      if (this.ambienceNow?.name === name) return;
      this.stopAmbience();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.linearRampToValueAtTime(spec.gain, ctx.currentTime + 1.6);
      src.connect(g);
      g.connect(this.master ?? ctx.destination);
      src.start();
      this.ambienceNow = { name, src, gain: g };
    });
  }

  private stopAmbience(): void {
    const cur = this.ambienceNow;
    if (!cur || !this.ctx) {
      this.ambienceNow = null;
      return;
    }
    const t = this.ctx.currentTime;
    try {
      cur.gain.gain.cancelScheduledValues(t);
      cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
      cur.gain.gain.linearRampToValueAtTime(0.0001, t + 1.1);
      cur.src.stop(t + 1.2);
    } catch {
      /* already stopped */
    }
    this.ambienceNow = null;
  }
}

export const sfx = new SfxBus();
