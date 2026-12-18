import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * SINA mobile sound engine (v3) — the same original UI sound kit as the web
 * (rendered from code by tools/audio/render-ui-sounds.ts, CC0 / self-made).
 *
 * - On by default, OFF by default when the system asks to reduce motion; the
 *   Home mute toggle stores the choice under SOUND_PREF_KEY.
 * - expo-audio is loaded lazily the first time a sound plays, so tests and
 *   devices without the native module simply stay silent.
 * - Fire-and-forget: a failing player never throws into the UI.
 */
export type SoundCue = 'click' | 'transition' | 'whoosh' | 'zoom' | 'chart' | 'servo' | 'success';
export type AmbientTrack = 'home' | 'studio' | 'workspace';

export const SOUND_FILES: Record<SoundCue, number> = {
  click: require('../../assets/sfx/click.mp3'),
  transition: require('../../assets/sfx/transition.mp3'),
  whoosh: require('../../assets/sfx/whoosh.mp3'),
  zoom: require('../../assets/sfx/zoom.mp3'),
  chart: require('../../assets/sfx/chart.mp3'),
  servo: require('../../assets/sfx/servo.mp3'),
  success: require('../../assets/sfx/success.mp3'),
};

export const AMBIENCE_FILES: Record<AmbientTrack, number> = {
  home: require('../../assets/sfx/music-home.mp3'),
  studio: require('../../assets/sfx/music-studio.mp3'),
  workspace: require('../../assets/sfx/music-workspace.mp3'),
};

export const SOUND_GAIN: Record<SoundCue, number> = {
  click: 0.5,
  transition: 0.45,
  whoosh: 0.6,
  zoom: 0.55,
  chart: 0.35,
  servo: 0.4,
  success: 0.5,
};

export const SOUND_PREF_KEY = '@sina-ai-studio/sound';

/** Stored choice wins; otherwise on unless the user reduces motion. */
export function resolveSoundPref(stored: string | null, reduceMotion: boolean): boolean {
  if (stored === 'on') return true;
  if (stored === 'off') return false;
  return !reduceMotion;
}

/** Minimum gap between two plays of the same cue (ms). */
export function soundGap(cue: SoundCue): number {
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

  /** Read the saved choice (call once at start-up). */
  async load(reduceMotion = false): Promise<boolean> {
    let stored: string | null = null;
    try {
      stored = await AsyncStorage.getItem(SOUND_PREF_KEY);
    } catch {
      stored = null;
    }
    this.enabled = resolveSoundPref(stored, reduceMotion);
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
    if (!on) this.ambience?.pause?.();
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
    if (!active) this.ambience?.pause?.();
    else if (this.enabled && this.currentAmbience) this.startAmbience(this.currentAmbience);
  }

  /** Switch the low-volume, seamless section score. A null track stops it. */
  setAmbience(track: AmbientTrack | null): void {
    if (track === this.currentAmbience && (this.ambience || !this.enabled)) return;
    this.currentAmbience = track;
    this.ambience?.pause?.();
    this.ambience?.remove?.();
    this.ambience = null;
    if (track && this.enabled) this.startAmbience(track);
  }

  private startAmbience(track: AmbientTrack): void {
    this.ambience?.pause?.();
    this.ambience?.remove?.();
    this.ambience = null;
    const mod = this.module();
    if (!mod || !this.enabled || !this.appActive || this.ambiencePaused) return;
    try {
      const player = mod.createAudioPlayer(AMBIENCE_FILES[track]);
      player.loop = true;
      player.volume = 0.12;
      player.play();
      this.ambience = player;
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
