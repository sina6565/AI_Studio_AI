import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { notifyCreditsChanged } from '../services/credits';
import type { Job } from '../types';
import {
  BUILDER_STEPS, BuilderDraft, BuilderStep, Device, FontStyle, PAGE_IDEAS, SECTION_KINDS, SITE_TYPES, SitePlanView, ThemeOption,
  LOCAL_THEMES, buildJobInput, locationFromInputs, parseOsmPoint, diffTexts, editableTexts, initialDraft, moveSection, promptError, readPlan, toggleSection,
  togglePage, withSiteType, zipName,
} from '../components/website/builderModel';
import { BuildTimeline, BuilderStepper, DeviceFrame, DeviceToggle, SketchPreview, ThemeCard } from '../components/website/BuilderParts';
import '../theme/cosmic.css';
import CinematicSection from '../components/cinematic/sections/CinematicSection';
import './WebsiteBuilder.css';

const POLL_INTERVAL_MS = 2000;
const POLL_DEADLINE_MS = 25 * 60 * 1000;
const FONT_CHOICES: Array<FontStyle | 'theme'> = ['theme', 'sans', 'serif', 'rounded', 'mono'];

interface BuiltSite {
  jobId: string;
  plan: SitePlanView | null;
  previewUrl: string;
  files: number;
  iterations: number;
  provider?: string;
  llmCalls?: number;
  fallbackHtml?: string;
  qa?: QaReportView | null;
}

interface QaReportView {
  passed: boolean;
  score: number;
  findings: Array<{ rule: string; severity: 'error' | 'warn'; message: string; file?: string }>;
}

type EditTab = 'section' | 'text' | 'free';

function decodeHtmlDataUrl(value?: string): string {
  const prefix = 'data:text/html;charset=utf-8;base64,';
  if (!value || !value.startsWith(prefix)) return '';
  try {
    const bytes = Uint8Array.from(window.atob(value.slice(prefix.length)), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

/** WEB world: the step-by-step website builder. */
const WebsiteBuilder: React.FC = () => {
  const { t, i18n } = useTranslation();
  const uiLanguage: 'en' | 'fa' = i18n.language.startsWith('fa') ? 'fa' : 'en';
  const [searchParams, setSearchParams] = useSearchParams();
  const [step, setStep] = useState<BuilderStep>('idea');
  const [reached, setReached] = useState(0);
  const [draft, setDraft] = useState<BuilderDraft>(() => initialDraft(searchParams.get('prompt') || '', uiLanguage));
  const [themes, setThemes] = useState<ThemeOption[]>(LOCAL_THEMES);
  const [dirBatch, setDirBatch] = useState(0);
  const [dirThemes, setDirThemes] = useState<string[]>([]);
  const [locationAddress, setLocationAddress] = useState('');
  const [locationOsm, setLocationOsm] = useState('');
  const [customPage, setCustomPage] = useState('');
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState<'' | 'build' | 'edit' | 'load'>('');
  const [error, setError] = useState('');
  const [refundNote, setRefundNote] = useState(false);
  const [site, setSite] = useState<BuiltSite | null>(null);
  const [device, setDevice] = useState<Device>('desktop');
  const [editTab, setEditTab] = useState<EditTab>('section');
  const [focusPage, setFocusPage] = useState('');
  const [focusSection, setFocusSection] = useState('');
  const [sectionNote, setSectionNote] = useState('');
  const [freeInstruction, setFreeInstruction] = useState('');
  const [textValues, setTextValues] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [share, setShare] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const alive = useRef(true);

  useEffect(() => () => { alive.current = false; }, []);

  const go = useCallback((next: BuilderStep) => {
    setStep(next);
    setReached((r) => Math.max(r, BUILDER_STEPS.indexOf(next)));
    setError('');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  }, []);

  // Themes from the backend when reachable (falls back to the local copy).
  useEffect(() => {
    apiClient.getWebsiteOptions?.()
      .then((res) => { if (alive.current && res.success && res.data?.themes?.length) setThemes(res.data.themes as ThemeOption[]); })
      .catch(() => undefined);
  }, []);

  // Suggested design directions for the chosen site type (free, no credits).
  useEffect(() => {
    let live = true;
    apiClient.getWebsiteDirections?.(draft.siteType, dirBatch)
      .then((res) => { if (live && res.success && res.data?.directions) setDirThemes(res.data.directions.map((d) => d.theme)); })
      .catch(() => { if (live) setDirThemes([]); });
    return () => { live = false; };
  }, [draft.siteType, dirBatch]);

  const selectedTheme = useMemo(() => themes.find((th) => th.id === draft.theme) || themes[0], [themes, draft.theme]);
  const texts = useMemo(() => editableTexts(site?.plan), [site?.plan]);

  const loadSite = useCallback(async (jobId: string, known?: Job) => {
    let current = known;
    if (!current) {
      const res = await apiClient.getJobStatus(jobId);
      if (!res.success || !res.data) throw new Error(t('builder.errors.notFound'));
      current = res.data;
    }
    const metadata = current.result?.metadata || current.output?.metadata || {};
    if (current.status !== 'completed') throw new Error(t('builder.errors.notReady'));
    if (metadata.engine === 'website-builder-v2') {
      const preview = await apiClient.getWebsitePreviewUrl(jobId);
      if (!preview.success || !preview.data?.url) throw new Error(t('builder.errors.preview'));
      const plan = readPlan(metadata);
      setSite({
        jobId, plan, previewUrl: preview.data.url,
        files: metadata.artifacts?.fileCount || 0,
        iterations: metadata.build?.iterations || 1,
        provider: metadata.provider, llmCalls: metadata.llmCalls,
        qa: metadata.qa && Array.isArray(metadata.qa.findings) ? metadata.qa : null,
      });
      setTextValues({});
      setFocusPage(plan?.pages?.[0]?.id || '');
      setFocusSection(plan?.pages?.[0]?.sections?.[0]?.id || '');
    } else {
      const html = String(metadata.html || decodeHtmlDataUrl(current.result?.contentUrl || current.output?.url) || '');
      if (!html.startsWith('<!doctype html>')) throw new Error(t('builder.errors.noArtifact'));
      setSite({ jobId, plan: null, previewUrl: '', files: 1, iterations: 1, fallbackHtml: html });
      setNotice(t('builder.preview.fallback'));
    }
    setShare(null);
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set('job', jobId); next.delete('prompt'); return next; }, { replace: true });
    go('preview');
    setReached(BUILDER_STEPS.length - 1);
  }, [go, setSearchParams, t]);

  // Open an existing site from ?job= (dashboard "Ready" links).
  useEffect(() => {
    const jobId = searchParams.get('job');
    if (!jobId || site) return;
    setBusy('load');
    loadSite(jobId).catch((err) => setError(err instanceof Error ? err.message : t('builder.errors.generic'))).finally(() => setBusy(''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const poll = async (jobId: string): Promise<Job> => {
    const deadline = Date.now() + POLL_DEADLINE_MS;
    let first = true;
    while (Date.now() < deadline && alive.current) {
      if (!first) await new Promise((r) => window.setTimeout(r, POLL_INTERVAL_MS));
      first = false;
      const res = await apiClient.getJobStatus(jobId);
      const current = res.data;
      if (!res.success || !current) throw new Error(res.error?.message || t('builder.errors.generic'));
      setJob(current);
      if (current.status === 'completed') return current;
      if (current.status === 'failed' || current.status === 'cancelled') {
        setRefundNote(true);
        throw new Error(current.error?.message || t('builder.errors.generic'));
      }
    }
    throw new Error(t('builder.errors.timeout'));
  };

  const run = async (kind: 'build' | 'edit', create: () => Promise<{ success: boolean; data?: { jobId: string }; error?: { message: string } }>) => {
    setBusy(kind);
    setError('');
    setNotice('');
    setRefundNote(false);
    setJob({ id: '', type: 'website_build', status: 'queued', priority: 'normal', input: {}, createdAt: '', updatedAt: '' });
    try {
      const created = await create();
      const jobId = created.data?.jobId;
      if (!created.success || !jobId) throw new Error(created.error?.message || t('builder.errors.generic'));
      const done = await poll(jobId);
      await loadSite(jobId, { ...done, id: done.id || jobId });
      if (kind === 'edit') setNotice(t('builder.edit.applied'));
      return true;
    } catch (err) {
      const status = (err as { response?: { status?: number; data?: { error?: { message?: string; code?: string } } } })?.response;
      if (status?.status === 402) setError(t('builder.errors.credits'));
      else setError(status?.data?.error?.message || (err instanceof Error ? err.message : t('builder.errors.generic')));
      return false;
    } finally {
      notifyCreditsChanged();
      if (alive.current) setBusy('');
    }
  };

  const generate = () => {
    if (promptError(draft.prompt)) { setError(t('builder.idea.tooShort')); go('idea'); return; }
    void run('build', () => apiClient.createWebsiteV2Job(buildJobInput(draft)));
  };

  const regenerateSection = () => {
    if (!site || !focusPage) return;
    const page = site.plan?.pages.find((p) => p.id === focusPage);
    const section = page?.sections.find((s) => s.id === focusSection);
    const instruction = sectionNote.trim().length >= 3
      ? sectionNote.trim()
      : t('builder.edit.defaultRegenerate', { section: section?.heading || focusSection || page?.title || '' });
    void run('edit', () => apiClient.editWebsite(site.jobId, { instruction, focus: { pageId: focusPage, ...(focusSection ? { sectionId: focusSection } : {}) } }))
      .then((ok) => ok && setSectionNote(''));
  };

  const applyTexts = () => {
    if (!site) return;
    const edits = diffTexts(texts, textValues);
    if (!edits.length) { setNotice(t('builder.edit.noTextChanges')); return; }
    void run('edit', () => apiClient.editWebsite(site.jobId, { textEdits: edits }));
  };

  const applyFree = () => {
    if (!site || freeInstruction.trim().length < 3) return;
    void run('edit', () => apiClient.editWebsite(site.jobId, { instruction: freeInstruction.trim() })).then((ok) => ok && setFreeInstruction(''));
  };

  const download = async () => {
    if (!site) return;
    try {
      const blob = await apiClient.downloadWebsiteSource(site.jobId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = zipName(site.plan?.siteName);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(t('builder.errors.download'));
    }
  };

  const createShare = async () => {
    if (!site) return;
    try {
      const res = await apiClient.shareWebsite(site.jobId);
      if (!res.success || !res.data) throw new Error('share');
      const absolute = /^https?:/i.test(res.data.url) ? res.data.url : window.location.origin + res.data.url;
      setShare({ url: absolute, expiresAt: res.data.expiresAt });
    } catch {
      setError(t('builder.errors.share'));
    }
  };

  const copyShare = async () => {
    if (!share) return;
    try { await navigator.clipboard.writeText(share.url); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); }
  };

  const startOver = () => {
    setSite(null);
    setJob(null);
    setShare(null);
    setDraft(initialDraft('', uiLanguage));
    setReached(0);
    setSearchParams({}, { replace: true });
    go('idea');
  };

  const examples = t('builder.idea.examples', { returnObjects: true }) as unknown as string[];
  const dateFmt = (iso: string) => new Intl.DateTimeFormat(uiLanguage === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }).format(new Date(iso));
  const building = busy === 'build';
  const editing = busy === 'edit';
  const currentPage = site?.plan?.pages.find((p) => p.id === focusPage);

  return (
    <CinematicSection section="web" wide className="wb-cine" testId="world-studio-web" eyebrow={t('builder.eyebrow')} title={t('builder.title')} lead={t('builder.subtitle')}>
    <div className="wb">

      <BuilderStepper current={step} reached={site ? BUILDER_STEPS.length - 1 : Math.min(reached, building ? 3 : reached)} onGo={(s) => !building && !editing && go(s)} />

      {error && <div className="sx-alert wb-alert" role="alert" data-testid="builder-error">{error}{refundNote && <span className="wb-refund"> {t('builder.errors.refunded')}</span>}</div>}
      {notice && !error && <div className="sx-alert is-success wb-alert" role="status">{notice}</div>}
      {busy === 'load' && <div className="sx-alert is-info wb-alert">{t('builder.loading')}</div>}

      {step === 'idea' && (
        <section className="wb-panel sx-glass sx-neon" aria-labelledby="wb-idea">
          <h2 id="wb-idea" className="wb-h2">{t('builder.idea.title')}</h2>
          <p className="sx-muted">{t('builder.idea.lead')}</p>
          <label className="sx-field">
            <span className="sx-label">{t('builder.idea.promptLabel')}</span>
            <span className="sx-input-wrap wb-textarea-wrap">
              <textarea className="sx-input sx-textarea" value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
                placeholder={t('builder.idea.placeholder')} maxLength={4000} dir="auto" rows={4} data-testid="builder-prompt" />
            </span>
          </label>
          <div className="wb-examples">
            {Array.isArray(examples) && examples.map((example) => (
              <button key={example} type="button" className="sx-chip" onClick={() => setDraft({ ...draft, prompt: example })}>✦ {example}</button>
            ))}
          </div>
          <div className="wb-row">
            <div className="sx-field">
              <span className="sx-label">{t('builder.idea.siteType')}</span>
              <div className="wb-chips">
                {SITE_TYPES.map((type) => (
                  <button key={type} type="button" className={`sx-chip ${draft.siteType === type ? 'is-on' : ''}`} aria-pressed={draft.siteType === type}
                    onClick={() => setDraft(withSiteType(draft, type))} data-testid={`type-${type}`}>{t(`builder.siteTypes.${type}`)}</button>
                ))}
              </div>
            </div>
            <div className="sx-field">
              <span className="sx-label">{t('builder.idea.language')}</span>
              <div className="sx-tabs wb-lang" role="radiogroup" aria-label={t('builder.idea.language')}>
                {(['auto', 'en', 'fa'] as const).map((lang) => (
                  <button key={lang} type="button" role="radio" className="sx-tab" aria-checked={draft.language === lang} aria-selected={draft.language === lang}
                    onClick={() => setDraft({ ...draft, language: lang })}>{t(`builder.languages.${lang === 'en' ? 'english' : lang === 'fa' ? 'persian' : 'auto'}`)}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="wb-actions">
            <button type="button" className="sx-btn sx-btn-gold" data-testid="next-plan"
              onClick={() => (promptError(draft.prompt) ? setError(t('builder.idea.tooShort')) : go('plan'))}>
              {t('builder.next')} <span className="sx-flip" aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}

      {step === 'plan' && (
        <section className="wb-panel wb-split sx-glass sx-neon" aria-labelledby="wb-plan">
          <div className="wb-split-main">
            <h2 id="wb-plan" className="wb-h2">{t('builder.plan.title')}</h2>
            <p className="sx-muted">{t('builder.plan.lead')}</p>
            <span className="sx-label">{t('builder.plan.order')}</span>
            <ol className="wb-order" data-testid="section-order">
              {draft.sections.map((kind, index) => (
                <li key={`${kind}-${index}`} className="wb-order-item">
                  <span className="wb-order-num">{index + 1}</span>
                  <span className="wb-order-name">{t(`builder.sections.${kind}.name`)}<small className="sx-muted">{t(`builder.sections.${kind}.desc`)}</small></span>
                  <span className="wb-order-tools">
                    <button type="button" className="sx-icon-btn" onClick={() => setDraft({ ...draft, sections: moveSection(draft.sections, index, -1) })} disabled={index === 0} aria-label={t('builder.plan.moveUp')}>↑</button>
                    <button type="button" className="sx-icon-btn" onClick={() => setDraft({ ...draft, sections: moveSection(draft.sections, index, 1) })} disabled={index === draft.sections.length - 1} aria-label={t('builder.plan.moveDown')}>↓</button>
                    <button type="button" className="sx-icon-btn" onClick={() => setDraft({ ...draft, sections: toggleSection(draft.sections, kind) })} disabled={draft.sections.length <= 1} aria-label={t('builder.plan.remove')}>✕</button>
                  </span>
                </li>
              ))}
            </ol>
            <span className="sx-label">{t('builder.plan.add')}</span>
            <div className="wb-chips">
              {SECTION_KINDS.filter((k) => !draft.sections.includes(k)).map((kind) => (
                <button key={kind} type="button" className="sx-chip" onClick={() => setDraft({ ...draft, sections: toggleSection(draft.sections, kind) })} data-testid={`add-${kind}`}>
                  + {t(`builder.sections.${kind}.name`)}
                </button>
              ))}
            </div>
            <span className="sx-label">{t('builder.plan.pages')}</span>
            <div className="wb-chips">
              {Array.from(new Set([...PAGE_IDEAS, ...draft.pages])).map((page) => (
                <button key={page} type="button" className={`sx-chip ${draft.pages.includes(page) ? 'is-on' : ''}`} aria-pressed={draft.pages.includes(page)}
                  onClick={() => setDraft({ ...draft, pages: togglePage(draft.pages, page) })}>
                  {t(`builder.pageIdeas.${page}`, { defaultValue: page })}
                </button>
              ))}
            </div>
            <form className="wb-inline-form" onSubmit={(e) => { e.preventDefault(); setDraft({ ...draft, pages: togglePage(draft.pages, customPage) }); setCustomPage(''); }}>
              <span className="sx-input-wrap">
                <input className="sx-input" value={customPage} onChange={(e) => setCustomPage(e.target.value)} placeholder={t('builder.plan.customPage')} maxLength={40} dir="auto" />
              </span>
              <button type="submit" className="sx-btn sx-btn-ghost sx-btn-sm" disabled={!customPage.trim() || draft.pages.length >= 5}>{t('builder.plan.addPage')}</button>
            </form>
            <div className="wb-actions">
              <button type="button" className="sx-btn sx-btn-ghost" onClick={() => go('idea')}>{t('builder.back')}</button>
              <button type="button" className="sx-btn sx-btn-gold" onClick={() => go('design')} data-testid="next-design">{t('builder.next')} <span className="sx-flip" aria-hidden="true">→</span></button>
            </div>
          </div>
          <aside className="wb-split-side">
            <span className="sx-label">{t('builder.plan.sketch')}</span>
            <SketchPreview sections={draft.sections} pages={draft.pages} />
          </aside>
        </section>
      )}

      {step === 'design' && (
        <section className="wb-panel sx-glass sx-neon" aria-labelledby="wb-design">
          <h2 id="wb-design" className="wb-h2">{t('builder.design.title')}</h2>
          <p className="sx-muted">{t('builder.design.lead')}</p>
          {dirThemes.length > 0 && (
            <div className="wb-directions" data-testid="directions">
              <div className="wb-directions-head">
                <span className="sx-label">{t('builder.design.directions')}</span>
                <button type="button" className="sx-btn sx-btn-sm sx-btn-ghost" onClick={() => setDirBatch((b) => b + 1)} data-testid="directions-more">{t('builder.design.anotherBatch')}</button>
              </div>
              <div className="wb-themes">
                {dirThemes.map((id) => themes.find((th) => th.id === id)).filter((th): th is ThemeOption => !!th).map((theme) => (
                  <ThemeCard key={`dir-${theme.id}`} theme={theme} selected={draft.theme === theme.id} onSelect={() => setDraft({ ...draft, theme: theme.id })} />
                ))}
              </div>
              <span className="sx-label">{t('builder.design.allThemes')}</span>
            </div>
          )}
          <div className="wb-themes">
            {themes.map((theme) => (
              <ThemeCard key={theme.id} theme={theme} selected={draft.theme === theme.id} onSelect={() => setDraft({ ...draft, theme: theme.id })} />
            ))}
          </div>
          <div className="sx-field">
            <span className="sx-label">{t('builder.design.font')}</span>
            <div className="wb-chips">
              {FONT_CHOICES.map((font) => (
                <button key={font} type="button" className={`sx-chip wb-font-${font} ${draft.fontStyle === font ? 'is-on' : ''}`} aria-pressed={draft.fontStyle === font}
                  onClick={() => setDraft({ ...draft, fontStyle: font })}>{t(`builder.fonts.${font}`)}</button>
              ))}
            </div>
          </div>
          <div className="sx-field">
            <span className="sx-label">{t('builder.design.location')}</span>
            <p className="sx-muted">{t('builder.design.locationLead')}</p>
            <span className="sx-input-wrap"><input className="sx-input" dir="auto" maxLength={160} value={locationAddress} placeholder={t('builder.design.locationAddress')}
              aria-label={t('builder.design.locationAddress')} data-testid="location-address"
              onChange={(e) => { setLocationAddress(e.target.value); setDraft({ ...draft, location: locationFromInputs(e.target.value, locationOsm) }); }} /></span>
            <span className="sx-input-wrap"><input className="sx-input" dir="ltr" maxLength={300} value={locationOsm} placeholder={t('builder.design.locationOsm')}
              aria-label={t('builder.design.locationOsm')} data-testid="location-osm"
              onChange={(e) => { setLocationOsm(e.target.value); setDraft({ ...draft, location: locationFromInputs(locationAddress, e.target.value) }); }} /></span>
            {locationOsm.trim() && !parseOsmPoint(locationOsm) ? <span className="sx-muted" role="status">{t('builder.design.locationInvalid')}</span> : null}
          </div>
          <div className="wb-actions">
            <button type="button" className="sx-btn sx-btn-ghost" onClick={() => go('plan')}>{t('builder.back')}</button>
            <button type="button" className="sx-btn sx-btn-gold" onClick={() => go('build')} data-testid="next-build">{t('builder.next')} <span className="sx-flip" aria-hidden="true">→</span></button>
          </div>
        </section>
      )}

      {step === 'build' && (
        <section className="wb-panel wb-split sx-glass sx-neon" aria-labelledby="wb-build">
          <div className="wb-split-main">
            <h2 id="wb-build" className="wb-h2">{t('builder.build.title')}</h2>
            <p className="sx-muted">{t('builder.build.lead')}</p>
            <dl className="wb-summary">
              <div><dt>{t('builder.build.idea')}</dt><dd dir="auto">{draft.prompt}</dd></div>
              <div><dt>{t('builder.idea.siteType')}</dt><dd>{t(`builder.siteTypes.${draft.siteType}`)}</dd></div>
              <div><dt>{t('builder.build.sections')}</dt><dd>{draft.sections.map((k) => t(`builder.sections.${k}.name`)).join(' · ')}</dd></div>
              <div><dt>{t('builder.build.pages')}</dt><dd>{[t('builder.plan.home'), ...draft.pages.map((p) => t(`builder.pageIdeas.${p}`, { defaultValue: p }))].join(' · ')}</dd></div>
              <div><dt>{t('builder.build.theme')}</dt><dd>{t(`builder.themes.${draft.theme}.name`, { defaultValue: draft.theme })}</dd></div>
            </dl>
            {!building && (
              <div className="wb-actions">
                <button type="button" className="sx-btn sx-btn-ghost" onClick={() => go('design')}>{t('builder.back')}</button>
                <button data-guest-action type="button" className="sx-btn sx-btn-gold" onClick={generate} data-testid="generate">✦ {error ? t('builder.build.retry') : t('builder.build.generate')}</button>
              </div>
            )}
            <p className="sx-muted wb-small">{t('builder.build.creditsNote')}</p>
          </div>
          <aside className="wb-split-side">
            {building || job ? <BuildTimeline job={job} /> : <SketchPreview sections={draft.sections} pages={draft.pages} theme={selectedTheme} />}
          </aside>
        </section>
      )}

      {step === 'preview' && site && (
        <section className="wb-preview" aria-labelledby="wb-preview">
          <div className="wb-preview-bar sx-glass">
            <h2 id="wb-preview" className="wb-h2">{site.plan?.siteName || t('builder.preview.title')}</h2>
            {site.previewUrl && <DeviceToggle device={device} onChange={setDevice} />}
            <div className="wb-preview-actions">
              {site.previewUrl && <a className="sx-btn sx-btn-sm sx-btn-ghost" href={site.previewUrl} target="_blank" rel="noopener noreferrer">{t('builder.preview.open')}</a>}
              <button type="button" className="sx-btn sx-btn-sm sx-btn-gold" onClick={() => go('publish')} data-testid="next-publish">{t('builder.preview.toPublish')}</button>
            </div>
          </div>
          <div className="wb-preview-grid">
            <div className="wb-preview-main">
              {site.previewUrl
                ? <DeviceFrame device={device} src={site.previewUrl} title={t('builder.preview.frameTitle')} />
                : <div className="wb-frame-stage"><div className="wb-frame"><iframe title={t('builder.preview.frameTitle')} srcDoc={site.fallbackHtml} sandbox="" /></div></div>}
            </div>
            {site.plan && (
              <aside className="wb-edit sx-glass sx-neon" aria-label={t('builder.edit.title')}>
                <h3 className="wb-h3">{t('builder.edit.title')}</h3>
                <div className="sx-tabs" role="tablist">
                  {(['section', 'text', 'free'] as EditTab[]).map((tab) => (
                    <button key={tab} type="button" role="tab" className="sx-tab" aria-selected={editTab === tab} onClick={() => setEditTab(tab)} data-testid={`edit-tab-${tab}`}>
                      {t(`builder.edit.tabs.${tab}`)}
                    </button>
                  ))}
                </div>
                {site.qa && (
                  <div className="wb-qa" data-testid="qa-report">
                    <h4 className="wb-h3">{t('builder.qa.title', { score: site.qa.score })}</h4>
                    {site.qa.findings.length === 0
                      ? <p className="sx-muted wb-small">{t('builder.qa.clean')}</p>
                      : <ul className="wb-small">{site.qa.findings.slice(0, 8).map((f, i) => <li key={`${f.rule}-${i}`} className={`wb-qa-${f.severity}`} dir="auto">{f.message}</li>)}</ul>}
                  </div>
                )}
                {editing && <BuildTimeline job={job} />}
                {!editing && editTab === 'section' && (
                  <div className="wb-edit-body">
                    <label className="sx-field">
                      <span className="sx-label">{t('builder.edit.page')}</span>
                      <span className="sx-input-wrap">
                        <select className="sx-select wb-select" value={focusPage} onChange={(e) => { setFocusPage(e.target.value); setFocusSection(site.plan?.pages.find((p) => p.id === e.target.value)?.sections[0]?.id || ''); }}>
                          {site.plan.pages.map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
                        </select>
                      </span>
                    </label>
                    <label className="sx-field">
                      <span className="sx-label">{t('builder.edit.section')}</span>
                      <span className="sx-input-wrap">
                        <select className="sx-select wb-select" value={focusSection} onChange={(e) => setFocusSection(e.target.value)} data-testid="focus-section">
                          {(currentPage?.sections || []).map((section) => <option key={section.id} value={section.id}>{section.heading}</option>)}
                        </select>
                      </span>
                    </label>
                    <label className="sx-field">
                      <span className="sx-label">{t('builder.edit.note')}</span>
                      <span className="sx-input-wrap">
                        <textarea className="sx-input sx-textarea wb-note" value={sectionNote} onChange={(e) => setSectionNote(e.target.value)} placeholder={t('builder.edit.notePlaceholder')} maxLength={2000} dir="auto" />
                      </span>
                    </label>
                    <button data-guest-action type="button" className="sx-btn sx-btn-gold sx-btn-block" onClick={regenerateSection} data-testid="regenerate">↻ {t('builder.edit.regenerate')}</button>
                  </div>
                )}
                {!editing && editTab === 'text' && (
                  <div className="wb-edit-body">
                    <p className="sx-muted wb-small">{t('builder.edit.textLead')}</p>
                    <div className="wb-texts">
                      {texts.map((entry) => (
                        <label key={entry.id} className={`sx-field wb-text is-${entry.group}`}>
                          <span className="sx-label">{t(`builder.edit.textGroups.${entry.group}`)}</span>
                          <span className="sx-input-wrap">
                            <input className="sx-input" value={textValues[entry.id] ?? entry.text} onChange={(e) => setTextValues({ ...textValues, [entry.id]: e.target.value })} dir="auto" maxLength={300} data-testid={`text-${entry.id}`} />
                          </span>
                        </label>
                      ))}
                    </div>
                    <button data-guest-action type="button" className="sx-btn sx-btn-gold sx-btn-block" onClick={applyTexts} data-testid="apply-texts">✎ {t('builder.edit.applyTexts')}</button>
                  </div>
                )}
                {!editing && editTab === 'free' && (
                  <div className="wb-edit-body">
                    <label className="sx-field">
                      <span className="sx-label">{t('builder.edit.freeLabel')}</span>
                      <span className="sx-input-wrap">
                        <textarea className="sx-input sx-textarea" value={freeInstruction} onChange={(e) => setFreeInstruction(e.target.value)} placeholder={t('builder.edit.freePlaceholder')} maxLength={2000} dir="auto" data-testid="free-instruction" />
                      </span>
                    </label>
                    <button data-guest-action type="button" className="sx-btn sx-btn-gold sx-btn-block" onClick={applyFree} disabled={freeInstruction.trim().length < 3} data-testid="apply-free">✦ {t('builder.edit.applyFree')}</button>
                  </div>
                )}
              </aside>
            )}
          </div>
        </section>
      )}

      {step === 'publish' && site && (
        <section className="wb-panel sx-glass sx-neon" aria-labelledby="wb-publish">
          <h2 id="wb-publish" className="wb-h2">{t('builder.publish.title')}</h2>
          <p className="sx-muted">{t('builder.publish.lead')}</p>
          <div className="wb-publish-grid">
            <div className="wb-publish-card">
              <h3 className="wb-h3">{t('builder.publish.exportTitle')}</h3>
              <p className="sx-muted wb-small">{t('builder.publish.exportLead')}</p>
              <button data-guest-action type="button" className="sx-btn sx-btn-gold" onClick={() => void download()} disabled={!site.previewUrl} data-testid="download-zip">⬇ {t('builder.publish.download')}</button>
            </div>
            <div className="wb-publish-card">
              <h3 className="wb-h3">{t('builder.publish.shareTitle')}</h3>
              <p className="sx-muted wb-small">{t('builder.publish.shareLead')}</p>
              {!share ? (
                <button data-guest-action type="button" className="sx-btn sx-btn-outline-gold" onClick={() => void createShare()} disabled={!site.previewUrl} data-testid="create-share">🔗 {t('builder.publish.createLink')}</button>
              ) : (
                <div className="wb-share">
                  <span className="sx-input-wrap"><input className="sx-input" readOnly value={share.url} dir="ltr" data-testid="share-url" onFocus={(e) => e.currentTarget.select()} /></span>
                  <div className="wb-share-actions">
                    <button type="button" className="sx-btn sx-btn-sm sx-btn-gold" onClick={() => void copyShare()}>{copied ? t('builder.publish.copied') : t('builder.publish.copy')}</button>
                    <a className="sx-btn sx-btn-sm sx-btn-ghost" href={share.url} target="_blank" rel="noopener noreferrer">{t('builder.publish.openLink')}</a>
                  </div>
                  <p className="sx-muted wb-small">{t('builder.publish.expires', { date: dateFmt(share.expiresAt) })}</p>
                </div>
              )}
            </div>
          </div>
          <dl className="wb-stats">
            <div><dt>{t('builder.publish.files')}</dt><dd>{site.files}</dd></div>
            <div><dt>{t('builder.publish.iterations')}</dt><dd>{site.iterations}</dd></div>
            <div><dt>{t('builder.publish.pages')}</dt><dd>{site.plan?.pages.length ?? 1}</dd></div>
          </dl>
          <div className="wb-actions">
            <button type="button" className="sx-btn sx-btn-ghost" onClick={() => go('preview')}>{t('builder.back')}</button>
            <button type="button" className="sx-btn sx-btn-ghost" onClick={startOver} data-testid="start-over">{t('builder.publish.newSite')}</button>
          </div>
        </section>
      )}
    </div>
    </CinematicSection>
  );
};

export default WebsiteBuilder;
