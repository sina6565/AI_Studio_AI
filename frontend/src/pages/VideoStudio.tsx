import React, { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChoiceChips, JobStatusLine, OtherWorlds, ProviderNeeded, StudioPanel, WorldStudioLayout,
} from '../components/worlds/WorldParts';
import { Aspect, VIDEO_RESOLUTION, keyframePrompt, planShots, type Shot } from '../components/worlds/plans';
import { StudioJobError, errorMessage, mediaUrlOf, playableUrl, runStudioJob } from '../components/worlds/studioJob';
import { errorCode, notifyCreditsChanged } from '../services/credits';
import { openGuestGate } from '../explore/guest';
import apiClient from '../services/api';
import CreditCost from '../components/plus/CreditCost';
import { AdGateCancelled, AdGateNote, adGateErrorCode, useAdGate } from '../components/plus/useAdGate';
import { VideoRouterFailure, routeVideo, videoRouterApi, type RouterEngine, type RouterProgress } from '../video/videoRouter';

const ASPECTS: Aspect[] = ['16:9', '9:16', '1:1'];
const DURATIONS = ['5', '10', '15', '30'] as const;
const STYLES = ['cinematic', 'anime', 'painted', 'documentary', 'noir'] as const;
type Style = typeof STYLES[number];

interface Keyframe { status: 'idle' | 'busy' | 'done' | 'error' | 'provider'; url?: string; message?: string }

/**
 * VIDEO world: story → storyboard → keyframes → animatic (rendered in the
 * browser on the Video world page) → cinematic render (Plus early access).
 */
const VideoStudio: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const [story, setStory] = useState(params.get('prompt') || '');
  const [aspect, setAspect] = useState<Aspect>('16:9');
  const [duration, setDuration] = useState<typeof DURATIONS[number]>('10');
  const [style, setStyle] = useState<Style>('cinematic');
  const [frames, setFrames] = useState<Record<number, Keyframe>>({});
  const [render, setRender] = useState<{ busy: boolean; status: string | null; url?: string; provider?: string; error?: string; engine?: string; licence?: string }>({ busy: false, status: null });
  // SINA Video Router (VIDEO_ROUTER_ENABLED on the server): free hosted engines, called from this browser.
  const [router, setRouter] = useState<{ enabled: boolean; engines: RouterEngine[] }>({ enabled: false, engines: [] });
  const [engineChoice, setEngineChoice] = useState<string>('auto');
  const [progress, setProgress] = useState<RouterProgress | null>(null);
  const unusedTicket = useRef<{ ticket: string; expiresAt: string; engines: RouterEngine[] } | null>(null);
  const alive = useRef(true);
  React.useEffect(() => () => { alive.current = false; }, []);
  // Owner rule 2026-12-23: one rewarded ad before EACH video (server-verified; Plus exempt unless configured).
  const adGate = useAdGate('video_generation');

  React.useEffect(() => {
    let live = true;
    videoRouterApi.engines().then((info) => { if (live && info?.enabled) setRouter({ enabled: true, engines: info.engines || [] }); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const engineOptions = useMemo(() => ['auto', ...router.engines.filter((e) => e.enabled).map((e) => e.id)], [router.engines]);
  const engineName = (id: string) => (id === 'auto' ? t('worldStudio.video.router.auto') : router.engines.find((e) => e.id === id)?.name || id);

  const shots = useMemo(() => planShots(story, Number(duration)), [story, duration]);
  const num = (n: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);

  const makeKeyframe = async (shot: Shot) => {
    setFrames((f) => ({ ...f, [shot.index]: { status: 'busy' } }));
    const { prompt, size } = keyframePrompt(shot, style, aspect);
    try {
      const job = await runStudioJob('image_generation', { prompt, size, quality: 'standard' }, { isCancelled: () => !alive.current });
      notifyCreditsChanged();
      const url = playableUrl(mediaUrlOf(job));
      setFrames((f) => ({ ...f, [shot.index]: url ? { status: 'done', url } : { status: 'error', message: t('worldStudio.common.noMedia') } }));
    } catch (err) {
      const kind = err instanceof StudioJobError ? err.kind : 'failed';
      setFrames((f) => ({ ...f, [shot.index]: { status: kind === 'provider' ? 'provider' : 'error', message: errorMessage(err, t('worldStudio.common.failed')) } }));
    }
  };

  /** Router path: one ad -> server ticket -> free engines from this browser -> server fallback. */
  const renderViaRouter = async () => {
    setRender({ busy: true, status: 'queued' });
    setProgress(null);
    const preferred = engineChoice === 'auto' ? undefined : engineChoice;
    // A ticket whose video failed stays valid until it expires: a retry needs no new ad.
    const kept = unusedTicket.current && Date.parse(unusedTicket.current.expiresAt) - Date.now() > 30000 ? unusedTicket.current : null;
    let adGateToken: string | null = null;
    if (!kept) {
      try {
        adGateToken = await adGate.run();
      } catch (err) {
        const reason = err instanceof AdGateCancelled ? err.reason : 'noAd';
        setRender({ busy: false, status: null, error: t(`monetization.adGate.${reason}`) });
        return;
      }
    }
    try {
      const ticket = kept || await videoRouterApi.ticket(adGateToken, preferred);
      unusedTicket.current = ticket;
      // Free engines read English shot descriptions best: translate / rewrite the idea first (keeps the raw text on failure).
      const rawPrompt = `${style} video. ${story.trim()}`.slice(0, 1000);
      const shotPrompt = await videoRouterApi.enhancePrompt(story.trim().slice(0, 1000), String(style).toLowerCase())
        .then((r) => (r?.prompt ? r.prompt.slice(0, 1000) : rawPrompt)).catch(() => rawPrompt);
      const result = await routeVideo({ prompt: shotPrompt, seconds: Number(duration), aspect }, {
        engines: ticket.engines, ticket: ticket.ticket, preferred, onProgress: (p) => { if (alive.current) setProgress(p); },
      });
      unusedTicket.current = null;
      notifyCreditsChanged();
      if (alive.current) setRender({ busy: false, status: null, url: result.url, engine: result.engine.name, licence: result.engine.licence?.id });
    } catch (err) {
      const gateCode = adGateErrorCode(err);
      const code = err instanceof VideoRouterFailure ? err.code : errorCode(err) || '';
      const key = gateCode ? `monetization.adGate.errors.${gateCode}`
        : code === 'VIDEO_QUOTA' ? 'worldStudio.video.router.errors.quota'
          : code === 'VIDEO_REFUSED' ? 'worldStudio.video.router.errors.refused'
            : code.startsWith('VIDEO_TICKET') ? 'worldStudio.video.router.errors.ticket'
              : 'worldStudio.video.router.errors.failed';
      if (gateCode || code.startsWith('VIDEO_TICKET')) unusedTicket.current = null;
      if (alive.current) setRender({ busy: false, status: null, error: t(key) });
    } finally {
      if (alive.current) setProgress(null);
    }
  };

  const renderVideo = async () => {
    if (!story.trim()) return;
    if (router.enabled) {
      await renderViaRouter();
      return;
    }
    setRender({ busy: true, status: 'queued' });
    const prompt = `${style} video. ${shots.map((s) => `Shot ${s.index + 1} (${s.camera}, ${s.seconds}s): ${s.text}`).join(' ')}`;
    const input = { prompt, duration: Number(duration), fps: 24, resolution: VIDEO_RESOLUTION[aspect] };
    let adGateToken: string | null = null;
    try {
      adGateToken = await adGate.run();
    } catch (err) {
      const reason = err instanceof AdGateCancelled ? err.reason : 'noAd';
      setRender({ busy: false, status: null, error: t(`monetization.adGate.${reason}`) });
      return;
    }
    try {
      const job = await runStudioJob('video_generation', input, {
        deadlineMs: 15 * 60 * 1000,
        onStatus: (j) => setRender((r) => ({ ...r, status: j.status })),
        isCancelled: () => !alive.current,
        create: () => apiClient.createJob({ type: 'video_generation', input, ...(adGateToken ? { adGateToken } : {}) }),
      });
      notifyCreditsChanged();
      const url = playableUrl(mediaUrlOf(job));
      setRender({ busy: false, status: null, url, error: url ? undefined : t('worldStudio.common.noMedia') });
    } catch (err) {
      const kind = err instanceof StudioJobError ? err.kind : 'failed';
      notifyCreditsChanged();
      const gateCode = adGateErrorCode(err);
      if (gateCode) {
        setRender({ busy: false, status: null, error: t(`monetization.adGate.errors.${gateCode}`) });
        return;
      }
      if (kind === 'provider') setRender({ busy: false, status: null, provider: errorMessage(err, '') });
      else setRender({ busy: false, status: null, error: kind === 'timeout' ? t('worldStudio.common.timeout') : errorMessage(err, t('worldStudio.common.failed')) });
    }
  };

  const exportBoard = () => {
    const board = { schema: 'sina.storyboard/1', story, aspect, durationSeconds: Number(duration), style, shots: shots.map((s) => ({ ...s, keyframe: frames[s.index]?.url && !frames[s.index]?.url?.startsWith('data:') ? frames[s.index]?.url : undefined })) };
    const blob = new Blob([JSON.stringify(board, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sina-storyboard.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <WorldStudioLayout world="video" aside={<OtherWorlds current="video" />}>
      <StudioPanel step={1} title={t('worldStudio.video.storyTitle')} id="video-story">
        <label className="ws-field">
          <span className="sx-label">{t('worldStudio.video.storyLabel')}</span>
          <textarea className="sx-textarea ws-textarea" dir="auto" rows={5} maxLength={2000} value={story}
            onChange={(e) => setStory(e.target.value)} placeholder={t('worldStudio.video.storyPlaceholder')} data-testid="video-story" />
        </label>
        <div className="ws-grid-3">
          <div>
            <span className="sx-label">{t('worldStudio.video.aspect')}</span>
            <ChoiceChips value={aspect} options={ASPECTS} onChange={setAspect} label={t('worldStudio.video.aspect')} render={(a) => t(`worldStudio.video.aspects.${a.replace(':', 'x')}`)} />
          </div>
          <div>
            <span className="sx-label">{t('worldStudio.video.duration')}</span>
            <ChoiceChips value={duration} options={DURATIONS} onChange={setDuration} label={t('worldStudio.video.duration')} render={(d) => t('worldStudio.video.seconds', { n: num(Number(d)) })} />
          </div>
          <div>
            <span className="sx-label">{t('worldStudio.video.style')}</span>
            <ChoiceChips value={style} options={STYLES} onChange={setStyle} label={t('worldStudio.video.style')} render={(s) => t(`worldStudio.video.styles.${s}`)} />
          </div>
        </div>
      </StudioPanel>

      <StudioPanel step={2} title={t('worldStudio.video.boardTitle')} id="video-board">
        {shots.length === 0 ? (
          <p className="sx-muted">{t('worldStudio.video.boardEmpty')}</p>
        ) : (
          <>
            <ol className="ws-shots" data-testid="video-shots">
              {shots.map((s) => {
                const f = frames[s.index];
                return (
                  <li key={s.index} className={`ws-shot sx-glass is-${f?.status || 'idle'}`}>
                    <div className={`ws-shot-frame ar-${aspect.replace(':', 'x')}`}>
                      {f?.status === 'done' && f.url ? <img src={f.url} alt={s.text} loading="lazy" /> : (
                        <span className="ws-shot-ph" aria-hidden="true">{num(s.index + 1)}</span>
                      )}
                      {f?.status === 'busy' && <span className="ws-shot-busy"><span className="cl-reticle" aria-hidden="true"><i /><b /></span></span>}
                    </div>
                    <div className="ws-shot-meta">
                      <span className="sx-badge">{t(`worldStudio.video.camera.${s.camera}`)} · {t('worldStudio.video.seconds', { n: num(s.seconds) })}</span>
                      <p dir="auto">{s.text}</p>
                      {f?.status === 'error' && <p className="sx-error-text">{f.message}</p>}
                      {f?.status === 'provider' && <p className="sx-error-text">{t('worldStudio.provider.image.title')}</p>}
                      <button data-guest-action type="button" className="sx-btn sx-btn-sm sx-btn-outline-gold" disabled={f?.status === 'busy'} onClick={() => void makeKeyframe(s)}>
                        {f?.status === 'done' ? t('worldStudio.video.redoKeyframe') : t('worldStudio.video.makeKeyframe')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="ws-actions">
              <button data-guest-action type="button" className="sx-btn sx-btn-sm sx-btn-ghost" onClick={exportBoard}>{t('worldStudio.video.exportBoard')}</button>
            </div>
          </>
        )}
      </StudioPanel>

      <StudioPanel step={3} title={t('worldStudio.video.renderTitle')} id="video-render">
        <p className="sx-muted">{t('worldStudio.video.renderLead')}</p>
        <AdGateNote gate={adGate} />
        {router.enabled && (
          <div data-testid="video-router">
            <span className="sx-label">{t('worldStudio.video.router.engine')}</span>
            <ChoiceChips value={engineChoice} options={engineOptions} onChange={setEngineChoice} label={t('worldStudio.video.router.engine')} render={engineName} />
            <p className="sx-muted">{t('worldStudio.video.router.lead')}</p>
          </div>
        )}
        <div className="ws-actions">
          <button data-guest-action type="button" className="sx-btn sx-btn-gold" disabled={!story.trim() || render.busy} onClick={() => void renderVideo()} data-testid="video-render">
            {adGate.required === false ? t('worldStudio.video.render') : t('monetization.adGate.watch')}
          </button>
        </div>
        <CreditCost jobType="video_generation" />
        <JobStatusLine status={render.status} busy={render.busy} world="video" />
        {render.busy && progress && (
          <p className="sx-muted" role="status" aria-live="polite" data-testid="video-router-status">
            {progress.lastFailure ? `${t('worldStudio.video.router.switching', { engine: progress.lastFailure.engineName, reason: t(`worldStudio.video.router.reasons.${progress.lastFailure.code}`) })} ` : ''}
            {progress.phase === 'server' ? t('worldStudio.video.router.server') : t('worldStudio.video.router.trying', { engine: progress.engine?.name || '' })}
          </p>
        )}
        {render.provider !== undefined && (
          <>
            {/* No server detail here: it can name internals the visitor never needs to see. */}
            <ProviderNeeded capability="video" />
            <div className="ws-actions">
              <Link className="sx-btn sx-btn-sm sx-btn-gold" to="/world/video#cw-demo" data-testid="video-animatic-link">{t('cosmos.world.makeAnimatic')}</Link>
              <button type="button" className="sx-btn sx-btn-sm sx-btn-outline-gold" onClick={() => openGuestGate({ redirect: '/studio/video' })}>{t('cosmos.world.earlyJoin')}</button>
            </div>
          </>
        )}
        {render.error && <div className="sx-alert" role="alert">{render.error}</div>}
        {render.url && (
          <div className="ws-result">
            <video className="ws-video" src={render.url} controls playsInline />
            {render.engine && <p className="sx-badge" data-testid="video-router-engine">{t('worldStudio.video.router.madeWith', { engine: render.engine, licence: render.licence || '' })}</p>}
            <a className="sx-btn sx-btn-sm sx-btn-ghost" href={render.url} download="sina-video.mp4">{t('worldStudio.common.download')}</a>
          </div>
        )}
      </StudioPanel>
    </WorldStudioLayout>
  );
};

export default VideoStudio;
