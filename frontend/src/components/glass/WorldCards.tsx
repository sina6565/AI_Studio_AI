import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldDef } from '../cinematic/worlds';
import Icon from '../brand/Icons';
import { useTilt } from './hooks';

function WorldCard({ w, index, tilt, onEnter }: { w: WorldDef; index: number; tilt: boolean; onEnter: (w: WorldDef) => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLElement>(null);
  useTilt(ref, tilt, 7);
  const steps = t(`cine.worlds.${w.key}.steps`, { returnObjects: true }) as string[];
  return (
    <article
      ref={ref}
      id={`world-${w.key}`}
      className={`gl-world glass gl-world-${w.key}`}
      style={{ ['--wc' as string]: w.color, ['--wa' as string]: w.accent, ['--i' as string]: index }}
      data-gl-reveal
    >
      <div className="gl-world-art" aria-hidden="true">
        <img className="gl-world-scene" src={w.scene} alt="" loading="lazy" decoding="async" draggable={false} />
        <img className="gl-world-planet" src={w.planetSmall} alt="" loading="lazy" decoding="async" draggable={false} />
      </div>
      <span className="glass-sheen" aria-hidden="true" />
      <div className="gl-world-body">
        <div className="gl-world-meta">
          <span className="gl-world-no" dir="ltr">{String(index + 1).padStart(2, '0')}</span>
          {w.plus && <span className="gl-badge-plus">{t('cine.worlds.plusBadge')}</span>}
        </div>
        <h3>{t(`cine.worlds.${w.key}.title`)}</h3>
        <p>{t(`glass.worlds.items.${w.key}`)}</p>
        <ul className="gl-world-steps" aria-label={t('cine.worlds.stepsLabel', { world: t(`cine.worlds.${w.key}.title`) })}>
          {Array.isArray(steps) && steps.slice(0, 3).map((s) => <li key={s}>{s}</li>)}
        </ul>
        <button type="button" className="gl-world-go" onClick={() => onEnter(w)}>
          <span>{t(`cine.worlds.${w.key}.enter`)}</span>
          <Icon name="chevron" size={15} className="gl-flip" />
        </button>
      </div>
    </article>
  );
}

export function WorldCards({ tilt, onEnter }: { tilt: boolean; onEnter: (w: WorldDef) => void }) {
  return (
    <div className="gl-worlds-grid">
      {WORLDS.map((w, i) => <WorldCard key={w.key} w={w} index={i} tilt={tilt} onEnter={onEnter} />)}
    </div>
  );
}

export default WorldCards;
