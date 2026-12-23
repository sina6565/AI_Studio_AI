import React, { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChoiceChips, JobStatusLine, OtherWorlds, ProviderNeeded, StudioPanel, WorldStudioLayout,
} from '../components/worlds/WorldParts';
import { Aspect, VIDEO_RESOLUTION, keyframePrompt, planShots, type Shot } from '../components/worlds/plans';
import { StudioJobError, errorMessage, mediaUrlOf, playableUrl, runStudioJob } from '../components/worlds/studioJob';
import { notifyCreditsChanged } from '../services/credits';
import { openGuestGate } from '../explore/guest';
import apiClient from '../services/api';
import CreditCost from '../components/plus/CreditCost';
import { AdGateCancelled, AdGateNote, adGateErrorCode, useAdGate } from '../components/plus/useAdGate';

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
  const [render, setRender] = useState<{ busy: boolean; status: string | null; url?: string; provider?: string; error?: string }>({ busy: false, status: null });
  const alive = useRef(true);
  React.useEffect(() => () => { alive.current = false; }, []);
  // Owner rule 2026-12-23: one rewarded ad before EACH video (server-verified; Plus exempt unless configured).
  const adGate = useAdGate('video_generation');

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

  const renderVideo = async () => {
    if (!story.trim()) return;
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
        <div className="ws-actions">
          <button data-guest-action type="button" className="sx-btn sx-btn-gold" disabled={!story.trim() || render.busy} onClick={() => void renderVideo()} data-testid="video-render">
            {adGate.required === false ? t('worldStudio.video.render') : t('monetization.adGate.watch')}
          </button>
        </div>
        <CreditCost jobType="video_generation" />
        <JobStatusLine status={render.status} busy={render.busy} world="video" />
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
            <a className="sx-btn sx-btn-sm sx-btn-ghost" href={render.url} download="sina-video.mp4">{t('worldStudio.common.download')}</a>
          </div>
        )}
      </StudioPanel>
    </WorldStudioLayout>
  );
};

export default VideoStudio;
