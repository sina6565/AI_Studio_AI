import React from 'react';
import { useTranslation } from 'react-i18next';
import { sfx } from '../components/cinematic/fx/sfx';
import { useInView } from '../motion/motion';
import { PRO_SECTIONS, type ProSection } from './sections';
import './pro.css';

/**
 * Seven glowing section cards in the style of the owner's reference mockups: art on top,
 * name + one line, a coloured CTA pill. They rise in one after another (spring stagger) when
 * they scroll into view; hover lifts and lights the edge; a tap plays the section's own
 * orchestral cue and hands the card's art element to `onSelect` (for the planet zoom).
 */
const SectionCards: React.FC<{ onSelect: (s: ProSection, from: HTMLElement | null) => void; compact?: boolean }> = ({ onSelect, compact = false }) => {
  const { t } = useTranslation();
  const [ref, inView] = useInView<HTMLUListElement>();
  return (
    <ul ref={ref} className={`pro-cards m-stagger ${inView ? 'is-in' : ''} ${compact ? 'is-compact' : ''}`} data-testid="pro-section-cards">
      {PRO_SECTIONS.map((s, i) => (
        <li key={s.id} style={{ '--i': i } as React.CSSProperties}>
          <button
            type="button"
            className="pro-card m-lift m-press"
            style={{ '--sc': s.color, '--sg': s.glow } as React.CSSProperties}
            onPointerEnter={() => sfx.cue('ui-hover')}
            onClick={(e) => {
              sfx.section(s.id);
              onSelect(s, e.currentTarget.querySelector('img'));
            }}
            data-testid={`pro-card-${s.id}`}
          >
            <span className="pro-card-art"><img src={s.art} alt="" loading="lazy" decoding="async" width={320} height={320} /></span>
            <span className="pro-card-shine" aria-hidden="true" />
            <span className="pro-card-copy">
              <span className="pro-card-name">{t(`pro.sections.${s.id}.name`)}</span>
              <span className="pro-card-sub">{t(`pro.sections.${s.id}.sub`)}</span>
              <span className="pro-card-cta">{t(`pro.sections.${s.id}.cta`)} <span aria-hidden="true" className="pro-arrow">→</span></span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};

export default SectionCards;
