import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Job } from '../../types';
import { WEBSITE_STEPS, percentOf, stageKey, stepIndex } from '../jobs/jobStages';
import { BUILDER_STEPS, BuilderStep, Device, DEVICE_WIDTH, SectionKind, ThemeOption } from './builderModel';

/** Six-step WEB world stepper. Steps up to `reached` are clickable. */
export const BuilderStepper: React.FC<{ current: BuilderStep; reached: number; onGo: (step: BuilderStep) => void }> = ({ current, reached, onGo }) => {
  const { t } = useTranslation();
  const currentIndex = BUILDER_STEPS.indexOf(current);
  const list = useRef<HTMLOListElement>(null);
  // On narrow screens the stepper scrolls sideways: keep the current step in view.
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-current="step"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [currentIndex]);
  return (
    <ol className="wb-stepper" aria-label={t('builder.stepsLabel')} ref={list}>
      {BUILDER_STEPS.map((step, index) => {
        const state = index === currentIndex ? 'is-current' : index < currentIndex ? 'is-done' : '';
        const enabled = index <= reached;
        return (
          <li key={step} className={`wb-step ${state}`}>
            <button type="button" onClick={() => enabled && onGo(step)} disabled={!enabled} aria-current={index === currentIndex ? 'step' : undefined} data-testid={`step-${step}`}>
              <span className="wb-step-num">{index < currentIndex ? '✓' : index + 1}</span>
              <span className="wb-step-label">{t(`builder.steps.${step}`)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
};

/** Low-fi wireframe of the chosen home sections ("sketch"). */
export const SketchPreview: React.FC<{ sections: SectionKind[]; pages: string[]; theme?: ThemeOption }> = ({ sections, pages, theme }) => {
  const { t } = useTranslation();
  const style = theme ? ({ '--sk-primary': theme.palette.primary, '--sk-accent': theme.palette.accent, '--sk-bg': theme.palette.background, '--sk-surface': theme.palette.surface, '--sk-text': theme.palette.text } as React.CSSProperties) : undefined;
  return (
    <div className="wb-sketch" style={style} aria-label={t('builder.plan.sketchLabel')} role="img">
      <div className="wb-sk-nav">
        <span className="wb-sk-logo" />
        <span className="wb-sk-links">
          <i>{t('builder.plan.home')}</i>
          {pages.slice(0, 4).map((page) => <i key={page}>{t(`builder.pageIdeas.${page}`, { defaultValue: page })}</i>)}
        </span>
      </div>
      {sections.map((kind, index) => (
        <div key={`${kind}-${index}`} className={`wb-sk-block is-${kind}`}>
          <span className="wb-sk-tag">{t(`builder.sections.${kind}.name`)}</span>
          <span className="wb-sk-shape" aria-hidden="true">
            {kind === 'hero' && (<><b className="w70" /><b className="w50" /><b className="btn" /><em className="img" /></>)}
            {['features', 'services', 'pricing', 'testimonials', 'team', 'blog', 'stats', 'menu'].includes(kind) && (<><em /><em /><em /></>)}
            {kind === 'gallery' && (<><em /><em /><em /><em /><em /><em /></>)}
            {['about', 'contact'].includes(kind) && (<><b className="w60" /><b className="w40" /><em className="img" /></>)}
            {['faq', 'steps', 'content'].includes(kind) && (<><b className="w90" /><b className="w80" /><b className="w70" /></>)}
            {kind === 'cta' && (<><b className="w50 center" /><b className="btn center" /></>)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const ThemeCard: React.FC<{ theme: ThemeOption; selected: boolean; onSelect: () => void }> = ({ theme, selected, onSelect }) => {
  const { t } = useTranslation();
  const p = theme.palette;
  return (
    <button type="button" className={`wb-theme ${selected ? 'is-on' : ''}`} onClick={onSelect} aria-pressed={selected} data-testid={`theme-${theme.id}`}>
      <span className="wb-theme-preview" style={{ background: p.background, color: p.text }} aria-hidden="true">
        <span className="wb-theme-bar" style={{ background: p.surface }}><i style={{ background: p.primary }} /></span>
        <span className="wb-theme-title" style={{ background: `linear-gradient(90deg, ${p.text}, ${p.primary})` }} />
        <span className="wb-theme-line" style={{ background: p.text, opacity: 0.35 }} />
        <span className="wb-theme-btns"><i style={{ background: p.primary }} /><i style={{ borderColor: p.accent }} /></span>
        <span className="wb-theme-cards"><i style={{ background: p.surface }} /><i style={{ background: p.surface }} /><i style={{ background: p.surface }} /></span>
      </span>
      <span className="wb-theme-name">{t(`builder.themes.${theme.id}.name`, { defaultValue: theme.id })}</span>
      <span className="wb-theme-mood">{t(`builder.themes.${theme.id}.mood`, { defaultValue: '' })}</span>
      <span className="wb-swatches" aria-hidden="true">{Object.values(p).map((c) => <i key={c} style={{ background: c }} />)}</span>
    </button>
  );
};

/** Live build stages for a website job (the six-stage timeline + progress). */
export const BuildTimeline: React.FC<{ job: Pick<Job, 'status' | 'progress'> | null; queuedLabel?: boolean }> = ({ job }) => {
  const { t } = useTranslation();
  const index = job ? stepIndex(job) : 0;
  const done = job?.status === 'completed';
  const failed = job?.status === 'failed' || job?.status === 'cancelled';
  const details = job?.progress?.details || {};
  return (
    <div className={`wb-timeline ${failed ? 'is-failed' : ''}`} data-testid="build-timeline">
      <ol>
        {WEBSITE_STEPS.map((step, i) => (
          <li key={step} className={done || i < index ? 'is-done' : i === index && !failed ? 'is-current' : ''}>
            <span className="wb-tl-dot">{done || i < index ? '✓' : i === index && !failed ? <span className="sx-spinner" /> : ''}</span>
            <span>{t(`builder.timeline.${step}`)}</span>
          </li>
        ))}
      </ol>
      {job && (
        <>
          <div className="sx-progress" aria-hidden="true"><span style={{ inlineSize: `${percentOf(job)}%` }} /></div>
          <p className="wb-tl-stage" aria-live="polite">
            {t(stageKey(job), { defaultValue: t('stages.processing') })}
            {job.progress?.stage === 'generating_page' && details.total ? ` (${details.index}/${details.total})` : ''}
            {job.progress?.stage === 'repairing' && details.iteration ? ` (${details.iteration}/${details.maxRepairs ?? 3})` : ''}
          </p>
        </>
      )}
    </div>
  );
};

export const DeviceToggle: React.FC<{ device: Device; onChange: (device: Device) => void }> = ({ device, onChange }) => {
  const { t } = useTranslation();
  const icons: Record<Device, React.ReactNode> = {
    desktop: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>,
    tablet: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M11 18h2" /></svg>,
    phone: <svg className="sx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>,
  };
  return (
    <div className="sx-tabs wb-devices" role="tablist" aria-label={t('builder.preview.devices')}>
      {(Object.keys(DEVICE_WIDTH) as Device[]).map((d) => (
        <button key={d} type="button" role="tab" className="sx-tab" aria-selected={device === d} onClick={() => onChange(d)} data-testid={`device-${d}`}>
          {icons[d]}<span>{t(`builder.preview.${d}`)}</span>
        </button>
      ))}
    </div>
  );
};

export const DeviceFrame: React.FC<{ device: Device; src: string; title: string }> = ({ device, src, title }) => {
  const width = DEVICE_WIDTH[device];
  return (
    <div className={`wb-frame-stage is-${device}`}>
      <div className="wb-frame" style={width ? { maxWidth: width } : undefined}>
        <div className="wb-frame-bar" aria-hidden="true"><i /><i /><i /></div>
        <iframe title={title} src={src} sandbox="allow-scripts allow-forms allow-popups" referrerPolicy="no-referrer" data-testid="preview-frame" />
      </div>
    </div>
  );
};
