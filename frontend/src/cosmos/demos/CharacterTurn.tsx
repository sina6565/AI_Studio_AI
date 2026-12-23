import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fmt } from '../motionKit';

const SHEET = '/brand/universe/character-turntable.webp';
const VIEWS = 8;
const VOICE = '/showcase/voice-fa-piper.mp3';

/** Frame shown for a drag of `dx` px from `start` (one view every `step` px, wrapping). */
export function viewForDrag(start: number, dx: number, step = 40, n = VIEWS): number {
  return (((start - Math.round(dx / step)) % n) + n) % n;
}

/**
 * CHARACTER world demo: SINA's turnaround sheet as a holo turntable. Drag,
 * swipe or use the arrow keys; it turns on its own while left alone.
 */
const CharacterTurn: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [view, setView] = useState(0);
  const [talking, setTalking] = useState(false);
  const drag = useRef<{ x: number; start: number } | null>(null);
  const idle = useRef(true);
  const voice = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;
    const id = window.setInterval(() => { if (idle.current) setView((v) => (v + 1) % VIEWS); }, 900);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => () => voice.current?.pause(), []);

  const speak = () => {
    if (!voice.current) { voice.current = new Audio(VOICE); voice.current.onended = () => setTalking(false); }
    const a = voice.current;
    if (talking) { a.pause(); setTalking(false); return; }
    a.currentTime = 0; void a.play().then(() => setTalking(true)).catch(() => setTalking(false));
  };

  return (
    <div className="cd cd-character" data-testid="demo-character">
      <div className="cd-head"><h3>{t('cosmos.demo.character.title')}</h3><p>{t('cosmos.demo.character.hint')}</p></div>
      <div
        className={`cd-turn ${talking ? 'is-talking' : ''}`}
        role="slider"
        tabIndex={0}
        aria-valuemin={1}
        aria-valuemax={VIEWS}
        aria-valuenow={view + 1}
        aria-valuetext={t('cosmos.demo.character.label', { n: fmt(view + 1, i18n.language), total: fmt(VIEWS, i18n.language) })}
        aria-label={t('cosmos.demo.character.title')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { idle.current = false; setView((v) => (v + 1) % VIEWS); e.preventDefault(); }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { idle.current = false; setView((v) => (v + VIEWS - 1) % VIEWS); e.preventDefault(); }
        }}
        onPointerDown={(e) => { idle.current = false; drag.current = { x: e.clientX, start: view }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current) setView(viewForDrag(drag.current.start, e.clientX - drag.current.x)); }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        data-testid="demo-character-turn"
      >
        <span className="cd-turn-beam" aria-hidden="true" />
        <span className="cd-turn-figure" aria-hidden="true" style={{ backgroundImage: `url(${SHEET})`, backgroundPosition: `${(view / (VIEWS - 1)) * 100}% 0` }} />
        <span className="cd-turn-pad" aria-hidden="true"><i /><i /></span>
        <span className="cd-turn-dots" aria-hidden="true">{Array.from({ length: VIEWS }, (_, i) => <i key={i} className={i === view ? 'is-on' : ''} />)}</span>
      </div>
      <div className="cd-chips cd-center">
        <button type="button" className={`cd-chip ${talking ? 'is-on' : ''}`} aria-pressed={talking} onClick={speak} data-testid="demo-character-voice">
          <span aria-hidden="true">{talking ? '❚❚' : '♪'}</span> {t('cosmos.demo.character.voice')}
        </button>
      </div>
    </div>
  );
};

export default CharacterTurn;
