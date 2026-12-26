import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BRAND } from '../../../brand/logo';
import { sfx } from './sfx';
import { createIntroScore } from './introScore';
import './intro.css';

/**
 * Opening title film (v3): the owner's official 12 s SINA logo intro, played
 * once per session before the landing, with the founder credit overlaid.
 *
 * - Autoplay rules: the film always starts muted (browsers only allow muted
 *   autoplay). "Sound on" — or any tap when the visitor's sound preference is
 *   on — unmutes it inside that gesture.
 * - Phones (portrait) get the vertical 720×1280 cut; desktops the 16:9 720p.
 * - Skippable (button, Esc / Enter / Space, or a click on the film); it also
 *   leaves on its own when the film ends or fails, so it never holds the page.
 * - Never shown with reduced motion (the page decides).
 * - Music (owner, 2026-12-24): "Sound on" plays SINA's orchestral intro score in sync with the
 *   film (the film stays muted). If the score file is missing, the film's own soundtrack is used.
 */
export const INTRO_FILM_SECONDS = 12;
export const CREDIT_AT = 7.6;

export function IntroFilm({ onDone, portrait = false }: { onDone: () => void; portrait?: boolean }) {
  const { t, i18n } = useTranslation();
  // The title card is bilingual whatever the page language (owner, 2026-12-19).
  const en = i18n.getFixedT('en');
  const fa = i18n.getFixedT('fa');
  const videoRef = useRef<HTMLVideoElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [muted, setMuted] = useState(true);
  const [credit, setCredit] = useState(false);
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);
  const scoreRef = useRef<ReturnType<typeof createIntroScore> | null>(null);
  useEffect(() => () => scoreRef.current?.stop(), []);
  // The film (up to 3 MB) starts fetching only once the page itself has loaded, so it never
  // competes with the landing's first paint; the poster frame shows meanwhile (2026-12-21).
  const [armed, setArmed] = useState(() => typeof document === 'undefined' || document.readyState === 'complete');
  useEffect(() => {
    if (armed) return undefined;
    const arm = () => setArmed(true);
    window.addEventListener('load', arm, { once: true });
    const fallback = window.setTimeout(arm, 2500);
    return () => {
      window.removeEventListener('load', arm);
      window.clearTimeout(fallback);
    };
  }, [armed]);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    sfx.cue('whoosh');
    // The score keeps its own tail for a beat into the page, then fades.
    scoreRef.current?.fadeOut(1400);
    setLeaving(true);
    window.setTimeout(onDone, 850);
  }, [onDone]);

  useEffect(() => {
    document.body.classList.add('is-title-seq');
    return () => document.body.classList.remove('is-title-seq');
  }, []);

  useEffect(() => {
    if (!armed) return undefined;
    // Safety net: never hold the page longer than the film plus a beat.
    const safety = window.setTimeout(finish, (INTRO_FILM_SECONDS + 2.5) * 1000);
    // The credit appears even if the video cannot report time (jsdom, decode errors).
    const creditId = window.setTimeout(() => setCredit(true), CREDIT_AT * 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(safety);
      window.clearTimeout(creditId);
      window.removeEventListener('keydown', onKey);
    };
  }, [finish, armed]);

  const unmute = () => {
    const v = videoRef.current;
    setMuted(false);
    sfx.setEnabled(true);
    const filmSound = () => {
      if (!v) return;
      v.muted = false;
      v.volume = 0.85;
      void v.play?.()?.catch?.(() => undefined);
    };
    if (!scoreRef.current) scoreRef.current = createIntroScore({ onMissing: filmSound });
    void scoreRef.current.start(v?.currentTime ?? 0).then((ok) => { if (!ok) filmSound(); });
  };

  const src = portrait ? BRAND.introVertical : BRAND.intro;
  return (
    <div
      className={`if ${leaving ? 'is-leaving' : ''} ${portrait ? 'is-portrait' : ''} ${credit ? 'is-push' : 'is-pull'}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('cine.introFilm.label')}
      onClick={() => {
        // First tap with sound preferred = turn the film's own soundtrack on; next tap skips.
        if (muted && sfx.isPreferred()) unmute();
        else finish();
      }}
    >
      {armed ? (
      <video
        ref={videoRef}
        className="if-video"
        poster={portrait ? BRAND.introPosterVertical : BRAND.introPoster}
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={finish}
        onError={finish}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.duration > 0) setProgress(v.currentTime / v.duration);
          if (v.currentTime >= CREDIT_AT) setCredit(true);
        }}
        aria-hidden="true"
      >
        {!portrait && <source src={src.webm} type="video/webm" />}
        <source src={src.mp4} type="video/mp4" />
      </video>
      ) : (
        <img className="if-video" src={portrait ? BRAND.introPosterVertical : BRAND.introPoster} alt="" aria-hidden="true" decoding="async" />
      )}
      <span className="if-bar if-bar-top" aria-hidden="true" />
      <span className="if-bar if-bar-bottom" aria-hidden="true" />
      <span className="if-vignette" aria-hidden="true" />
      <p className={`if-credit ${credit ? 'is-on' : ''}`} data-testid="intro-credit">
        <span className="if-credit-role" lang="en" dir="ltr">{en('cine.introFilm.role')}</span>
        <span className="if-credit-name" lang="en" dir="ltr">{en('cine.introFilm.name')}</span>
        <span className="if-credit-fa" lang="fa" dir="rtl">{fa('cine.introFilm.creditLine')}</span>
      </p>
      <div className="if-controls">
        {muted && (
          <button type="button" className="if-btn if-sound" onClick={(e) => { e.stopPropagation(); unmute(); }} data-sfx="off">
            <span className="if-sound-ic" aria-hidden="true"><i /><i /><i /></span>
            {t('cine.introFilm.soundOn')}
          </button>
        )}
        <button type="button" className="if-btn if-skip" onClick={(e) => { e.stopPropagation(); finish(); }}>
          {t('cine.intro.skip')}
        </button>
      </div>
      <span className="if-progress" aria-hidden="true"><i style={{ transform: `scaleX(${progress.toFixed(3)})` }} /></span>
    </div>
  );
}

export default IntroFilm;
