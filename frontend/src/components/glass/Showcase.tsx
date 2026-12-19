import { useTranslation } from 'react-i18next';
import { WORLDS } from '../cinematic/worlds';

/** What each world makes (studio art) + the founder's own line. No invented testimonials. */
export function Showcase() {
  const { t } = useTranslation();
  return (
    <div className="gl-show">
      <div className="gl-show-reel" data-gl-reveal>
        {WORLDS.map((w, i) => (
          <figure key={w.key} className={`gl-show-tile gl-show-${i}`} style={{ ['--wc' as string]: w.color }}>
            <img src={w.sceneTall} alt="" loading="lazy" decoding="async" draggable={false} />
            <figcaption className="glass">
              <span>{t(`glass.showcase.items.${w.key}`)}</span>
              <small>{t(`cine.worlds.${w.key}.title`)}</small>
            </figcaption>
          </figure>
        ))}
      </div>
      <blockquote className="gl-quote glass glass-rim" data-gl-reveal>
        <span className="glass-sheen" aria-hidden="true" />
        <span className="gl-quote-mark" aria-hidden="true">”</span>
        <p>{t('glass.showcase.quote')}</p>
        <footer>
          <strong>{t('cine.introFilm.name')}</strong>
          <span>{t('glass.showcase.quoteRole')}</span>
        </footer>
      </blockquote>
    </div>
  );
}

export default Showcase;
