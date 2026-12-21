import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fmt } from '../motionKit';
import { GROUND, RUN_SECONDS, jump, newRun, step, type RunState } from './runnerLogic';

const REEL = [
  { src: '/stage/game/pro-rally', poster: '/stage/game/pro-rally-thumb.webp' },
  { src: '/stage/game/pro-fight', poster: '/stage/game/pro-fight-thumb.webp' },
  { src: '/stage/game/pro-runner3d', poster: '/stage/game/pro-runner3d-thumb.webp' },
];
const BEST_KEY = 'sina.cosmos.runner.best';

/** GAME world demo: a playable ten-second neon runner, plus real gameplay the builder made. */
const MiniRunner: React.FC = () => {
  const { t, i18n } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<RunState>(newRun());
  const [hud, setHud] = useState({ score: 0, playing: false, over: false });
  const [best, setBest] = useState(() => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } });
  const raf = useRef(0);

  const draw = useCallback(() => {
    const c = canvas.current; const g = c?.getContext('2d');
    if (!c || !g) return;
    const w = c.width; const h = c.height; const s = run.current;
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1a0b02'); sky.addColorStop(1, '#3a1606');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    // Parallax skyline.
    g.fillStyle = 'rgba(255,154,46,.16)';
    for (let i = 0; i < 14; i += 1) {
      const bx = ((i * 97 - s.t * 40) % (w + 120) + w + 120) % (w + 120) - 60;
      const bh = 40 + ((i * 53) % 90);
      g.fillRect(bx, h * GROUND - bh, 46, bh);
    }
    // Neon floor.
    g.strokeStyle = '#ffd36b'; g.lineWidth = 3; g.shadowColor = '#ff9a2e'; g.shadowBlur = 14;
    g.beginPath(); g.moveTo(0, h * GROUND + 6); g.lineTo(w, h * GROUND + 6); g.stroke();
    for (let i = 0; i < 12; i += 1) {
      const x = ((i * 80 - s.t * SPEED_PX) % w + w) % w;
      g.globalAlpha = 0.35; g.beginPath(); g.moveTo(x, h * GROUND + 10); g.lineTo(x - 30, h); g.stroke(); g.globalAlpha = 1;
    }
    // Things.
    for (const th of s.things) {
      if (th.hit && th.kind === 'coin') continue;
      const x = th.x * w; const y = th.y * h;
      if (th.kind === 'coin') {
        g.fillStyle = '#ffd36b'; g.shadowColor = '#ffd36b'; g.shadowBlur = 16;
        g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = '#ff4d6d'; g.shadowColor = '#ff4d6d'; g.shadowBlur = 16;
        g.beginPath(); g.moveTo(x - 10, h * GROUND + 4); g.lineTo(x, y - 18); g.lineTo(x + 10, h * GROUND + 4); g.closePath(); g.fill();
      }
    }
    // Player.
    g.fillStyle = '#fff'; g.shadowColor = '#ffb24d'; g.shadowBlur = 24;
    g.beginPath(); g.arc(0.2 * w, s.y * h - 12, 12, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0;
    // Timer bar.
    g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(16, 16, w - 32, 4);
    g.fillStyle = '#ffd36b'; g.fillRect(16, 16, (w - 32) * Math.min(1, s.t / RUN_SECONDS), 4);
  }, []);

  useEffect(() => { draw(); return () => cancelAnimationFrame(raf.current); }, [draw]);

  const start = () => {
    cancelAnimationFrame(raf.current);
    run.current = newRun(Math.floor(Math.random() * 1e6));
    setHud({ score: 0, playing: true, over: false });
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      run.current = step(run.current, dt);
      draw();
      const s = run.current;
      setHud((h) => (h.score !== s.score ? { ...h, score: s.score } : h));
      if (s.over) {
        setHud({ score: s.score, playing: false, over: true });
        setBest((b) => { const nb = Math.max(b, s.score); try { localStorage.setItem(BEST_KEY, String(nb)); } catch { /* private mode */ } return nb; });
        return;
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    canvas.current?.focus();
  };

  const act = () => { if (hud.playing) run.current = jump(run.current); else start(); };
  const n = (x: number) => fmt(x, i18n.language);

  return (
    <div className="cd cd-game" data-testid="demo-game">
      <div className="cd-head"><h3>{t('cosmos.demo.game.title')}</h3><p>{t('cosmos.demo.game.hint')}</p></div>
      <div className="cd-game-stage">
        <canvas
          ref={canvas} width={960} height={420} className="cd-canvas cd-game-canvas" tabIndex={0}
          role="application" aria-label={t('cosmos.demo.game.label')}
          onPointerDown={act}
          onKeyDown={(e) => { if (e.code === 'Space' || e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); act(); } }}
          data-testid="demo-game-canvas"
        />
        <div className="cd-game-hud" aria-live="polite">
          <span>{t('cosmos.demo.game.score', { n: n(hud.score) })}</span>
          <span>{t('cosmos.demo.game.best', { n: n(best) })}</span>
        </div>
        {!hud.playing && (
          <div className="cd-game-overlay">
            {hud.over && <p className="cd-game-over">{t('cosmos.demo.game.over')}</p>}
            <button type="button" className="cs-btn cs-btn-gold" onClick={start} data-testid="demo-game-start">{hud.over ? t('cosmos.demo.game.again') : t('cosmos.demo.game.start')}</button>
          </div>
        )}
      </div>
      <p className="cd-label cd-reel-label">{t('cosmos.demo.game.reel')}</p>
      <div className="cd-reel">
        {REEL.map((r) => (
          <video key={r.src} muted loop playsInline autoPlay preload="none" poster={r.poster} aria-hidden="true">
            <source src={`${r.src}.webm`} type="video/webm" />
            <source src={`${r.src}.mp4`} type="video/mp4" />
          </video>
        ))}
      </div>
    </div>
  );
};

const SPEED_PX = 220;

export default MiniRunner;
