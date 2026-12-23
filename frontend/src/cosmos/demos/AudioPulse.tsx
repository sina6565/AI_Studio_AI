import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const TRACKS = {
  voice: '/showcase/voice-fa-piper.mp3',
  score: '/sfx/music-audio.mp3',
  game: '/sfx/music-game.mp3',
} as const;
type Track = keyof typeof TRACKS;

/**
 * AUDIO world demo: SINA's own voice and music through a Web Audio analyser.
 * A ring of bars and a waveform react to the real signal; at rest the ring
 * breathes slowly so the stage never looks dead.
 */
const AudioPulse: React.FC = () => {
  const { t } = useTranslation();
  const [track, setTrack] = useState<Track>('voice');
  const [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const el = useRef<HTMLAudioElement | null>(null);
  const graph = useRef<{ ctx: AudioContext; an: AnalyserNode } | null>(null);
  const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return undefined;
    let raf = 0;
    const freq = new Uint8Array(128);
    const wave = new Uint8Array(512);
    const css = getComputedStyle(c);
    const wc = css.getPropertyValue('--wc').trim() || '#b45cff';
    const wa = css.getPropertyValue('--wa').trim() || '#f0a8ff';
    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = c.clientWidth; const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const an = graph.current?.an;
      if (an && playing) { an.getByteFrequencyData(freq); an.getByteTimeDomainData(wave); } else {
        for (let i = 0; i < freq.length; i += 1) freq[i] = 40 + 30 * Math.sin(now / 700 + i / 6);
        for (let i = 0; i < wave.length; i += 1) wave[i] = 128 + 10 * Math.sin(now / 500 + i / 18);
      }
      const cx = w / 2; const cy = h / 2; const r = Math.min(w, h) * 0.24;
      const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.9);
      const level = freq.slice(0, 24).reduce((a, b) => a + b, 0) / (24 * 255);
      grad.addColorStop(0, `${wa}55`); grad.addColorStop(0.5, `${wc}${Math.round(20 + level * 60).toString(16).padStart(2, '0')}`); grad.addColorStop(1, 'transparent');
      g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, r * 1.9, 0, Math.PI * 2); g.fill();
      const n = 96;
      g.lineCap = 'round';
      for (let i = 0; i < n; i += 1) {
        const v = freq[Math.floor((i / n) * 100)] / 255;
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        const len = 6 + v * r * 0.85;
        g.strokeStyle = i % 2 ? wc : wa;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        g.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
        g.stroke();
      }
      g.strokeStyle = '#fff'; g.globalAlpha = 0.85; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i < wave.length; i += 1) {
        const x = cx - r * 0.8 + (i / wave.length) * r * 1.6;
        const y = cy + ((wave[i] - 128) / 128) * r * 0.55;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke(); g.globalAlpha = 1;
      if (!reduced || playing) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing, reduced]);

  useEffect(() => () => { el.current?.pause(); void graph.current?.ctx.close(); }, []);

  const toggle = async (next: Track = track) => {
    if (!el.current) {
      el.current = new Audio();
      el.current.crossOrigin = 'anonymous';
      el.current.onended = () => setPlaying(false);
    }
    const a = el.current;
    if (!graph.current) {
      try {
        const ctx = new AudioContext();
        const an = ctx.createAnalyser();
        an.fftSize = 1024; an.smoothingTimeConstant = 0.78;
        ctx.createMediaElementSource(a).connect(an);
        an.connect(ctx.destination);
        graph.current = { ctx, an };
      } catch { /* plays without the analyser */ }
    }
    void graph.current?.ctx.resume();
    if (playing && next === track) { a.pause(); setPlaying(false); return; }
    if (!a.src.endsWith(TRACKS[next])) { a.src = TRACKS[next]; }
    setTrack(next);
    try { await a.play(); setPlaying(true); } catch { setPlaying(false); }
  };

  return (
    <div className="cd cd-audio" data-testid="demo-audio">
      <div className="cd-head"><h3>{t('cosmos.demo.audio.title')}</h3><p>{t('cosmos.demo.audio.hint')}</p></div>
      <div className="cd-audio-stage">
        <canvas ref={canvas} className="cd-audio-canvas" aria-hidden="true" />
        <button type="button" className={`cd-audio-play ${playing ? 'is-on' : ''}`} onClick={() => void toggle()} aria-pressed={playing} data-testid="demo-audio-play">
          <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
          <span className="cs-sr">{playing ? t('cosmos.demo.audio.pause') : t('cosmos.demo.audio.play')}</span>
        </button>
      </div>
      <div className="cd-chips cd-center" role="radiogroup" aria-label={t('cosmos.demo.audio.title')}>
        {(Object.keys(TRACKS) as Track[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={track === k} className={`cd-chip ${track === k ? 'is-on' : ''}`} onClick={() => void toggle(k)}>
            {t(`cosmos.demo.audio.tracks.${k}`)}
          </button>
        ))}
      </div>
    </div>
  );
};

export default AudioPulse;
