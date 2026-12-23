import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sfx } from '../fx/sfx';
import { sectionIdentity, sectionVars, type SectionKey } from './sections';
import './sections.css';

/**
 * Page transition between app sections, staged like entering a world: the
 * letterbox closes, an iris opens in the section's colour, its sector code
 * flashes up, and the page settles out of a short blur/zoom. It never
 * unmounts the page (state survives a type switch inside one page), never
 * blocks input (the veil ignores the pointer), and is skipped entirely for
 * reduced motion.
 */
const GATE_MS = 1050;

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  } catch {
    return false;
  }
}

export const SectionGate: React.FC<{ section: SectionKey; children: React.ReactNode }> = ({ section, children }) => {
  const { t } = useTranslation();
  const [run, setRun] = useState<{ key: SectionKey; n: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const prev = useRef<SectionKey | null>(null);

  useLayoutEffect(() => {
    if (prev.current === section) return;
    const first = prev.current === null;
    prev.current = section;
    if (prefersReducedMotion()) return;
    const el = stageRef.current;
    if (el) {
      el.classList.remove('is-entering');
      void el.offsetWidth; // restart the CSS animation
      el.classList.add('is-entering');
    }
    setRun((r) => ({ key: section, n: (r?.n ?? 0) + 1 }));
    if (!first) sfx.cue(sectionIdentity(section).cue);
  }, [section]);

  useEffect(() => {
    if (!run) return undefined;
    const timer = window.setTimeout(() => {
      setRun(null);
      stageRef.current?.classList.remove('is-entering');
    }, GATE_MS);
    return () => window.clearTimeout(timer);
  }, [run]);

  const id = sectionIdentity(run?.key ?? section);
  return (
    <div className={`sg sg-${section}`} style={sectionVars(sectionIdentity(section)) as React.CSSProperties} data-section={section}>
      <div className="sg-stage" ref={stageRef}>{children}</div>
      {run && (
        <div className="sg-veil" key={run.n} aria-hidden="true" style={sectionVars(id) as React.CSSProperties} data-testid="section-gate">
          <span className="sg-bar sg-bar-top" />
          <span className="sg-bar sg-bar-bottom" />
          <span className="sg-iris" />
          <span className="sg-ring" />
          <span className="sg-scan" />
          <span className="sg-title">
            <small dir="ltr">{id.code} · {id.label}</small>
            <strong>{t(id.titleKey)}</strong>
          </span>
        </div>
      )}
    </div>
  );
};

export default SectionGate;
