import React from 'react';
import { useTranslation } from 'react-i18next';
import { sectionIdentity, sectionVars, type SectionKey } from './sections';
import './sections.css';

/**
 * Cinematic loading state, used instead of spinners and progress strips: a
 * scanning reticle, the sector readout and a segmented energy bar that
 * charges. `page` fills the viewport (route chunks), `block` fills a panel
 * (lists), `inline` sits in a line of text (job status).
 */
export interface CineLoaderProps {
  section?: SectionKey;
  variant?: 'page' | 'block' | 'inline';
  /** Readable status ("Rendering keyframes…"); defaults to "Loading sector". */
  label?: string;
  /** 0..100 when the real progress is known; otherwise the bar sweeps. */
  progress?: number;
  testId?: string;
}

const SEGMENTS = 14;

export const CineLoader: React.FC<CineLoaderProps> = ({ section = 'dashboard', variant = 'block', label, progress, testId }) => {
  const { t } = useTranslation();
  const id = sectionIdentity(section);
  const text = label ?? t('cineUi.loading');
  const known = typeof progress === 'number' && Number.isFinite(progress);
  const lit = known ? Math.round((Math.max(0, Math.min(100, progress as number)) / 100) * SEGMENTS) : -1;
  return (
    <div
      className={`cl cl-${variant} ${known ? 'is-known' : 'is-sweep'}`}
      style={sectionVars(id) as React.CSSProperties}
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid={testId ?? 'cine-loader'}
    >
      <span className="cl-reticle" aria-hidden="true"><i /><b /></span>
      <span className="cl-copy">
        {variant !== 'inline' && <span className="cl-code" dir="ltr" aria-hidden="true">{id.code} · {id.label}</span>}
        <span className="cl-text">{text}</span>
        {variant !== 'inline' && (
          <span className="cl-bar" aria-hidden="true">
            {Array.from({ length: SEGMENTS }, (_, i) => (
              <i key={i} className={lit >= 0 && i < lit ? 'is-on' : ''} style={{ ['--i' as string]: i } as React.CSSProperties} />
            ))}
          </span>
        )}
      </span>
    </div>
  );
};

export default CineLoader;
