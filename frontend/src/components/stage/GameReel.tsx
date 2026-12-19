import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LIVE_GENRES } from './GenreTiles';

/**
 * GAME world (owner, 2026-12-19): real gameplay, not abstract tiles.
 * Three glass phones play real captures of games SINA's builder made
 * (Godot exports, EN or FA as the page), cycling through the genres, over a
 * short clip from SINA's own promo (the S portal full of game pieces).
 * Assets are tiny webp stills + one ~220 KB webm; the clip only plays while
 * the world is on screen and motion is allowed, otherwise its poster shows.
 */
export interface GameClip { genre: (typeof LIVE_GENRES)[number]; en: string; fa?: string }

export const GAME_CLIPS: GameClip[] = [
  { genre: 'racing2d', en: 'racing2d-en.webp', fa: 'racing2d-fa.webp' },
  { genre: 'match3', en: 'match3.webp' },
  { genre: 'quiz', en: 'quiz-en.webp', fa: 'quiz-fa.webp' },
  { genre: 'tower_defense2d', en: 'tower_defense2d.webp' },
  { genre: 'flyer2d', en: 'flyer2d.webp' },
  { genre: 'topdown_shooter2d', en: 'topdown_shooter2d.webp' },
];

export const REEL_STEP_MS = 2800;

/** Which clip each of the three phones shows at tick `k` (centre phone leads). */
export function reelSlots(k: number, n = GAME_CLIPS.length): [number, number, number] {
  const m = ((k % n) + n) % n;
  return [(m + n - 1) % n, m, (m + 1) % n];
}

const base = () => `${(import.meta.env?.BASE_URL as string | undefined) ?? '/'}stage/game/`;

export function GameReel({ active }: { active: boolean }) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const [k, setK] = useState(0);
  const still = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = active && !still;

  useEffect(() => {
    if (!play) return undefined;
    const id = window.setInterval(() => { if (!document.hidden) setK((v) => v + 1); }, REEL_STEP_MS);
    return () => window.clearInterval(id);
  }, [play]);

  const src = (c: GameClip) => base() + (fa && c.fa ? c.fa : c.en);
  const slots = reelSlots(k);
  const centre = GAME_CLIPS[slots[1]];

  return (
    <div className={`gmr ${play ? 'is-playing' : ''}`} data-testid="game-reel">
      {play
        ? <video className="gmr-portal" src={`${base()}portal.webm`} poster={`${base()}portal.webp`} autoPlay muted loop playsInline aria-hidden="true" />
        : <img className="gmr-portal" src={`${base()}portal.webp`} alt="" aria-hidden="true" loading="lazy" decoding="async" />}
      <span className="gmr-veil" aria-hidden="true" />
      <div className="gmr-phones">
        {slots.map((ci, pos) => {
          const c = GAME_CLIPS[ci];
          return (
            <figure key={pos} className={`gmr-phone gmr-pos-${pos}`} data-testid={pos === 1 ? 'game-reel-centre' : undefined}>
              <img key={`${ci}-${fa ? 'fa' : 'en'}`} className="gmr-shot" src={src(c)} alt={pos === 1 ? t('stage.game.shotAlt', { genre: t(`stage.genres.${c.genre}`) }) : ''} loading="lazy" decoding="async" draggable={false} />
              <span className="gmr-notch" aria-hidden="true" />
            </figure>
          );
        })}
      </div>
      <div className="gmr-caption">
        <span className="gmr-live" aria-hidden="true" />
        <span className="gmr-now" aria-live="polite">{t(`stage.genres.${centre.genre}`)}</span>
        <span className="gmr-made">{t('stage.game.madeWith')}</span>
      </div>
      <ul className="gmr-genres" aria-label={t('stage.game.genresLabel')} data-testid="genre-list">
        {LIVE_GENRES.map((g) => (
          <li key={g} className={g === centre.genre ? 'is-on' : ''} data-testid={`genre-tile-${g}`}>{t(`stage.genres.${g}`)}</li>
        ))}
      </ul>
    </div>
  );
}

export default GameReel;
