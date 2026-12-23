import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CAMPAIGN, CAMPAIGN_DAYS, campaignDay } from '../../launch/campaign';
import { useCountdown } from '../../launch/useCountdown';
import WaitlistForm from '../../launch/WaitlistForm';

/**
 * Home hero, under the orbit (launch campaign): day chip + live countdown to
 * launch on one side, the early-access form on the other, on one glass panel.
 */
const LaunchDock: React.FC<{ onFilm: () => void }> = ({ onFilm }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const left = useCountdown();
  const num = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US', { minimumIntegerDigits: 2 });
  const day = Math.max(1, campaignDay());
  const today = CAMPAIGN[day - 1];
  return (
    <div className="gl-dock glass glass-rim" id="early-access" data-testid="hero-waitlist">
      <span className="glass-sheen" aria-hidden="true" />
      <div className="gl-dock-time">
        <span className="lc-chip"><span className="lc-chip-dot" aria-hidden="true" />{t('campaign.hero.chip', { day: day.toLocaleString(fa ? 'fa-IR' : 'en-US'), total: CAMPAIGN_DAYS.toLocaleString(fa ? 'fa-IR' : 'en-US') })}</span>
        <div className="lc-countdown" role="timer" aria-live="off" aria-label={t('campaign.hero.countdownLabel')} data-testid="hero-countdown">
          {left.done ? (
            <strong className="lc-live">{t('campaign.hero.live')}</strong>
          ) : (['days', 'hours', 'minutes', 'seconds'] as const).map((k) => (
            <span className="lc-unit" key={k}>
              <b dir="ltr">{num(left[k])}</b>
              <small>{t(`campaign.hero.units.${k}`)}</small>
            </span>
          ))}
        </div>
        <div className="gl-dock-links">
          {today && (
            today.key === 'film' ? (
              <button type="button" className="lc-today" onClick={onFilm} data-testid="hero-today-film">
                <span>{t('campaign.hero.todayLabel')}</span>
                <strong>{t(`campaign.days.${today.key}.title`)}</strong>
              </button>
            ) : (
              <Link className="lc-today" to="/launch">
                <span>{t('campaign.hero.todayLabel')}</span>
                <strong>{t(`campaign.days.${today.key}.title`)}</strong>
              </Link>
            )
          )}
        </div>
      </div>
      <div className="gl-dock-form">
        <WaitlistForm source="hero" />
      </div>
    </div>
  );
};

export default LaunchDock;
