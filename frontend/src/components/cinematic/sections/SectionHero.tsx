import React from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS } from '../worlds';
import type { SectionIdentity } from './sections';
import StudioStrip from '../../demoV2/DemoStrip';

/**
 * Header of a section page, built like a game's level card: HUD frame
 * brackets, a live sector readout, the colour grade of the section over its
 * art (a world's painted scene, or a generated nebula for app sections), a
 * scan line and the title assembling itself.
 */
export interface SectionHeroProps {
  identity: SectionIdentity;
  title: React.ReactNode;
  lead?: React.ReactNode;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  /** Small stat chips on the readout line (e.g. counts). */
  stats?: { label: string; value: React.ReactNode }[];
  compact?: boolean;
  /** Heading level (pages keep their own outline; default h1). */
  as?: 'h1' | 'h2';
}

export const SectionHero: React.FC<SectionHeroProps> = ({ identity, title, lead, eyebrow, actions, stats, compact, as = 'h1' }) => {
  const { t } = useTranslation();
  const world = identity.world ? WORLDS.find((w) => w.key === identity.key) : undefined;
  const H = as;
  return (
    <header className={`sh ${compact ? 'is-compact' : ''} ${world ? 'has-art' : 'is-nebula'} sh-${identity.key}`} data-testid={`section-hero-${identity.key}`}>
      <div className="sh-art" aria-hidden="true">
        {world ? (
          <picture>
            <source media="(max-aspect-ratio: 4/5)" srcSet={world.sceneTall} />
            <img src={world.scene} alt="" decoding="async" />
          </picture>
        ) : (
          <>
            <picture>
              <source media="(max-aspect-ratio: 4/5)" srcSet="/brand/universe/bg-tall.webp" />
              <img className="sh-bg" src="/brand/universe/bg-wide.webp" alt="" decoding="async" />
            </picture>
            <span className="sh-nebula" />
          </>
        )}
      </div>
      <span className="sh-grade" aria-hidden="true" />
      <span className="sh-lines" aria-hidden="true" />
      <span className="sh-sweep" aria-hidden="true" />
      <span className="sh-corner sh-tl" aria-hidden="true" />
      <span className="sh-corner sh-tr" aria-hidden="true" />
      <span className="sh-corner sh-bl" aria-hidden="true" />
      <span className="sh-corner sh-br" aria-hidden="true" />
      {world && <img className="sh-planet" src={world.planetSmall} alt="" aria-hidden="true" decoding="async" />}
      {!world && (
        <span className={`sh-deco sh-deco-${identity.key}`} aria-hidden="true">
          {(identity.key === 'dashboard' || identity.key === 'plus') && <img src="/brand/hero/core-planet-sm.webp" alt="" decoding="async" />}
          <i /><i /><i />
        </span>
      )}

      <div className="sh-copy">
        <p className="sh-readout">
          <span className="sh-code" dir="ltr">{identity.code} · {identity.label}</span>
          <span className="sh-live" aria-hidden="true"><i />{t('cineUi.online')}</span>
        </p>
        {eyebrow && <p className="sh-eyebrow">{eyebrow}</p>}
        <H className="sh-title">{title}</H>
        {lead && <p className="sh-lead">{lead}</p>}
        {/* Promo v2: prompt pill + the world's building readout (world studios only). */}
        {world && !compact && <StudioStrip section={identity.key} />}
        {stats && stats.length > 0 && (
          <dl className="sh-stats">
            {stats.map((s) => (
              <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>
            ))}
          </dl>
        )}
        {actions && <div className="sh-actions">{actions}</div>}
      </div>
    </header>
  );
};

export default SectionHero;
