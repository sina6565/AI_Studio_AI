import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Real product imagery for the public site pages (2026-12-21 AAA pass):
 * frames captured from SINA's own world stages (game builds, the audio
 * timeline, the character lab, the video shoot, the web city) in glass bezels,
 * and a proof strip with facts that are true today. Images are tiny WebP
 * files under public/site and load lazily.
 */

export type SiteShot = 'game' | 'audio' | 'character' | 'video' | 'web';

/** How many game genres the Godot builder ships today (backend GAME_GENRES; a test keeps it in sync). */
export const GENRE_COUNT = 14;
export const WORLD_COUNT = 6;
export const LANGUAGE_COUNT = 2;

const base = () => `${(import.meta.env?.BASE_URL as string | undefined) ?? '/'}site/`;
export const shotSrc = (s: SiteShot): string => `${base()}world-${s}.webp`;

/** Which three captures each page leads with (first is the front frame). */
export function shotsForPath(pathname: string): SiteShot[] {
  if (/^\/(investors|partners)/.test(pathname)) return ['game', 'audio', 'character'];
  if (/^\/developers/.test(pathname)) return ['web', 'game', 'audio'];
  if (/^\/(terms|privacy|user-agreement)/.test(pathname)) return ['character', 'video', 'web'];
  if (/^\/(contact|support)/.test(pathname)) return ['audio', 'character', 'game'];
  return ['game', 'audio', 'character'];
}

export function SiteHeroArt({ shots }: { shots: SiteShot[] }) {
  const { t } = useTranslation();
  return (
    <div className="sp-art" aria-hidden="true">
      <span className="sp-art-glow" />
      {shots.slice(0, 3).map((s, i) => (
        <figure key={s} className={`sp-frame sp-frame-${i}`} style={{ '--i': i } as React.CSSProperties}>
          <img src={shotSrc(s)} alt="" width={960} height={600} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" draggable={false} />
          <figcaption className="sp-frame-tag">{t(`sitePages.proof.made.${s}`)}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function ProofStrip() {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const n = (v: number) => (fa ? v.toLocaleString('fa-IR') : String(v));
  const items: { k: string; v: string }[] = [
    { k: 'genres', v: n(GENRE_COUNT) },
    { k: 'worlds', v: n(WORLD_COUNT) },
    { k: 'languages', v: n(LANGUAGE_COUNT) },
    { k: 'free', v: t('sitePages.proof.freeValue') },
  ];
  return (
    <ul className="sp-proof sp-glass" aria-label={t('sitePages.proof.label')} data-gl-reveal>
      {items.map((it) => (
        <li key={it.k}>
          <b>{it.v}</b>
          <span>{t(`sitePages.proof.${it.k}`)}</span>
        </li>
      ))}
    </ul>
  );
}
