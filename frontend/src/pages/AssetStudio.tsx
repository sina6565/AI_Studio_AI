import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { notifyCreditsChanged } from '../services/credits';
import type { Asset3DCapabilities } from '../types';
import {
  ChoiceChips, JobStatusLine, OtherWorlds, ProviderNeeded, StudioPanel, WorldStudioLayout,
} from '../components/worlds/WorldParts';
import { clamp } from '../components/worlds/plans';
import { StudioJobError, errorMessage, fileSlug, isProviderMissing, runStudioJob } from '../components/worlds/studioJob';
import CreditCost from '../components/plus/CreditCost';

const GlbViewer = React.lazy(() => import('../components/worlds/GlbViewer'));

type Mode = 'auto' | 'procedural' | 'gpu';
const MODES: Mode[] = ['auto', 'procedural', 'gpu'];
const IDEAS = ['crystal', 'tree', 'chest', 'tower', 'robot', 'house', 'mushroom', 'sword'] as const;

interface Built { jobId: string; url: string; lodUrl?: string; kind?: string; triangles?: number; provider?: string; mode?: string; prompt: string }

/** 3D world: one prompt → a real GLB (free SINA procedural engine; image→3D on a self-hosted GPU worker). */
const AssetStudio: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const [prompt, setPrompt] = useState(params.get('prompt') || '');
  const [mode, setMode] = useState<Mode>('auto');
  const [height, setHeight] = useState(1.5);
  const [seed, setSeed] = useState('');
  const [lod, setLod] = useState(true);
  const [caps, setCaps] = useState<Asset3DCapabilities | null>(null);
  const [run, setRun] = useState<{ busy: boolean; status: string | null; error?: string; provider?: string }>({ busy: false, status: null });
  const [built, setBuilt] = useState<Built | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const num = (n: number, digits = 0) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US', { maximumFractionDigits: digits }).format(n);

  useEffect(() => {
    apiClient.getAsset3DCapabilities().then((res) => setCaps(res.data || null)).catch(() => setCaps(null));
  }, []);
  const gpuReady = Boolean(caps?.gpuWorker.enabled && caps.gpuWorker.healthy);

  const generate = async () => {
    const text = prompt.trim();
    if (!text) return;
    setRun({ busy: true, status: 'queued' });
    const seedNum = seed.trim() ? clamp(Math.floor(Number(seed)), 0, 4294967295) : undefined;
    try {
      const job = await runStudioJob('asset_3d_generation', {}, {
        create: () => apiClient.createAsset3D({ prompt: text, mode, heightM: height, lod, ...(Number.isFinite(seedNum) ? { seed: seedNum } : {}) }),
        onStatus: (j) => setRun((r) => ({ ...r, status: j.status })),
        isCancelled: () => !alive.current,
      });
      const link = await apiClient.getAsset3DDownloadUrl(job.id);
      if (!link.success || !link.data?.url) throw new StudioJobError('failed', link.error?.message || '');
      const meta = (job.output?.metadata || job.result?.metadata || {}) as Record<string, any>;
      notifyCreditsChanged();
      setBuilt({
        jobId: job.id, url: link.data.url, lodUrl: link.data.lodUrl, prompt: text,
        kind: meta.plan?.kind, triangles: meta.stats?.triangles, provider: meta.provider, mode: meta.mode,
      });
      setRun({ busy: false, status: null });
    } catch (err) {
      notifyCreditsChanged();
      if (isProviderMissing(err)) setRun({ busy: false, status: null, provider: errorMessage(err, '') });
      else setRun({ busy: false, status: null, error: err instanceof StudioJobError && err.kind === 'timeout' ? t('worldStudio.common.timeout') : errorMessage(err, t('worldStudio.common.failed')) });
    }
  };

  return (
    <WorldStudioLayout world="threeD" aside={<OtherWorlds current="threeD" />}>
      <StudioPanel step={1} title={t('worldStudio.threeD.ideaTitle')} id="asset-idea">
        <label className="ws-field">
          <span className="sx-label">{t('worldStudio.threeD.promptLabel')}</span>
          <input className="sx-input" dir="auto" maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('worldStudio.threeD.promptPlaceholder')} data-testid="asset-prompt" />
        </label>
        <div className="ws-chips" aria-label={t('worldStudio.threeD.ideas')}>
          {IDEAS.map((k) => (
            <button key={k} type="button" className="sx-chip ws-chip" onClick={() => setPrompt(t(`worldStudio.threeD.ideaPrompts.${k}`))}>
              {t(`worldStudio.threeD.ideaNames.${k}`)}
            </button>
          ))}
        </div>
      </StudioPanel>

      <StudioPanel step={2} title={t('worldStudio.threeD.engineTitle')} id="asset-engine">
        <ChoiceChips value={mode} options={MODES} onChange={setMode} label={t('worldStudio.threeD.engineTitle')} render={(m) => t(`worldStudio.threeD.modes.${m}`)} />
        <p className="sx-muted sx-small">{t(`worldStudio.threeD.modeHelp.${mode}`)}</p>
        {mode === 'gpu' && !gpuReady && <ProviderNeeded capability="gpu3d" detail={caps?.gpuWorker.reason} />}
        <div className="ws-grid-3">
          <label className="ws-field ws-range">
            <span className="sx-label">{t('worldStudio.threeD.height', { n: num(height, 1) })}</span>
            <input type="range" min={0.2} max={20} step={0.1} value={height} onChange={(e) => setHeight(clamp(Number(e.target.value), 0.2, 20))} aria-label={t('worldStudio.threeD.heightLabel')} />
          </label>
          <label className="ws-field">
            <span className="sx-label">{t('worldStudio.threeD.seed')}</span>
            <input className="sx-input" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))} placeholder={t('worldStudio.threeD.seedPlaceholder')} />
          </label>
          <label className="sx-check ws-check">
            <input type="checkbox" checked={lod} onChange={(e) => setLod(e.target.checked)} />
            <span>{t('worldStudio.threeD.lod')}</span>
          </label>
        </div>
        <div className="ws-actions">
          <button data-guest-action type="button" className="sx-btn sx-btn-gold" disabled={!prompt.trim() || run.busy || (mode === 'gpu' && !gpuReady)} onClick={() => void generate()} data-testid="asset-generate">
            {t('worldStudio.threeD.generate')}
          </button>
          <Link className="sx-link" to="/studio/3d">{t('worldStudio.threeD.roomBuilder')}</Link>
        </div>
        <CreditCost jobType="asset_3d_generation" />
        <JobStatusLine status={run.status} busy={run.busy} world="threeD" />
        {run.provider !== undefined && <ProviderNeeded capability="gpu3d" detail={run.provider || undefined} onRetry={() => void generate()} />}
        {run.error && <div className="sx-alert" role="alert">{run.error}</div>}
      </StudioPanel>

      <StudioPanel step={3} title={t('worldStudio.threeD.previewTitle')} id="asset-preview">
        {!built ? <p className="sx-muted">{t('worldStudio.threeD.previewEmpty')}</p> : (
          <div className="ws-result">
            <Suspense fallback={<div className="ws-glb is-loading" aria-busy="true" />}>
              <GlbViewer url={built.url} label={t('worldStudio.threeD.viewerLabel', { prompt: built.prompt })} />
            </Suspense>
            <p className="ws-meta">
              {built.kind && <span className="sx-badge">{t('worldStudio.threeD.kind', { kind: built.kind })}</span>}
              {typeof built.triangles === 'number' && <span className="sx-badge">{t('worldStudio.threeD.triangles', { n: num(built.triangles) })}</span>}
              {built.mode && <span className="sx-badge">{t(`worldStudio.threeD.modes.${built.mode}`, { defaultValue: built.mode })}</span>}
            </p>
            <div className="ws-actions">
              <a className="sx-btn sx-btn-sm sx-btn-gold" href={built.url} download={`${fileSlug(built.prompt, 'sina-asset')}.glb`}>{t('worldStudio.threeD.downloadGlb')}</a>
              {built.lodUrl && <a className="sx-btn sx-btn-sm sx-btn-ghost" href={built.lodUrl} download={`${fileSlug(built.prompt, 'sina-asset')}-lod1.glb`}>{t('worldStudio.threeD.downloadLod')}</a>}
            </div>
          </div>
        )}
      </StudioPanel>
    </WorldStudioLayout>
  );
};

export default AssetStudio;
