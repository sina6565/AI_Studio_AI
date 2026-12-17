import React, { useMemo } from 'react';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import AmbientFx from './AmbientFx';
import SectionHero, { type SectionHeroProps } from './SectionHero';
import { cineTheme } from './cineTheme';
import { sectionIdentity, sectionVars, type SectionKey } from './sections';
import '../../../theme/cosmic.css';
import './sections.css';

/**
 * One section of the app as a level: its ambient weather, its level-card
 * hero and its game-menu skin over every MUI control inside. Pages keep
 * their logic; wrapping them here is the restyle.
 */
export interface CinematicSectionProps extends Omit<SectionHeroProps, 'identity'> {
  section: SectionKey;
  children: React.ReactNode;
  /** Wider body for tables and builders. */
  wide?: boolean;
  className?: string;
  testId?: string;
}

export const CinematicSection: React.FC<CinematicSectionProps> = ({ section, children, wide, className, testId, ...hero }) => {
  const outer = useTheme();
  const identity = useMemo(() => sectionIdentity(section), [section]);
  const theme = useMemo(() => cineTheme(outer, identity), [outer, identity]);
  return (
    <main className={`cs cs-${section} ${className ?? ''}`} style={sectionVars(identity) as React.CSSProperties} data-testid={testId ?? `section-${section}`}>
      <AmbientFx identity={identity} />
      <div className="cs-vignette" aria-hidden="true" />
      <div className={`cs-inner ${wide ? 'is-wide' : ''}`}>
        <SectionHero identity={identity} {...hero} />
        <ThemeProvider theme={theme}>
          <div className="cs-body">{children}</div>
        </ThemeProvider>
      </div>
    </main>
  );
};

/** Game-menu panel for non-MUI markup (same bevel and lit edge as the MUI skin). */
export const GamePanel: React.FC<{
  title?: React.ReactNode;
  code?: string;
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'aside';
  labelledBy?: string;
}> = ({ title, code, children, className, as = 'section', labelledBy }) => {
  const Tag = as;
  return (
    <Tag className={`gp ${className ?? ''}`} aria-labelledby={labelledBy}>
      {(title || code) && (
        <div className="gp-head">
          {code && <span className="gp-code" dir="ltr" aria-hidden="true">{code}</span>}
          {title && <h2 className="gp-title" id={labelledBy}>{title}</h2>}
        </div>
      )}
      {children}
    </Tag>
  );
};

export default CinematicSection;
