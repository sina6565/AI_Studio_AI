import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { campaignDay, CAMPAIGN, CAMPAIGN_DAYS, publicUrl } from './campaign';
import { useCountdown } from './useCountdown';
import WaitlistForm from './WaitlistForm';
import './launch.css';

/**
 * Launch campaign hero: "Create without limits — 14 days to launch", a live
 * countdown to LAUNCH_DATE, the early-access form and the owner's studio art.
 */
const LaunchHero: React.FC<{
  source: 'hero' | 'launch';
  showDayLink?: boolean;
  id?: string;
  /** False when the page already shows the early-access form (the home has it under the orbit). */
  showForm?: boolean;
  /** Shows a "Watch the film" button (the day-1 demo film). */
  onFilm?: () => void;
}> = ({ source, showDayLink = true, id, showForm = true, onFilm }) => {
  const { t, i18n } = useTranslation();
  const left = useCountdown();
  const fa = i18n.language.startsWith('fa');
  const num = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US', { minimumIntegerDigits: 2 });
  const day = Math.max(1, campaignDay());
  const today = CAMPAIGN[day - 1];

  return (
    <section className="lc-hero" id={id} aria-labelledby={`lc-hero-title-${source}`} data-testid={`launch-hero-${source}`}>
      <div className="lc-hero-art" aria-hidden="true">
        <picture>
          <source media="(max-width: 760px)" srcSet={publicUrl('/brand/launch/studio-campaign-700.webp')} />
          <img src={publicUrl('/brand/launch/studio-campaign.webp')} alt="" width={1400} height={800} loading="lazy" decoding="async" />
        </picture>
        <span className="lc-hero-shade" />
      </div>
      <div className="lc-hero-copy">
        <span className="lc-chip"><span className="lc-chip-dot" aria-hidden="true" />{t('campaign.hero.chip', { day: day.toLocaleString(fa ? 'fa-IR' : 'en-US'), total: CAMPAIGN_DAYS.toLocaleString(fa ? 'fa-IR' : 'en-US') })}</span>
        <h2 id={`lc-hero-title-${source}`} className="lc-title">
          <span>{t('campaign.hero.title')}</span>
          <em>{t('campaign.hero.accent')}</em>
        </h2>
        <p className="lc-lede">{t('campaign.hero.sub')}</p>
        <div className="lc-countdown" role="timer" aria-live="off" aria-label={t('campaign.hero.countdownLabel')} data-testid="launch-countdown">
          {left.done ? (
            <strong className="lc-live">{t('campaign.hero.live')}</strong>
          ) : (['days', 'hours', 'minutes', 'seconds'] as const).map((k) => (
            <span className="lc-unit" key={k}>
              <b dir="ltr">{num(left[k])}</b>
              <small>{t(`campaign.hero.units.${k}`)}</small>
            </span>
          ))}
        </div>
        {showForm && <WaitlistForm source={source} />}
        {onFilm && (
          <button type="button" className="lc-btn-glass lc-film-btn" onClick={onFilm} data-testid={`launch-film-${source}`}>
            <span aria-hidden="true">▶</span> {t('campaign.days.film.cta')}
          </button>
        )}
        {showDayLink && today && (
          <Link className="lc-today" to="/launch" data-testid="launch-today-link">
            <span>{t('campaign.hero.todayLabel')}</span>
            <strong>{t(`campaign.days.${today.key}.title`)}</strong>
            <span aria-hidden="true" className="lc-flip">→</span>
          </Link>
        )}
      </div>
    </section>
  );
};

export default LaunchHero;
