import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LIVE_GENRES, type LiveGenre } from './GenreTiles';

/**
 * GAME world showcase (owner, 2026-12-21: "show the rally, and games that look
 * professional"). One big glass screen plays the active clip — the desert
 * rally from SINA's own in-engine demo leads — and a rail of thumbnails picks
 * the others: a fighting duel, a space shooter (both drawn by code in
 * cinematic/scenes/GameReel.tsx) and two real builds of SINA's Godot builder
 * with the pro 3D look (CC0 asset library): the 3D arena and the 3D runner.
 * Every clip is a short, silent loop (H.264 mp4, VP9 webm fallback) recorded from SINA's own builds;
 * only the active one is ever loaded, and only while the world is on screen
 * and motion is allowed (otherwise its poster shows).
 *
 * Casual genres (match-3, quiz, sliding puzzle, maze, flyer) stay in the genre
 * list as text only, de-emphasised under "+ casual genres".
 */
type L = { en: string; fa: string };
export interface ProClip { id: string; file: string; title: L; genre: L; loops: number }

export const PRO_CLIPS: ProClip[] = [
  { id: 'rally', file: 'pro-rally', loops: 2, title: { en: 'Desert Rally', fa: 'رالی کویر' }, genre: { en: 'Racing · Rally', fa: 'مسابقه · رالی' } },
  { id: 'fight', file: 'pro-fight', loops: 1, title: { en: 'Neon Duel', fa: 'دوئل نئون' }, genre: { en: 'Fighting', fa: 'مبارزه‌ای' } },
  { id: 'shooter', file: 'pro-shooter', loops: 1, title: { en: 'Star Strike', fa: 'حمله‌ی ستاره‌ای' }, genre: { en: 'Space shooter', fa: 'شوتر فضایی' } },
  { id: 'arena3d', file: 'pro-arena3d', loops: 1, title: { en: 'Star Arena 3D', fa: 'آرنای ستاره‌ها' }, genre: { en: '3D action arena', fa: 'آرنای اکشن سه‌بعدی' } },
  { id: 'runner3d', file: 'pro-runner3d', loops: 1, title: { en: 'Neon Run 3D', fa: 'دوی نئون' }, genre: { en: '3D lane runner', fa: 'دونده‌ی سه‌بعدی' } },
];

/** Shown only as de-emphasised text, never as showcase visuals. */
export const CASUAL_GENRES: LiveGenre[] = ['match3', 'quiz', 'slide_puzzle', 'maze', 'memory_pairs', 'flyer2d'];
export const PRO_GENRES: LiveGenre[] = LIVE_GENRES.filter((g) => !CASUAL_GENRES.includes(g));
const CASUAL_LABEL: L = { en: '+ casual genres', fa: '+ ژانرهای سبک' };
const MADE: L = { en: 'Real gameplay · made with SINA', fa: 'گیم‌پلی واقعی · ساخته‌شده با سینا' };

/** The clip after `i`; the rally leads and holds for its extra loops. */
export function nextClip(i: number, n = PRO_CLIPS.length): number {
  return (((i + 1) % n) + n) % n;
}

const base = () => `${(import.meta.env?.BASE_URL as string | undefined) ?? '/'}stage/game/`;

export function GameReel({ active }: { active: boolean }) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const lang: keyof L = fa ? 'fa' : 'en';
  const [k, setK] = useState(0);
  const plays = useRef(0);
  const still = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = active && !still;
  const clip = PRO_CLIPS[k];

  useEffect(() => { plays.current = 0; }, [k]);

  const onEnded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    plays.current += 1;
    if (plays.current < clip.loops) { const v = e.currentTarget; v.currentTime = 0; void v.play().catch(() => undefined); return; }
    setK((v) => nextClip(v));
  };

  return (
    <div className={`gmr ${play ? 'is-playing' : ''}`} data-testid="game-reel">
      <span className="gmr-glow" aria-hidden="true" />
      <figure className="gmr-screen" data-testid="game-reel-screen" data-clip={clip.id}>
        {play
          ? (
            <video key={clip.id} className="gmr-video" poster={`${base()}${clip.file}.webp`} autoPlay muted playsInline preload="auto" onEnded={onEnded} aria-hidden="true">
              <source src={`${base()}${clip.file}.mp4`} type="video/mp4" />
              <source src={`${base()}${clip.file}.webm`} type="video/webm" />
            </video>
          )
          : <img className="gmr-video" src={`${base()}${clip.file}.webp`} alt="" aria-hidden="true" loading="lazy" decoding="async" />}
        <span className="gmr-sheen" aria-hidden="true" />
        <figcaption className="gmr-label" dir={fa ? 'rtl' : 'ltr'}>
          <span className="gmr-live" aria-hidden="true" />
          <strong className="gmr-title" aria-live="polite">{clip.title[lang]}</strong>
          <span className="gmr-genre">{clip.genre[lang]}</span>
        </figcaption>
        <span className="gmr-made">{MADE[lang]}</span>
      </figure>
      <ul className="gmr-rail" role="tablist" aria-label={t('stage.game.genresLabel')} data-testid="game-reel-rail">
        {PRO_CLIPS.map((c, i) => (
          <li key={c.id}>
            <button type="button" role="tab" aria-selected={i === k} className={`gmr-thumb ${i === k ? 'is-on' : ''}`} onClick={() => setK(i)} data-testid={`game-thumb-${c.id}`}>
              <img src={`${base()}${c.file}-thumb.webp`} alt="" loading="lazy" decoding="async" draggable={false} />
              <span className="gmr-thumb-label">{c.title[lang]}</span>
            </button>
          </li>
        ))}
      </ul>
      <ul className="gmr-genres" aria-label={t('stage.game.genresLabel')} data-testid="genre-list">
        {PRO_GENRES.map((g) => <li key={g} data-testid={`genre-tile-${g}`}>{t(`stage.genres.${g}`)}</li>)}
        <li className="gmr-casual-head" aria-hidden="true">{CASUAL_LABEL[lang]}</li>
        {CASUAL_GENRES.map((g) => <li key={g} className="is-casual" data-testid={`genre-tile-${g}`}>{t(`stage.genres.${g}`)}</li>)}
      </ul>
    </div>
  );
}

export default GameReel;
