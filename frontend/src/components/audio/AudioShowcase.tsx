import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MOOD_PALETTE, SHOWCASE_SFX, SHOWCASE_TRACKS, formatTime, sfxSrc, type ShowcaseTrack } from './showcaseTracks';
import './audioShowcase.css';

/** Generated cover: the track's own waveform drawn as a ring, in its mood colours. */
export function CoverArt({ track, size = 220, spinning = false }: { track: ShowcaseTrack; size?: number; spinning?: boolean }) {
  const [glow, accent, deep] = MOOD_PALETTE[track.mood];
  const id = `cv-${track.id}`;
  const bars = useMemo(() => track.peaks.map((p, i) => {
    const a = (i / track.peaks.length) * Math.PI * 2 - Math.PI / 2;
    const r0 = 52;
    const r1 = r0 + 6 + p * 34;
    return { x1: 100 + Math.cos(a) * r0, y1: 100 + Math.sin(a) * r0, x2: 100 + Math.cos(a) * r1, y2: 100 + Math.sin(a) * r1, o: 0.45 + p * 0.55 };
  }), [track]);
  return (
    <svg className={`as-cover ${spinning ? 'is-spinning' : ''}`} viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-bg`} cx="50%" cy="42%" r="75%">
          <stop offset="0" stopColor={glow} stopOpacity=".55" />
          <stop offset=".55" stopColor={deep} />
          <stop offset="1" stopColor="#03040b" />
        </radialGradient>
        <linearGradient id={`${id}-bar`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={accent} />
          <stop offset="1" stopColor={glow} />
        </linearGradient>
      </defs>
      <rect width="200" height="200" rx="22" fill={`url(#${id}-bg)`} />
      <g className="as-cover-ring">
        {bars.map((b, i) => (
          <line key={i} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke={`url(#${id}-bar)`} strokeWidth="2.6" strokeLinecap="round" opacity={b.o} />
        ))}
        <circle cx="100" cy="100" r="44" fill="#05060f" stroke={accent} strokeOpacity=".5" strokeWidth="1.2" />
        <circle cx="100" cy="100" r="30" fill="none" stroke={glow} strokeOpacity=".35" strokeWidth="1" strokeDasharray="2 5" />
        <circle cx="100" cy="100" r="7" fill={accent} />
      </g>
    </svg>
  );
}

/** Waveform scrubber: bars from the track's peaks, filled up to the play head. Arrow keys seek. */
function Waveform({ track, progress, onSeek, label }: { track: ShowcaseTrack; progress: number; onSeek: (f: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seekAt = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const rtl = getComputedStyle(ref.current as HTMLElement).direction === 'rtl';
    const f = (clientX - r.left) / r.width;
    onSeek(Math.max(0, Math.min(1, rtl ? 1 - f : f)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 5 / track.seconds;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onSeek(Math.min(1, progress + step)); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onSeek(Math.max(0, progress - step)); }
    if (e.key === 'Home') onSeek(0);
  };
  return (
    <div
      ref={ref}
      className="as-wave"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(track.seconds)}
      aria-valuenow={Math.round(progress * track.seconds)}
      onClick={(e) => seekAt(e.clientX)}
      onKeyDown={onKey}
    >
      {track.peaks.map((p, i) => (
        <span key={i} className={i / track.peaks.length < progress ? 'is-played' : ''} style={{ height: `${14 + p * 86}%` }} />
      ))}
    </div>
  );
}

/**
 * AUDIO world showcase (benchmark pattern 7): playable tracks and sound
 * effects made by SINA's own audio engine, each with a generated cover and its
 * waveform — instead of a decorative equaliser. Browsing media is allowed in
 * the launch campaign; making a new track goes through `onCreate`.
 */
export default function AudioShowcase({ onCreate }: { onCreate: () => void }) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const audio = useRef<HTMLAudioElement | null>(null);
  const sfx = useRef<HTMLAudioElement | null>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const track = SHOWCASE_TRACKS[current];

  useEffect(() => {
    const a = new Audio();
    a.preload = 'none';
    audio.current = a;
    const onTime = () => setTime(a.currentTime);
    const onEnd = () => { setPlaying(false); setTime(0); };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('ended', onEnd);
    a.addEventListener('pause', onPause);
    a.addEventListener('play', onPlay);
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('play', onPlay);
      sfx.current?.pause();
    };
  }, []);

  const play = useCallback((index: number) => {
    const a = audio.current;
    if (!a) return;
    const next = SHOWCASE_TRACKS[index];
    if (index !== current || !a.src.endsWith(next.src)) {
      a.src = next.src;
      setCurrent(index);
      setTime(0);
    }
    if (index === current && playing) {
      a.pause();
      return;
    }
    sfx.current?.pause();
    a.play().catch(() => setPlaying(false));
  }, [current, playing]);

  const seek = (f: number) => {
    const a = audio.current;
    if (!a) return;
    if (!a.src.endsWith(track.src)) a.src = track.src;
    a.currentTime = f * track.seconds;
    setTime(f * track.seconds);
  };

  const fire = (k: (typeof SHOWCASE_SFX)[number]) => {
    audio.current?.pause();
    sfx.current?.pause();
    const s = new Audio(sfxSrc(k));
    sfx.current = s;
    s.play().catch(() => undefined);
  };

  const name = (id: string) => t(`audioShowcase.tracks.${id}`);
  const mood = (m: string) => t(`audioShowcase.moods.${m}`);
  const num = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US');
  const progress = Math.min(1, time / track.seconds);

  return (
    <section className="as" aria-labelledby="as-title" data-testid="audio-showcase" style={{ ['--as-glow' as string]: MOOD_PALETTE[track.mood][0] }}>
      <header className="as-head">
        <span className="as-kicker">{t('audioShowcase.kicker')}</span>
        <h2 id="as-title">{t('audioShowcase.title')}</h2>
        <p>{t('audioShowcase.sub')}</p>
      </header>

      <div className="as-grid">
        <div className={`as-deck ${playing ? 'is-playing' : ''}`}>
          <div className="as-deck-art">
            <CoverArt track={track} size={260} spinning={playing} />
            <span className="as-deck-halo" aria-hidden="true" />
          </div>
          <div className="as-deck-body">
            <span className="as-now">{playing ? t('audioShowcase.nowPlaying') : t('audioShowcase.ready')}</span>
            <h3>{name(track.id)}</h3>
            <p className="as-meta">
              <span className="as-chip">{mood(track.mood)}</span>
              <span>{t('audioShowcase.bpm', { n: num(track.bpm) })}</span>
              <span>{formatTime(track.seconds, fa)}</span>
            </p>
            <Waveform track={track} progress={progress} onSeek={seek} label={t('audioShowcase.seek', { track: name(track.id) })} />
            <div className="as-controls">
              <button type="button" className="as-play" onClick={() => play(current)} aria-pressed={playing} aria-label={playing ? t('audioShowcase.pause', { track: name(track.id) }) : t('audioShowcase.play', { track: name(track.id) })} data-testid="audio-showcase-play">
                {playing ? (
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
                )}
              </button>
              <span className="as-time" aria-live="off">{formatTime(time, fa)} / {formatTime(track.seconds, fa)}</span>
              <span className="as-eq" aria-hidden="true"><i /><i /><i /><i /></span>
            </div>
          </div>
        </div>

        <ol className="as-list" aria-label={t('audioShowcase.listLabel')}>
          {SHOWCASE_TRACKS.map((tr, i) => {
            const on = i === current;
            return (
              <li key={tr.id} className={on ? 'is-on' : ''}>
                <button
                  type="button"
                  onClick={() => play(i)}
                  aria-label={on && playing ? t('audioShowcase.pause', { track: name(tr.id) }) : t('audioShowcase.play', { track: name(tr.id) })}
                  aria-current={on ? 'true' : undefined}
                  data-testid={`audio-track-${tr.id}`}
                >
                  <CoverArt track={tr} size={52} />
                  <span className="as-row-text">
                    <strong>{name(tr.id)}</strong>
                    <small>{mood(tr.mood)} · {t('audioShowcase.bpm', { n: num(tr.bpm) })}</small>
                  </span>
                  <span className="as-row-time">{on && playing ? <span className="as-eq is-mini" aria-hidden="true"><i /><i /><i /></span> : formatTime(tr.seconds, fa)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="as-sfx">
        <span className="as-sfx-label">{t('audioShowcase.sfxLabel')}</span>
        <div className="as-sfx-pads">
          {SHOWCASE_SFX.map((k) => (
            <button key={k} type="button" className="as-pad" onClick={() => fire(k)} data-testid={`audio-sfx-${k}`}>
              <span aria-hidden="true" className={`as-pad-icon as-pad-${k}`} />
              {t(`audioShowcase.sfx.${k}`)}
            </button>
          ))}
        </div>
        <button type="button" className="as-create" onClick={onCreate} data-testid="audio-showcase-create">
          {t('audioShowcase.create')}
        </button>
      </div>
      <p className="as-note">{t('audioShowcase.note')}</p>
    </section>
  );
}
