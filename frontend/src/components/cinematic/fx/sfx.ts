/**
 * Sound-ready hooks for the cinematic landing.
 *
 * The page fires named cues (`sfx.cue('warp')`, `sfx.cue('enter-forge')`…) at
 * story beats. Anything can subscribe (a future sound designer's sample
 * player, analytics, haptics). The built-in listener synthesises short, quiet
 * WebAudio tones, and it only plays while the visitor has switched sound on:
 * sound is always off by default and nothing autoplays.
 */
import type { SfxCueName } from './worldFx';

export type SfxListener = (cue: SfxCueName, detail?: Record<string, unknown>) => void;

interface Tone { f0: number; f1: number; dur: number; type: OscillatorType; gain: number; noise?: boolean }

/** Synth recipe per cue (frequencies in Hz, duration in s). */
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
};

class SfxBus {
  private listeners = new Set<SfxListener>();
  private enabled = false;
  private ctx: AudioContext | null = null;
  /** Throttle per cue so a fast scroll never machine-guns a sound. */
  private last = new Map<SfxCueName, number>();

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on && this.ctx) {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  on(fn: SfxListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  cue(name: SfxCueName, detail?: Record<string, unknown>): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.last.get(name) ?? -Infinity;
    if (now - prev < (name === 'ui-hover' ? 60 : 280)) return;
    this.last.set(name, now);
    this.listeners.forEach((fn) => {
      try {
        fn(name, detail);
      } catch {
        /* a listener must never break the page */
      }
    });
    if (this.enabled) this.play(name);
  }

  private play(name: SfxCueName): void {
    const AC = typeof window !== 'undefined' ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
    if (!AC) return;
    try {
      if (!this.ctx) this.ctx = new AC();
      const ctx = this.ctx;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const tone = TONES[name];
      const t0 = ctx.currentTime;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(tone.gain, t0 + Math.min(0.08, tone.dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.dur);
      g.connect(ctx.destination);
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
    } catch {
      /* audio is decoration only */
    }
  }
}

export const sfx = new SfxBus();
