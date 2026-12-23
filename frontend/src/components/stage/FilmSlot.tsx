import { useTranslation } from 'react-i18next';
import { WORLD_FILMS } from './worldFilms';

/**
 * VIDEO world: the slot for SINA's own world film (the owner supplies it).
 * Until a file is set in ./worldFilms.ts it shows an honest placeholder; once
 * set, the film plays muted, looped and inline, only while on screen.
 */
export function FilmSlot({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const film = WORLD_FILMS.video;
  return (
    <figure className={`fs ${film ? 'has-film' : 'is-empty'}`} data-testid="video-film-slot">
      <span className="fs-frame" aria-hidden="true"><i /><i /><i /><i /></span>
      {film && active ? (
        <video className="fs-video" src={film.src} poster={film.poster} muted loop playsInline autoPlay preload="none" aria-label={t('stage.video.filmLabel')} />
      ) : (
        <div className="fs-empty">
          <span className="fs-play" aria-hidden="true" />
          <span>{t('stage.video.slot')}</span>
        </div>
      )}
      <figcaption>{t('stage.video.slotCaption')}</figcaption>
    </figure>
  );
}

export default FilmSlot;
