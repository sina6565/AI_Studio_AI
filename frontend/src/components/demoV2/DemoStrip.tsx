import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SinaOrb from '../guide/SinaOrb';
import { PROMPT_FIELD_SELECTOR, recClock, stageAt, stripFor, STAGE_STEP_MS } from './demoV2';
import '../guide/guide.css';
import './demoV2.css';

const reducedNow = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Elapsed ms since mount, ticking every `every` ms (frozen at 0 for reduced motion). */
function useElapsed(every: number, enabled = true): number {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!enabled || reducedNow()) return undefined;
    const t0 = Date.now();
    const id = window.setInterval(() => { if (!document.hidden) setMs(Date.now() - t0); }, every);
    return () => window.clearInterval(id);
  }, [every, enabled]);
  return ms;
}

const Sparkle: React.FC = () => (
  <svg className="v2-spark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
    <path d="M12 2.5 13.9 9.4 20.8 11.3 13.9 13.2 12 20.1 10.1 13.2 3.2 11.3 10.1 9.4Z" fill="currentColor" />
  </svg>
);

/**
 * The glass prompt pill with the gold round arrow (promo v2). As a button it
 * hands focus to the page's own prompt field; as a form it is the real input.
 */
export const PromptPill: React.FC<{ text: string; onActivate?: () => void; label?: string; className?: string }> = ({ text, onActivate, label, className = '' }) => (
  <button type="button" className={`v2-pill ${className}`} onClick={onActivate} aria-label={label ?? text} data-testid="v2-prompt-pill">
    <Sparkle />
    <span className="v2-pill-text" dir="auto">{text}</span>
    <span className="v2-pill-go" aria-hidden="true"><span className="v2-arrow">→</span></span>
  </button>
);

/** WIREFRAME → BLOCKOUT → TEXTURED → PLAYABLE (and the per-world equivalents). */
export const StagePills: React.FC<{ steps: readonly string[]; active: number }> = ({ steps, active }) => {
  const { t } = useTranslation();
  return (
    <ol className="v2-stages" aria-label={t('demoV2.stagesLabel')}>
      {steps.map((s, i) => (
        <li key={s} className={`v2-stage ${i < active ? 'is-done' : ''} ${i === active ? 'is-on' : ''}`} aria-current={i === active ? 'step' : undefined}>
          {t(`demoV2.stages.${s}`)}
        </li>
      ))}
    </ol>
  );
};

/** "SINA is building…" with ticks, as in the website scene of the film. */
export const BuildChecklist: React.FC<{ steps: readonly string[]; active: number }> = ({ steps, active }) => {
  const { t } = useTranslation();
  return (
    <div className="v2-build">
      <p className="v2-build-title">{t('demoV2.building')}</p>
      <ul>
        {steps.map((s, i) => (
          <li key={s} className={i <= active ? 'is-done' : ''}>
            <span className="v2-tick" aria-hidden="true">{i <= active ? '✓' : ''}</span>
            {t(`demoV2.checklist.${s}`)}
          </li>
        ))}
      </ul>
      {active >= steps.length - 1 && <p className="v2-live" data-testid="v2-web-live">{t('demoV2.webLive')}</p>}
    </div>
  );
};

/** REC readout of the film-studio scene. */
export const RecBadge: React.FC<{ ms: number }> = ({ ms }) => {
  const { t } = useTranslation();
  return (
    <span className="v2-rec" dir="ltr">
      <i aria-hidden="true" />{t('demoV2.rec')} <b>{recClock(ms)}</b>
      <span className="v2-rec-label">{t('demoV2.filmLabel')}</span>
    </span>
  );
};

/** The gold spherical robot with its ring (the guide SINA), with a small greeting. */
export const MascotGuide: React.FC<{ line?: string; size?: number; className?: string }> = ({ line, size = 76, className = '' }) => (
  <div className={`v2-mascot ${className}`}>
    {line && <span className="v2-bubble" dir="auto">{line}</span>}
    <SinaOrb mood="idle" size={size} tricks={false} className="v2-mascot-orb" />
  </div>
);

/**
 * Studio-page strip (promo v2): prompt pill at the top, then the building
 * readout for the world, with the mascot drawing it. Rendered inside the
 * section hero of every world studio page.
 */
export const StudioStrip: React.FC<{ section: string }> = ({ section }) => {
  const { t } = useTranslation();
  const strip = stripFor(section);
  const ms = useElapsed(strip?.kind === 'rec' ? 125 : STAGE_STEP_MS / 2, Boolean(strip));
  if (!strip) return null;
  const reduced = reducedNow();
  const n = strip.steps.length;
  // Reduced motion: show the finished state instead of an animation.
  const active = reduced ? n - 1 : stageAt(ms, n);
  const focusPrompt = () => {
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(PROMPT_FIELD_SELECTOR);
    if (!field) return;
    field.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    field.focus({ preventScroll: true });
  };
  return (
    <div className={`v2-strip is-${strip.kind}`} data-testid={`v2-strip-${section}`}>
      <PromptPill text={t(`demoV2.prompts.${section}`)} onActivate={focusPrompt} label={t('demoV2.promptCta')} />
      <div className="v2-strip-row">
        <MascotGuide size={54} className="is-inline" />
        {strip.kind === 'checklist' && <BuildChecklist steps={strip.steps} active={active} />}
        {strip.kind === 'stages' && <StagePills steps={strip.steps} active={active} />}
        {strip.kind === 'rec' && (
          <div className="v2-recrow">
            <RecBadge ms={ms} />
            <StagePills steps={strip.steps} active={active} />
          </div>
        )}
      </div>
    </div>
  );
};

export default StudioStrip;
