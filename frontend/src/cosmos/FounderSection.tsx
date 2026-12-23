import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { founderMedia } from './founder';
import { KineticText, useInView, useMagnetic } from './motionKit';

/**
 * "Meet the founder": a cinematic portrait frame (arched mask, gold light
 * sweep, slow push-in) beside a kinetic headline and quote. The portrait and
 * the talking-portrait film are drop-in files (see ./founder.ts); without them
 * the frame shows an abstract gold silhouette, never a placeholder label.
 */
const FounderSection: React.FC<{ id?: string }> = ({ id = 'founder' }) => {
  const { t } = useTranslation();
  const media = founderMedia();
  const [ref, seen] = useInView<HTMLElement>();
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const btn = useMagnetic<HTMLButtonElement>();

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { v.muted = false; void v.play(); setPlaying(true); } else { v.pause(); setPlaying(false); }
  };

  return (
    <section id={id} ref={ref} className={`cf ${seen ? 'is-in' : ''}`} aria-label={t('cosmos.founder.eyebrow')} data-testid="founder-section">
      <div className="cf-frame">
        <span className="cf-arch" aria-hidden="true" />
        {media.video ? (
          <video ref={video} className="cf-media" src={media.video} poster={media.portrait ?? undefined} playsInline preload="none"
            aria-label={t('cosmos.founder.videoLabel')} onEnded={() => setPlaying(false)} data-testid="founder-video" />
        ) : media.portrait ? (
          <img className="cf-media" src={media.portrait} alt={t('cosmos.founder.name')} loading="lazy" data-testid="founder-portrait" />
        ) : (
          <span className="cf-silhouette" aria-hidden="true" data-testid="founder-silhouette">
            <svg viewBox="0 0 200 250" role="presentation">
              <defs>
                <linearGradient id="cfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe6a6" /><stop offset="1" stopColor="#8a5a12" /></linearGradient>
              </defs>
              <circle cx="100" cy="96" r="42" fill="url(#cfg)" opacity=".85" />
              <path d="M26 250c4-64 36-102 74-102s70 38 74 102z" fill="url(#cfg)" opacity=".7" />
            </svg>
          </span>
        )}
        <span className="cf-sweep" aria-hidden="true" />
        <span className="cf-grain" aria-hidden="true" />
        {media.video && (
          <button ref={btn} type="button" className="cf-play" onClick={toggle} aria-pressed={playing} data-testid="founder-play">
            <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span> {playing ? t('cosmos.founder.pause') : t('cosmos.founder.play')}
          </button>
        )}
      </div>
      <div className="cf-copy">
        <p className="cs-eyebrow">{t('cosmos.founder.eyebrow')}</p>
        <KineticText as="h2" text={t('cosmos.founder.title')} play={seen} className="cf-title" />
        <blockquote className="cf-quote"><p>{t('cosmos.founder.quote')}</p></blockquote>
        <p className="cf-body">{t('cosmos.founder.body')}</p>
        <p className="cf-name">{t('cosmos.founder.name')}</p>
      </div>
    </section>
  );
};

export default FounderSection;
