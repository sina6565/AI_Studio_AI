import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import BrandMark from '../brand/BrandMark';
import SiteFooter from '../components/cinematic/SiteFooter';
import PricingTeaser from '../components/plus/PricingTeaser';
import DemoFilm, { FilmModal } from '../components/film/DemoFilm';
import LaunchHero from '../launch/LaunchHero';
import DailyDrops from '../showcase/DailyDrops';
import { CAMPAIGN, campaignDay, publicUrl } from '../launch/campaign';
import '../launch/launch.css';
import './CinematicLanding.css';

/**
 * /launch — "Feature of the day" for the 14-day launch campaign (owner,
 * 2026-12-21). Day 1 is the demo film, then one SINA capability a day until
 * launch day. Today's card is highlighted from the date; future days stay
 * locked behind a teaser blur. Every unlocked card opens its studio in guest
 * explore mode.
 */
const LaunchPage: React.FC<{ now?: Date }> = ({ now }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const today = useMemo(() => Math.max(1, campaignDay(now ?? new Date())), [now]);
  const [film, setFilm] = useState(false);
  const n = (v: number) => v.toLocaleString(fa ? 'fa-IR' : 'en-US');

  return (
    <main className={`lc-page ${fa ? 'is-fa' : 'is-en'}`} data-testid="launch-page">
      <div className="lc-sky" aria-hidden="true" />
      <header className="lc-nav">
        <Link to="/" className="lc-brand" aria-label="SINA AI STUDIO">
          <BrandMark size={36} eager />
          <span dir="ltr">SINA<small>AI STUDIO</small></span>
        </Link>
        <div className="lc-nav-end">
          <Link className="lc-btn-glass lc-btn-sm" to="/plus" data-testid="nav-pricing">{t('sitePages.nav.pricing')}</Link>
          <Link className="lc-btn-glass lc-hide-sm" to="/dashboard">{t('campaign.page.explore')}</Link>
          <LanguageToggle compact />
        </div>
      </header>

      <LaunchHero source="launch" showDayLink={false} />

      <section className="lc-days" aria-labelledby="lc-days-title">
        <header className="lc-days-head">
          <span className="lc-kicker">{t('campaign.page.kicker')}</span>
          <h1 id="lc-days-title">{t('campaign.page.title')}</h1>
          <p>{t('campaign.page.sub')}</p>
        </header>
        <ol className="lc-grid">
          {CAMPAIGN.map((d) => {
            const state = d.day < today ? 'past' : d.day === today ? 'today' : 'locked';
            const locked = state === 'locked';
            return (
              <li
                key={d.key}
                className={`lc-card is-${state}`}
                style={{ ['--dc' as string]: d.color } as React.CSSProperties}
                data-testid={`launch-day-${d.day}`}
                data-state={state}
                aria-current={state === 'today' ? 'date' : undefined}
              >
                <div className={`lc-card-art ${d.key === 'film' && !locked ? 'is-film' : ''}`}>
                  {/* Day 1: the demo film itself, in a vertical phone-style glass frame (muted loop; sound on tap). */}
                  {d.key === 'film' && !locked ? (
                    <>
                      <img className="lc-film-bg" src={publicUrl(d.visual)} alt="" loading="lazy" decoding="async" />
                      <DemoFilm className="lc-film" testId="launch-day-1-film" />
                    </>
                  ) : (
                    <img src={publicUrl(d.visual)} alt="" loading="lazy" decoding="async" />
                  )}
                  {locked && (
                    <span className="lc-lock" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                    </span>
                  )}
                </div>
                <div className="lc-card-body">
                  <div className="lc-card-top">
                    <span className="lc-daynum">{t('campaign.page.day', { n: n(d.day) })}</span>
                    {state === 'today' && <span className="lc-badge">{t('campaign.page.today')}</span>}
                    {locked && <span className="lc-badge is-soon">{t('campaign.page.inDays', { n: n(d.day - today) })}</span>}
                  </div>
                  <h2>{t(`campaign.days.${d.key}.title`)}</h2>
                  <p>{locked ? t(`campaign.days.${d.key}.teaser`) : t(`campaign.days.${d.key}.body`)}</p>
                  {!locked && d.key === 'film' && (
                    <button type="button" className={state === 'today' ? 'lc-btn-gold lc-btn-sm' : 'lc-btn-glass lc-btn-sm'} onClick={() => setFilm(true)} data-testid="launch-day-1-open">
                      ▶ {t('campaign.days.film.cta')}
                    </button>
                  )}
                  {!locked && d.key !== 'film' && (
                    <Link className={state === 'today' ? 'lc-btn-gold lc-btn-sm' : 'lc-btn-glass lc-btn-sm'} to={d.to} data-testid={`launch-day-${d.day}-open`}>
                      {t(`campaign.days.${d.key}.cta`)}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
      <DailyDrops now={now} />
      <PricingTeaser />
      <SiteFooter compact />
      <FilmModal open={film} onClose={() => setFilm(false)} />
    </main>
  );
};

export default LaunchPage;
