import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * SINA mobile sound engine (v4) — the same original UI sound kit as the web
 * (rendered from code by tools/audio/render-ui-sounds.ts + music.ts, self-made).
 *
 * - MUTED until the user taps the sound toggle (owner, 2026-12-19); the
 *   choice is stored under SOUND_PREF_KEY and remembered.
 * - Music: a very soft ambient loop on Home and a distinct style per world,
 *   crossfading (~1.8 s) when you enter another world; an instant switch for
 *   reduce motion.
 * - expo-audio is loaded lazily the first time a sound plays, so tests and
 *   devices without the native module simply stay silent.
 * - Fire-and-forget: a failing player never throws into the UI.
 */
export type SoundCue = 'click' | 'transition' | 'whoosh' | 'zoom' | 'chart' | 'servo' | 'success' | 'swoosh' | 'orbit' | 'settle';
export type AmbientTrack = 'home' | 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD' | 'studio' | 'workspace';

export const SOUND_FILES: Record<SoundCue, number> = {
  click: require('../../assets/sfx/click.mp3'),
  transition: require('../../assets/sfx/transition.mp3'),
  whoosh: require('../../assets/sfx/whoosh.mp3'),
  zoom: require('../../assets/sfx/zoom.mp3'),
  chart: require('../../assets/sfx/chart.mp3'),
  servo: require('../../assets/sfx/servo.mp3'),
  success: require('../../assets/sfx/success.mp3'),
  // v2 motion kit (owner, 2026-12-19): very soft swoosh / orbit pass / settle
  swoosh: require('../../assets/sfx/swoosh.mp3'),
  orbit: require('../../assets/sfx/orbit.mp3'),
  settle: require('../../assets/sfx/settle.mp3'),
};

export const AMBIENCE_FILES: Record<AmbientTrack, number> = {
  home: require('../../assets/sfx/music-home.mp3'),
  game: require('../../assets/sfx/music-game.mp3'),
  web: require('../../assets/sfx/music-web.mp3'),
  video: require('../../assets/sfx/music-video.mp3'),
  audio: require('../../assets/sfx/music-audio.mp3'),
  character: require('../../assets/sfx/music-character.mp3'),
  threeD: require('../../assets/sfx/music-threeD.mp3'),
  studio: require('../../assets/sfx/music-studio.mp3'),
  workspace: require('../../assets/sfx/music-workspace.mp3'),
};

/**
 * Orchestral entry cue per section (2026-12-25), the same files as the web: short cuts of a
 * licensed orchestral track (Grand_Project, Pixabay Content License; docs/SOUND_DESIGN.md),
 * built by tools/audio/licensed/build-intro-and-cues.sh.
 */
export type SectionSound = 'chat' | 'image' | 'video' | 'threeD' | 'game' | 'music' | 'web';
export const SECTION_SOUND_FILES: Record<SectionSound, number> = {
  chat: require('../../assets/sfx/section-chat.mp3'),
  image: require('../../assets/sfx/section-image.mp3'),
  video: require('../../assets/sfx/section-video.mp3'),
  threeD: require('../../assets/sfx/section-threeD.mp3'),
  game: require('../../assets/sfx/section-game.mp3'),
  music: require('../../assets/sfx/section-music.mp3'),
  web: require('../../assets/sfx/section-web.mp3'),
};
export const SECTION_SOUND_GAIN = 0.55;
/** The same section cue never repeats sooner than this (ms). */
export const SECTION_REPEAT_GAP_MS = 4000;

/** World / section id → its cue (audio → music, character → 3D). */
export function sectionSoundFor(id: string | null | undefined): SectionSound | null {
  if (id === 'audio') return 'music';
  if (id === 'character') return 'threeD';
  return id && id in SECTION_SOUND_FILES ? (id as SectionSound) : null;
}

/**
 * The entry's 12 s orchestral score (Grand_Project, Pixabay Content License). To change the music,
 * replace mobile/assets/intro/sina-intro-orchestral.mp3 (same name) — no code change.
 */
export const INTRO_SCORE_FILE: number = require('../../assets/intro/sina-intro-orchestral.mp3');
export const INTRO_SCORE_VOLUME = 0.9;

/** Music sits far under everything else. */
export const MUSIC_VOLUME = 0.12;
/** Crossfade between two section tracks (ms); 0 under reduce motion. */
export const CROSSFADE_MS = 1800;
const FADE_STEP_MS = 60;

export const SOUND_GAIN: Record<SoundCue, number> = {
  // v2 (owner, 2026-12-19): everything subtle; touches are a whisper, motion is air
  click: 0.22,
  transition: 0.3,
  whoosh: 0.35,
  zoom: 0.3,
  chart: 0.2,
  servo: 0.2,
  success: 0.35,
  swoosh: 0.32,
  orbit: 0.18,
  settle: 0.3,
};

export const SOUND_PREF_KEY = '@sina-ai-studio/sound';

/** Only an explicit tap turns sound on: muted until the user chooses (stored 'on'). */
export function resolveSoundPref(stored: string | null, _reduceMotion?: boolean): boolean {
  return stored === 'on';
}

/** The orbit pass never repeats sooner than this (ms), so it stays a rare breath of air. */
export const ORBIT_GAP_MS = 12000;

/** Minimum gap between two plays of the same cue (ms). */
export function soundGap(cue: SoundCue): number {
  if (cue === 'orbit') return ORBIT_GAP_MS;
  return cue === 'click' ? 60 : cue === 'chart' ? 400 : 250;
}

type Player = { volume: number; play: () => void; pause?: () => void; loop?: boolean; seekTo?: (s: number) => unknown; remove?: () => void };
type Listener = (on: boolean) => void;

class MobileSound {
  private enabled = false;
  private loaded = false;
  private players = new Map<SoundCue, Player>();
  private last = new Map<SoundCue, number>();
  private listeners = new Set<Listener>();
  private audio: { createAudioPlayer: (src: number) => Player } | null | undefined;
  private ambience: Player | null = null;
  private currentAmbience: AmbientTrack | null = null;
  private appActive = true;
  private ambiencePaused = false;
  private reduceMotion = false;
  private fading: { player: Player; timer: ReturnType<typeof setInterval> }[] = [];
  private sectionPlayers = new Map<SectionSound, Player>();
  private lastSection = 0;
  private lastSectionCue: SectionSound | null = null;
  private score: Player | null = null;

  /** Read the saved choice (call once at start-up). */
  async load(reduceMotion = false): Promise<boolean> {
    let stored: string | null = null;
    try {
      stored = await AsyncStorage.getItem(SOUND_PREF_KEY);
    } catch {
      stored = null;
    }
    this.enabled = resolveSoundPref(stored, reduceMotion);
    this.reduceMotion = reduceMotion;
    this.loaded = true;
    this.emit();
    return this.enabled;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async setEnabled(on: boolean): Promise<void> {
    this.enabled = on;
    if (!on) {
      this.stopAllFades();
      this.ambience?.pause?.();
      this.stopIntroScore(0);
    }
    else if (this.currentAmbience) this.startAmbience(this.currentAmbience);
    this.emit();
    try {
      await AsyncStorage.setItem(SOUND_PREF_KEY, on ? 'on' : 'off');
    } catch {
      /* best effort */
    }
  }

  /** Give foreground audio playback exclusive focus over the section score. */
  pauseAmbience(): void {
    this.ambiencePaused = true;
    this.ambience?.pause?.();
  }

  /** Resume the current section score after foreground audio playback ends. */
  resumeAmbience(): void {
    this.ambiencePaused = false;
    if (this.enabled && this.appActive && this.currentAmbience) this.startAmbience(this.currentAmbience);
  }

  /** Pause ambient music while the app is backgrounded; resume the current section on return. */
  setAppActive(active: boolean): void {
    this.appActive = active;
    if (!active) {
      this.stopAllFades();
      this.ambience?.pause?.();
      this.stopIntroScore(0);
    }
    else if (this.enabled && this.currentAmbience) this.startAmbience(this.currentAmbience);
  }

  /** Tell the engine about reduce motion (crossfades become instant switches). */
  setReduceMotion(on: boolean): void {
    this.reduceMotion = on;
  }

  /** Switch the soft section score, crossfading from the one playing. A null track stops it. */
  setAmbience(track: AmbientTrack | null): void {
    if (track === this.currentAmbience && (this.ambience || !this.enabled)) return;
    this.currentAmbience = track;
    const previous = this.ambience;
    this.ambience = null;
    if (previous) this.fadeOut(previous);
    if (track && this.enabled) this.startAmbience(track, Boolean(previous));
  }

  private fadeOut(player: Player): void {
    if (this.reduceMotion || !CROSSFADE_MS) {
      this.stopPlayer(player);
      return;
    }
    const from = player.volume;
    const steps = Math.max(1, Math.round(CROSSFADE_MS / FADE_STEP_MS));
    let i = 0;
    const entry = { player, timer: setInterval(() => {
      i += 1;
      try {
        player.volume = Math.max(0, from * (1 - i / steps));
      } catch {
        /* ignore */
      }
      if (i >= steps) {
        clearInterval(entry.timer);
        this.fading = this.fading.filter((f) => f !== entry);
        this.stopPlayer(player);
      }
    }, FADE_STEP_MS) };
    this.fading.push(entry);
  }

  private stopPlayer(player: Player): void {
    try {
      player.pause?.();
      player.remove?.();
    } catch {
      /* ignore */
    }
  }

  private stopAllFades(): void {
    this.fading.forEach((f) => {
      clearInterval(f.timer);
      this.stopPlayer(f.player);
    });
    this.fading = [];
  }

  private startAmbience(track: AmbientTrack, crossfade = false): void {
    if (this.ambience) this.stopPlayer(this.ambience);
    this.ambience = null;
    const mod = this.module();
    if (!mod || !this.enabled || !this.appActive || this.ambiencePaused) return;
    try {
      const player = mod.createAudioPlayer(AMBIENCE_FILES[track]);
      player.loop = true;
      const fadeIn = crossfade && !this.reduceMotion && CROSSFADE_MS > 0;
      player.volume = fadeIn ? 0 : MUSIC_VOLUME;
      player.play();
      this.ambience = player;
      if (fadeIn) {
        const steps = Math.max(1, Math.round(CROSSFADE_MS / FADE_STEP_MS));
        let i = 0;
        const timer = setInterval(() => {
          i += 1;
          if (this.ambience !== player) {
            clearInterval(timer);
            return;
          }
          player.volume = MUSIC_VOLUME * Math.min(1, i / steps);
          if (i >= steps) clearInterval(timer);
        }, FADE_STEP_MS);
      }
    } catch {
      this.ambience = null;
    }
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Play a cue. Returns true when a sound was actually started. */
  play(cue: SoundCue): boolean {
    if (!this.enabled) return false;
    const now = Date.now();
    if (now - (this.last.get(cue) ?? -Infinity) < soundGap(cue)) return false;
    this.last.set(cue, now);
    const mod = this.module();
    if (!mod) return false;
    try {
      let p = this.players.get(cue);
      if (!p) {
        p = mod.createAudioPlayer(SOUND_FILES[cue]);
        p.volume = SOUND_GAIN[cue];
        this.players.set(cue, p);
      } else {
        void p.seekTo?.(0);
      }
      p.play();
      return true;
    } catch {
      return false;
    }
  }

  /** A section's orchestral entry cue (throttled; silent while muted). */
  playSection(id: string | null | undefined): boolean {
    const cue = sectionSoundFor(id);
    if (!cue || !this.enabled) return false;
    const now = Date.now();
    // A card tap plays the cue at once; the world screen asks again when it opens — skip that repeat.
    const gap = cue === this.lastSectionCue ? SECTION_REPEAT_GAP_MS : 600;
    if (now - this.lastSection < gap) return false;
    this.lastSection = now;
    this.lastSectionCue = cue;
    const mod = this.module();
    if (!mod) return false;
    try {
      let p = this.sectionPlayers.get(cue);
      if (!p) {
        p = mod.createAudioPlayer(SECTION_SOUND_FILES[cue]);
        p.volume = SECTION_SOUND_GAIN;
        this.sectionPlayers.set(cue, p);
      } else {
        void p.seekTo?.(0);
      }
      p.play();
      return true;
    } catch {
      return false;
    }
  }

  /** Start the entry score at `offset` seconds (only when sound is on). */
  startIntroScore(offset = 0): boolean {
    if (!this.enabled) return false;
    const mod = this.module();
    if (!mod) return false;
    try {
      if (!this.score) this.score = mod.createAudioPlayer(INTRO_SCORE_FILE);
      this.score.volume = INTRO_SCORE_VOLUME;
      if (offset > 0) void this.score.seekTo?.(offset);
      this.score.play();
      return true;
    } catch {
      this.score = null;
      return false;
    }
  }

  isIntroScorePlaying(): boolean {
    return this.score !== null;
  }

  /** Fade the entry score out and release it (instant under reduce motion). */
  stopIntroScore(fadeMs = 1400): void {
    const player = this.score;
    this.score = null;
    if (!player) return;
    if (this.reduceMotion || fadeMs <= 0) { this.stopPlayer(player); return; }
    const from = player.volume;
    const steps = Math.max(1, Math.round(fadeMs / FADE_STEP_MS));
    let i = 0;
    const entry = { player, timer: setInterval(() => {
      i += 1;
      try { player.volume = Math.max(0, from * (1 - i / steps)); } catch { /* ignore */ }
      if (i >= steps) {
        clearInterval(entry.timer);
        this.fading = this.fading.filter((f) => f !== entry);
        this.stopPlayer(player);
      }
    }, FADE_STEP_MS) };
    this.fading.push(entry);
  }

  private module() {
    if (this.audio !== undefined) return this.audio;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const m = require('expo-audio') as { createAudioPlayer?: (src: number) => Player };
      this.audio = typeof m?.createAudioPlayer === 'function' ? { createAudioPlayer: m.createAudioPlayer } : null;
    } catch {
      this.audio = null;
    }
    return this.audio;
  }

  private emit() {
    this.listeners.forEach((fn) => {
      try {
        fn(this.enabled);
      } catch {
        /* ignore */
      }
    });
  }
}

export const sound = new MobileSound();
export default sound;
