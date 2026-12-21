import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildTimeline, cameraAt, fileExtension, frameAt, moveShot, pickRecorderType, titleAlpha, type AnimaticShot, type Segment,
} from '../animatic';
import { fmt } from '../motionKit';

const W = 960;
const H = 540;
const SOURCES = ['/showcase/video-chase.webp', '/showcase/video-titan.webp', '/showcase/video-fleet.webp', '/showcase/video-dunes.webp'];
const MUSIC = '/sfx/music-video.mp3';
const LENGTHS = [8, 12, 16] as const;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

function drawShot(ctx: CanvasRenderingContext2D, img: HTMLImageElement | undefined, seg: Segment, p: number, alpha: number, offsetX = 0) {
  if (!img) return;
  const cam = cameraAt(seg.move, p);
  const cover = Math.max(W / img.width, H / img.height) * cam.scale;
  const dw = img.width * cover; const dh = img.height * cover;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, (W - dw) / 2 + cam.x * W + offsetX, (H - dh) / 2 + cam.y * H, dw, dh);
  ctx.globalAlpha = 1;
}

/** Draws the cut at time `t` (s). Exported for tests via the timeline maths. */
function drawFrame(ctx: CanvasRenderingContext2D, t: number, tl: Segment[], imgs: HTMLImageElement[], titles: string[], font: string) {
  const f = frameAt(t, tl);
  ctx.fillStyle = '#05060c';
  ctx.fillRect(0, 0, W, H);
  const a = tl[f.a];
  drawShot(ctx, imgs[f.a], a, f.pa, 1);
  if (f.b !== null) {
    const b = tl[f.b];
    if (b.cut === 'dissolve') drawShot(ctx, imgs[f.b], b, f.pb, f.mix);
    else if (b.cut === 'whip') {
      const off = (1 - f.mix) * W;
      for (let k = 0; k < 3; k += 1) drawShot(ctx, imgs[f.b], b, f.pb, 0.34, off + k * 18 * (1 - f.mix));
    } else {
      if (f.mix > 0.5) drawShot(ctx, imgs[f.b], b, f.pb, 1);
      ctx.fillStyle = `rgba(255, 244, 220, ${Math.max(0, 1 - Math.abs(f.mix - 0.5) * 2.4)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  // Grade, vignette and letterbox.
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, 44); ctx.fillRect(0, H - 44, W, 44);
  // Title of the dominant shot.
  const shown = f.b !== null && f.mix > 0.5 ? f.b : f.a;
  const p = shown === f.a ? f.pa : f.pb;
  const alpha = titleAlpha(p);
  const title = titles[shown];
  if (alpha > 0 && title) {
    ctx.globalAlpha = alpha;
    ctx.font = `700 34px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fillText(title, W / 2 + 2, H - 78);
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText(title, W / 2, H - 80);
    ctx.globalAlpha = 1;
  }
  // Fade in / out.
  const end = tl[tl.length - 1]?.end ?? 1;
  const fade = Math.max(0, 1 - t / 0.5, 1 - (end - t) / 0.6);
  if (fade > 0) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, fade)})`; ctx.fillRect(0, 0, W, H); }
}

/**
 * VIDEO world demo: arrange a storyboard, then render an animatic (camera
 * moves, transitions, titles, the world's score) into a real video file with
 * canvas + MediaRecorder. Nothing is uploaded.
 */
const VideoAnimatic: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const defaults = t('cosmos.demo.video.titles', { returnObjects: true }) as string[];
  const [shots, setShots] = useState<AnimaticShot[]>(() => SOURCES.map((src, i) => ({ src, title: defaults[i] ?? '' })));
  const [edited, setEdited] = useState(false);
  const [length, setLength] = useState<typeof LENGTHS[number]>(12);
  const [music, setMusic] = useState(true);
  const [state, setState] = useState<{ mode: 'idle' | 'preview' | 'render'; progress: number }>({ mode: 'idle', progress: 0 });
  const [out, setOut] = useState<{ url: string; ext: string } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const imgs = useRef<Record<string, HTMLImageElement>>({});
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioGraph = useRef<{ ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null>(null);
  const stopRef = useRef<() => void>(() => undefined);
  const recorderType = useMemo(() => (typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
    ? pickRecorderType((m) => MediaRecorder.isTypeSupported(m)) : null), []);
  const timeline = useMemo(() => buildTimeline(shots.length, length), [shots.length, length]);
  const font = lang.startsWith('fa') ? 'Vazirmatn, sans-serif' : '"Space Grotesk", sans-serif';

  // Follow the language until the visitor edits a title.
  useEffect(() => {
    if (edited) return;
    setShots((s) => s.map((shot) => ({ ...shot, title: defaults[SOURCES.indexOf(shot.src)] ?? shot.title })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const ready = async (): Promise<HTMLImageElement[]> => Promise.all(shots.map(async (s) => {
    if (!imgs.current[s.src]) imgs.current[s.src] = await loadImage(s.src);
    return imgs.current[s.src];
  }));

  // Poster frame.
  useEffect(() => {
    let live = true;
    void ready().then((list) => {
      const ctx = canvas.current?.getContext('2d');
      if (live && ctx && state.mode === 'idle') drawFrame(ctx, length * 0.18, timeline, list, shots.map((s) => s.title), font);
    }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots, length, font]);

  useEffect(() => () => { stopRef.current(); if (out) URL.revokeObjectURL(out.url); }, [out]);

  const play = async (record: boolean) => {
    stopRef.current();
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !canvas.current) return;
    const list = await ready();
    const titles = shots.map((s) => s.title);
    let el: HTMLAudioElement | null = null;
    if (music) {
      el = audio.current ?? new Audio(MUSIC);
      el.crossOrigin = 'anonymous';
      audio.current = el;
      el.currentTime = 0;
    }
    let recorder: MediaRecorder | null = null;
    const chunks: BlobPart[] = [];
    if (record && recorderType) {
      const stream = canvas.current.captureStream(30);
      if (el) {
        try {
          if (!audioGraph.current) {
            const ac = new AudioContext();
            const src = ac.createMediaElementSource(el);
            const dest = ac.createMediaStreamDestination();
            src.connect(dest); src.connect(ac.destination);
            audioGraph.current = { ctx: ac, dest };
          }
          void audioGraph.current.ctx.resume();
          audioGraph.current.dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
        } catch { /* video without sound is still a valid animatic */ }
      }
      recorder = new MediaRecorder(stream, { mimeType: recorderType, videoBitsPerSecond: 4_000_000 });
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorderType });
        setOut((prev) => { if (prev) URL.revokeObjectURL(prev.url); return { url: URL.createObjectURL(blob), ext: fileExtension(recorderType) }; });
      };
      recorder.start(250);
    }
    if (el) void el.play().catch(() => undefined);
    const t0 = performance.now();
    let raf = 0;
    const mode = record ? 'render' : 'preview';
    setState({ mode, progress: 0 });
    const tick = (now: number) => {
      const tt = (now - t0) / 1000;
      drawFrame(ctx, tt, timeline, list, titles, font);
      if (el && tt > length - 1) el.volume = Math.max(0, length - tt);
      if (tt >= length) { stop(); return; }
      setState({ mode, progress: Math.round((tt / length) * 100) });
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      if (el) { el.pause(); el.volume = 1; }
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      recorder = null;
      setState({ mode: 'idle', progress: 0 });
      stopRef.current = () => undefined;
    };
    stopRef.current = stop;
    raf = requestAnimationFrame(tick);
  };

  const busy = state.mode !== 'idle';
  const n = (x: number) => fmt(x, lang);

  return (
    <div className="cd cd-video" data-testid="demo-video">
      <div className="cd-head"><h3>{t('cosmos.demo.video.title')}</h3><p>{t('cosmos.demo.video.hint')}</p></div>
      <div className="cd-video-grid">
        <div className="cd-video-screen">
          <canvas ref={canvas} width={W} height={H} className="cd-canvas" aria-label={t('cosmos.demo.video.title')} role="img" />
          {state.mode === 'render' && <div className="cd-progress" role="progressbar" aria-valuenow={state.progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${state.progress}%` }} /></div>}
        </div>
        <ol className="cd-board" aria-label={t('cosmos.demo.video.title')}>
          {shots.map((s, i) => (
            <li key={s.src} className="cd-shot">
              <img src={s.src} alt="" loading="lazy" />
              <div className="cd-shot-body">
                <span className="cd-shot-n">{t('cosmos.demo.video.shot', { n: n(i + 1) })}</span>
                <input
                  type="text" dir="auto" value={s.title} maxLength={40} disabled={busy}
                  aria-label={t('cosmos.demo.video.titleLabel', { n: n(i + 1) })}
                  onChange={(e) => { setEdited(true); const v = e.target.value; setShots((all) => all.map((x, j) => (j === i ? { ...x, title: v } : x))); }}
                />
              </div>
              <div className="cd-shot-move">
                <button type="button" disabled={busy || i === 0} onClick={() => setShots((all) => moveShot(all, i, -1))} aria-label={t('cosmos.demo.video.up')}>↑</button>
                <button type="button" disabled={busy || i === shots.length - 1} onClick={() => setShots((all) => moveShot(all, i, 1))} aria-label={t('cosmos.demo.video.down')}>↓</button>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="cd-row">
        <div className="cd-chips" role="radiogroup" aria-label={t('cosmos.demo.video.length')}>
          <span className="cd-label">{t('cosmos.demo.video.length')}</span>
          {LENGTHS.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={length === l} disabled={busy} className={`cd-chip ${length === l ? 'is-on' : ''}`} onClick={() => setLength(l)}>{t('cosmos.demo.video.seconds', { n: n(l) })}</button>
          ))}
          <span className="cd-label">{t('cosmos.demo.video.music')}</span>
          <button type="button" className={`cd-chip ${music ? 'is-on' : ''}`} aria-pressed={music} disabled={busy} onClick={() => setMusic((m) => !m)}>{music ? t('cosmos.demo.video.musicOn') : t('cosmos.demo.video.musicOff')}</button>
        </div>
        <div className="cd-actions">
          {busy ? (
            <button type="button" className="cs-btn cs-btn-ghost" onClick={() => stopRef.current()}>{t('cosmos.demo.video.stop')}</button>
          ) : (
            <>
              <button type="button" className="cs-btn cs-btn-ghost" onClick={() => void play(false)} data-testid="demo-video-preview">{t('cosmos.demo.video.preview')}</button>
              <button type="button" className="cs-btn cs-btn-gold" disabled={!recorderType} onClick={() => void play(true)} data-testid="demo-video-render">{t('cosmos.demo.video.render')}</button>
            </>
          )}
        </div>
      </div>
      {state.mode === 'render' && <p className="cd-status" role="status">{t('cosmos.demo.video.rendering', { p: n(state.progress) })}</p>}
      {!recorderType && <p className="cd-status">{t('cosmos.demo.video.unsupported')}</p>}
      {out && !busy && (
        <div className="cd-result" data-testid="demo-video-result">
          <p role="status">{t('cosmos.demo.video.done')}</p>
          <video src={out.url} controls playsInline className="cd-result-video" />
          <a className="cs-btn cs-btn-gold" href={out.url} download={`sina-animatic.${out.ext}`} data-testid="demo-video-download">{t('cosmos.demo.video.download')}</a>
        </div>
      )}
    </div>
  );
};

export default VideoAnimatic;
