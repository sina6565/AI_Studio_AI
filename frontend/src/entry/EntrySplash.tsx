import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BRAND } from '../brand/logo';
import { sfx } from '../components/cinematic/fx/sfx';
import { createIntroScore, type IntroScore } from '../components/cinematic/fx/introScore';
import './entry.css';

/**
 * The entry (owner, 2026-12-25): a cinematic logo reveal that leads into the home.
 *
 * Timeline (full motion, ~9 s muted / up to the end of the score with sound):
 *   0.0 s  black-navy, gold dust, two light sweeps cross the frame
 *   0.6 s  the official S emerges from blur and light, a gold glint runs over it
 *   2.4 s  "SINA AI STUDIO" letters rise one by one, then the tagline (EN + FA)
 *   4.2 s  the founder line; a slow camera push continues
 *   end    the frame pushes in and dissolves into the home
 *
 * - Sound: browsers need a gesture, so the score starts from "Enter with sound" (in sync with the
 *   reveal). It keeps its own tail into the home and fades.
 * - Skippable: Skip, Esc / Enter / Space, or a click anywhere.
 * - Reduced motion: a still logo card that fades after ENTRY_STILL_MS, no movement, no sound.
 * - Never holds the page: a safety timer always ends it.
 */
export const ENTRY_SESSION_KEY = 'sina-entry-v1';
export const ENTRY_MUTED_MS = 9000;
export const ENTRY_WITH_SCORE_MS = 11200;
export const ENTRY_STILL_MS = 1400;
export const ENTRY_EXIT_MS = 900;

export function shouldShowEntry(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return !storage || storage.getItem(ENTRY_SESSION_KEY) !== 'seen';
  } catch {
    return true;
  }
}

const WORD = 'SINA AI STUDIO';

const EntrySplash: React.FC<{ onDone: () => void; reduced?: boolean }> = ({ onDone, reduced = false }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.getFixedT('fa');
  const en = i18n.getFixedT('en');
  const [leaving, setLeaving] = useState(false);
  const [withSound, setWithSound] = useState(false);
  const started = useRef(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const done = useRef(false);
  const score = useRef<IntroScore | null>(null);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    try { sessionStorage.setItem(ENTRY_SESSION_KEY, 'seen'); } catch { /* private mode */ }
    if (!reduced) sfx.cue('whoosh');
    score.current?.fadeOut(1600);
    setLeaving(true);
    window.setTimeout(onDone, reduced ? 200 : ENTRY_EXIT_MS);
  }, [onDone, reduced]);

  useEffect(() => {
    document.body.classList.add('is-entry');
    return () => document.body.classList.remove('is-entry');
  }, []);

  useEffect(() => {
    const ms = reduced ? ENTRY_STILL_MS : withSound ? ENTRY_WITH_SCORE_MS : ENTRY_MUTED_MS;
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started.current;
    const id = window.setTimeout(finish, Math.max(400, ms - elapsed));
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish(); };
    window.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(id); window.removeEventListener('keydown', onKey); };
  }, [finish, reduced, withSound]);

  useEffect(() => () => score.current?.stop(), []);

  const soundOn = (e: React.MouseEvent) => {
    e.stopPropagation();
    sfx.setEnabled(true);
    if (!score.current) score.current = createIntroScore();
    const offset = ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started.current) / 1000;
    void score.current.start(Math.max(0, offset - 0.2));
    setWithSound(true);
  };

  return (
    <div
      className={`ent ${reduced ? 'is-still' : ''} ${leaving ? 'is-leaving' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('pro.entry.label')}
      data-testid="entry-splash"
      onClick={finish}
    >
      <span className="ent-sky" aria-hidden="true" />
      <span className="ent-dust" aria-hidden="true"><i /><i /><i /></span>
      <span className="ent-sweep ent-sweep-a" aria-hidden="true" />
      <span className="ent-sweep ent-sweep-b" aria-hidden="true" />
      <span className="ent-rays" aria-hidden="true" />
      <div className="ent-stage">
        <div className="ent-mark" aria-hidden="true">
          <span className="ent-halo" />
          <img src={BRAND.mark} alt="" width={232} height={255} decoding="async" />
          <span className="ent-glint" />
        </div>
        <h1 className="ent-word" aria-label={WORD} dir="ltr">
          {WORD.split('').map((c, i) => (
            <span key={i} style={{ '--i': i } as React.CSSProperties} aria-hidden="true">{c === ' ' ? '\u00a0' : c}</span>
          ))}
        </h1>
        <span className="ent-rule" aria-hidden="true" />
        <p className="ent-tag" lang="en" dir="ltr">{en('pro.entry.tagline')}</p>
        <p className="ent-tag ent-tag-fa" lang="fa" dir="rtl">{fa('pro.entry.tagline')}</p>
        <p className="ent-founder" lang="en" dir="ltr">{en('pro.entry.founder')}</p>
      </div>
      <div className="ent-controls">
        {!withSound && !reduced && (
          <button type="button" className="ent-btn ent-btn-gold m-press" onClick={soundOn} data-testid="entry-sound" data-sfx="off">
            <span className="ent-eq" aria-hidden="true"><i /><i /><i /><i /></span>
            {t('pro.entry.soundOn')}
          </button>
        )}
        <button type="button" className="ent-btn m-press" onClick={(e) => { e.stopPropagation(); finish(); }} data-testid="entry-skip">
          {t('pro.entry.skip')}
        </button>
      </div>
      <span className="ent-bar ent-bar-top" aria-hidden="true" />
      <span className="ent-bar ent-bar-bottom" aria-hidden="true" />
      <span className={`ent-progress ${withSound ? 'is-score' : ''}`} aria-hidden="true"><i /></span>
    </div>
  );
};

export default EntrySplash;
