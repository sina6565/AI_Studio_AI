import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldKey } from '../cinematic/worlds';
import '../../theme/cosmic.css';
import './worldStudio.css';

/** A world page: Sina's painted world art as the banner, then the tools. */
export const WorldStudioLayout: React.FC<{
  world: WorldKey;
  children: React.ReactNode;
  aside?: React.ReactNode;
}> = ({ world, children, aside }) => {
  const { t } = useTranslation();
  const def = WORLDS.find((w) => w.key === world);
  const style = { '--wc': def?.color, '--wa': def?.accent } as React.CSSProperties;
  return (
    <main className={`ws ws-${world}`} style={style} data-testid={`world-studio-${world}`}>
      <header className="ws-hero">
        {def && (
          <picture className="ws-hero-art" aria-hidden="true">
            <source media="(max-aspect-ratio: 4/5)" srcSet={def.sceneTall} />
            <img src={def.scene} alt="" decoding="async" />
          </picture>
        )}
        <div className="ws-hero-shade" aria-hidden="true" />
        <div className="ws-hero-copy">
          <p className="sx-eyebrow">{t('worldStudio.common.eyebrow')}</p>
          <h1 className="sx-display">{t(`worldStudio.${world}.title`)}</h1>
          <p className="ws-lead">{t(`worldStudio.${world}.lead`)}</p>
        </div>
        {def && <img className="ws-hero-planet" src={def.planetSmall} alt="" aria-hidden="true" decoding="async" />}
      </header>
      <div className={`ws-body ${aside ? 'has-aside' : ''}`}>
        <div className="ws-main">{children}</div>
        {aside && <aside className="ws-aside">{aside}</aside>}
      </div>
    </main>
  );
};

/** Honest state when the capability needs a model this server does not host yet. */
export const ProviderNeeded: React.FC<{
  capability: 'video' | 'voice' | 'rig' | 'gpu3d' | 'image';
  detail?: string;
  onRetry?: () => void;
}> = ({ capability, detail, onRetry }) => {
  const { t } = useTranslation();
  return (
    <section className="ws-provider sx-glass" role="status" data-testid={`provider-needed-${capability}`}>
      <span className="ws-provider-icon" aria-hidden="true">◈</span>
      <div>
        <h3>{t(`worldStudio.provider.${capability}.title`)}</h3>
        <p>{t(`worldStudio.provider.${capability}.body`)}</p>
        <p className="sx-muted sx-small">{t('worldStudio.provider.honest')}</p>
        {detail && <p className="ws-provider-detail" dir="auto">{detail}</p>}
        {onRetry && (
          <button type="button" className="sx-btn sx-btn-sm sx-btn-outline-gold" onClick={onRetry}>{t('worldStudio.provider.retry')}</button>
        )}
      </div>
    </section>
  );
};

/** One labelled step block inside a world page. */
export const StudioPanel: React.FC<{ step?: number; title: string; children: React.ReactNode; id?: string }> = ({ step, title, children, id }) => {
  const { i18n } = useTranslation();
  const num = (n: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);
  return (
    <section className="ws-panel sx-glass" aria-labelledby={id}>
      <h2 id={id} className="ws-panel-title">
        {step !== undefined && <span className="ws-step-orb" aria-hidden="true">{num(step)}</span>}
        {title}
      </h2>
      {children}
    </section>
  );
};

/** A row of selectable chips (single choice). */
export function ChoiceChips<T extends string>({ value, options, onChange, label, render }: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  label: string;
  render: (v: T) => string;
}) {
  return (
    <div className="ws-chips" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          className={`sx-chip ws-chip ${value === o ? 'is-on' : ''}`}
          onClick={() => onChange(o)}
        >
          {render(o)}
        </button>
      ))}
    </div>
  );
}

export const JobStatusLine: React.FC<{ status: string | null; busy: boolean }> = ({ status, busy }) => {
  const { t } = useTranslation();
  if (!busy || !status) return null;
  return (
    <p className="ws-status" role="status" aria-live="polite">
      <span className="sx-spinner" aria-hidden="true" />
      {t(`job.${status}`, { defaultValue: t('worldStudio.common.working') })}
    </p>
  );
};

export const OtherWorlds: React.FC<{ current: WorldKey }> = ({ current }) => {
  const { t } = useTranslation();
  return (
    <nav className="ws-other sx-glass" aria-label={t('worldStudio.common.otherWorlds')}>
      <p className="sx-label">{t('worldStudio.common.otherWorlds')}</p>
      <ul>
        {WORLDS.filter((w) => w.key !== current).map((w) => (
          <li key={w.key}>
            <Link to={w.route} style={{ '--wc': w.color } as React.CSSProperties}>
              <img src={w.planetSmall} alt="" aria-hidden="true" width={36} height={36} loading="lazy" />
              <span>{t(`shell.worlds.${w.key}.name`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};
