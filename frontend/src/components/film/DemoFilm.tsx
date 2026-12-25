import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { filmFor } from './film';
import './film.css';

const prefersReduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The demo film player, in a vertical phone-style glass frame. Muted, looping
 * autoplay once it is on screen (never for reduced motion — then a play
 * button), and "Tap for sound" to hear it from the start: the
 * only way the film ever makes a sound. Nothing is downloaded before it is
 * visible (preload none + IntersectionObserver).
 */
export function DemoFilm({ autoPlay = true, className = '', testId = 'demo-film' }: { autoPlay?: boolean; className?: string; testId?: string }) {
  const { t, i18n } = useTranslation();
  const film = filmFor(i18n.language);
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [sound, setSound] = useState(false);
  const [playing, setPlaying] = useState(false);
  const reduced = prefersReduced();

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Muted autoplay while visible; pause when scrolled away (unless the visitor turned the sound on).
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !autoPlay) return;
    if (visible) {
      el.muted = !sound;
      el.play?.()?.catch(() => { /* autoplay refused: the poster stays with its play button */ });
    } else if (!sound) {
      el.pause?.();
    }
  }, [visible, reduced, autoPlay, sound]);

  const withSound = () => {
    const el = ref.current;
    if (!el) return;
    el.muted = false;
    el.volume = 1;
    el.currentTime = 0;
    setSound(true);
    el.play?.()?.catch(() => undefined);
  };
  const mute = () => {
    const el = ref.current;
    if (el) el.muted = true;
    setSound(false);
  };

  return (
    <div className={`df ${film.wide ? 'is-wide' : ''} ${sound ? 'has-sound' : ''} ${playing ? 'is-playing' : ''} ${className}`} data-testid={testId}>
      {!film.wide && <span className="df-notch" aria-hidden="true" />}
      <video
        ref={ref}
        className="df-video"
        poster={film.poster}
        muted
        loop={!sound}
        playsInline
        preload="none"
        controls={sound}
        onClick={() => { if (!sound) withSound(); }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        aria-label={t('glass.film.title')}
        key={film.mp4}
      >
        <source src={film.webm} type="video/webm" />
        <source src={film.mp4} type="video/mp4" />
      </video>
      {!sound && (
        <button type="button" className="df-sound" onClick={withSound} data-testid={`${testId}-sound`}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a10 10 0 0 1 0 14" /></svg>
          <span>{playing ? t('glass.film.sound') : t('glass.film.play')}</span>
        </button>
      )}
      {sound && (
        <button type="button" className="df-mute" onClick={mute} aria-label={t('glass.film.mute')}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" /><path d="m22 9-6 6" /><path d="m16 9 6 6" /></svg>
        </button>
      )}
    </div>
  );
}

/** The film in a dialog (home "Watch the film", /launch day 1). */
export function FilmModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="df-modal" role="presentation" onClick={onClose}>
      <div className={`df-modal-box ${filmFor(i18n.language).wide ? 'is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={t('glass.film.title')} onClick={(e) => e.stopPropagation()} data-testid="film-modal">
        <div className="df-modal-bar">
          <span>{t('glass.film.title')}</span>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('glass.film.close')}>×</button>
        </div>
        <DemoFilm testId="film-modal-player" />
      </div>
    </div>
  );
}

export default DemoFilm;
