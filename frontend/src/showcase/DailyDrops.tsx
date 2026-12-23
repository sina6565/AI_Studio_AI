import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { campaignDay, publicUrl } from '../launch/campaign';
import { openGuestGate } from '../explore/guest';
import { HASHTAGS, nextDayFor, publishedDays, type DropDay } from './campaignDays';
import { pick } from './worldShowcase';
import PartnersCta from './PartnersCta';
import './showcase.css';

/**
 * "Daily drops" feed: what the campaign published each day (2 films/teasers,
 * text posts, images), newest first, data-driven from content/campaign-days.json.
 * On /launch it lists every published day; inside a world only that world's days.
 */
const DailyDrops: React.FC<{ world?: string; now?: Date; limit?: number }> = ({ world, now, limit }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const today = useMemo(() => Math.max(1, campaignDay(now ?? new Date())), [now]);
  const days = publishedDays(today, world).slice(0, limit);
  const next = world ? nextDayFor(today, world) : undefined;
  const n = (v: number) => v.toLocaleString(fa ? 'fa-IR' : 'en-US');
  if (world && !days.length && !next) return null;

  return (
    <section className={`sc-drops ${world ? 'in-world' : ''}`} aria-labelledby={`sc-drops-${world || 'all'}`} data-testid={world ? `daily-drops-${world}` : 'daily-drops'}>
      <header className="sc-head">
        <span className="sc-kicker"><span className="sc-live" aria-hidden="true" />{t('showcase.drops.kicker')}</span>
        <h2 id={`sc-drops-${world || 'all'}`}>{t(world ? 'showcase.drops.worldTitle' : 'showcase.drops.title')}</h2>
        {!world && <p>{t('showcase.drops.sub')}</p>}
      </header>
      {days.map((d) => <DropCard key={d.day} d={d} fa={fa} n={n} today={today} />)}
      {next && (
        <article className="sc-drop is-next" data-testid={`drop-next-${next.day}`}>
          <img src={publicUrl(next.films[0].poster)} alt="" loading="lazy" decoding="async" />
          <div>
            <span className="sc-badge">{t('showcase.drops.comingOn', { n: n(next.day) })}</span>
            <h3 dir="auto">{pick(next.title, fa)}</h3>
          </div>
        </article>
      )}
      {!world && <p className="sc-tags" dir="ltr">{HASHTAGS.join(' ')}</p>}
      <PartnersCta line={days[0] ? pick(days[0].partner, fa) : undefined} />
    </section>
  );
};

const DropCard: React.FC<{ d: DropDay; fa: boolean; n: (v: number) => string; today: number }> = ({ d, fa, n, today }) => {
  const { t } = useTranslation();
  return (
    <article className="sc-drop" data-testid={`drop-day-${d.day}`}>
      <div className="sc-drop-top">
        <span className="sc-day">{t('showcase.drops.day', { n: n(d.day) })}</span>
        {d.day === today && <span className="sc-badge is-today">{t('showcase.drops.today')}</span>}
        <h3 dir="auto">{pick(d.title, fa)}</h3>
      </div>
      <div className="sc-films">
        {d.films.map((f) => (
          <figure key={f.id} className="sc-film" data-testid={`drop-film-${f.id}`}>
            {f.src ? (
              <video src={publicUrl(f.src)} poster={publicUrl(f.poster)} controls playsInline preload="none" aria-label={pick(f.title, fa)} />
            ) : (
              <button type="button" className="sc-film-soon" onClick={() => openGuestGate()} aria-label={pick(f.title, fa)}>
                <img src={publicUrl(f.poster)} alt="" loading="lazy" decoding="async" />
                <span className="sc-badge">{t('showcase.drops.teaserSoon')}</span>
              </button>
            )}
            <figcaption dir="auto">{pick(f.title, fa)}{f.seconds ? <small> · {t('showcase.drops.seconds', { n: n(f.seconds) })}</small> : null}</figcaption>
          </figure>
        ))}
      </div>
      <ul className="sc-posts">
        {d.posts.map((p, i) => <li key={i} dir="auto">{pick(p, fa)}</li>)}
      </ul>
      {d.images.length > 0 && (
        <div className="sc-strip">
          {d.images.map((im) => <img key={im.src} src={publicUrl(im.src)} alt={pick(im.alt, fa)} loading="lazy" decoding="async" />)}
        </div>
      )}
      <p className="sc-angle" dir="auto"><strong>{t('showcase.drops.partnerLabel')}</strong> {pick(d.partner, fa)}</p>
    </article>
  );
};

export default DailyDrops;
