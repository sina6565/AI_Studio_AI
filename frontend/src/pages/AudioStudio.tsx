import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { notifyCreditsChanged } from '../services/credits';
import CreditCost from '../components/plus/CreditCost';
import type { TtsVoice } from '../types';
import {
  ChoiceChips, JobStatusLine, OtherWorlds, ProviderNeeded, StudioPanel, WorldStudioLayout,
} from '../components/worlds/WorldParts';
import { MUSIC_MOODS, MusicMood, SFX_KINDS, SfxKind, clamp, detectLanguage, musicPrompt, sfxPrompt } from '../components/worlds/plans';
import AudioShowcase from '../components/audio/AudioShowcase';
import { actionsLocked, openGuestGate } from '../explore/guest';
import { StudioJobError, errorMessage, fileSlug, isProviderMissing, mediaUrlOf, playableUrl, runStudioJob } from '../components/worlds/studioJob';

type Tab = 'music' | 'sfx' | 'voice';
const TABS: Tab[] = ['music', 'sfx', 'voice'];

interface Track { url: string; name: string; meta?: string }
interface RunState { busy: boolean; status: string | null; error?: string; provider?: string }

/** AUDIO world: music loops and sound effects (free SINA audio engine) and voices (Piper TTS). */
const AudioStudio: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const initialTab = (params.get('tab') as Tab) || 'music';
  const [tab, setTab] = useState<Tab>(TABS.includes(initialTab) ? initialTab : 'music');
  const [idea, setIdea] = useState(params.get('prompt') || '');
  const [mood, setMood] = useState<MusicMood>('epic');
  const [seconds, setSeconds] = useState(30);
  const [sfx, setSfx] = useState<SfxKind>('explosion');
  const [speech, setSpeech] = useState('');
  const [voices, setVoices] = useState<TtsVoice[] | null>(null);
  const [voice, setVoice] = useState('');
  const [speed, setSpeed] = useState(1);
  const [run, setRun] = useState<RunState>({ busy: false, status: null });
  const [tracks, setTracks] = useState<Track[]>([]);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const num = (n: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);

  useEffect(() => {
    if (tab !== 'voice' || voices) return;
    apiClient.getTtsVoices()
      .then((res) => setVoices(res.data?.voices || []))
      .catch(() => setVoices([]));
  }, [tab, voices]);

  const enabledVoices = (voices || []).filter((v) => v.enabled);
  const add = (track: Track) => setTracks((list) => [track, ...list].slice(0, 8));

  const generate = async () => {
    setRun({ busy: true, status: 'queued' });
    try {
      if (tab === 'voice') {
        const text = speech.trim();
        const res = await apiClient.synthesizeSpeech({ text, voice: voice || undefined, language: detectLanguage(text), speed, format: 'wav' });
        if (!res.success || !res.data?.url) throw new StudioJobError('failed', res.error?.message || '');
        add({ url: res.data.url, name: `${fileSlug(text, 'voice')}.wav`, meta: [res.data.provider, res.data.voice].filter(Boolean).join(' · ') });
      } else {
        const prompt = tab === 'music' ? musicPrompt(idea, mood) : sfxPrompt(sfx);
        const job = await runStudioJob('audio_generation', { prompt, duration: tab === 'music' ? seconds : 2, format: 'wav' }, {
          onStatus: (j) => setRun((r) => ({ ...r, status: j.status })), isCancelled: () => !alive.current,
        });
        const url = playableUrl(mediaUrlOf(job));
        if (!url) throw new StudioJobError('failed', t('worldStudio.common.noMedia'));
        add({ url, name: `${fileSlug(tab === 'music' ? `${mood}-${idea}` : sfx, 'sina-audio')}.wav`, meta: tab === 'music' ? t(`worldStudio.audio.moods.${mood}`) : t(`worldStudio.audio.sfx.${sfx}`) });
      }
      notifyCreditsChanged();
      setRun({ busy: false, status: null });
    } catch (err) {
      notifyCreditsChanged();
      if (isProviderMissing(err)) setRun({ busy: false, status: null, provider: errorMessage(err, '') });
      else setRun({ busy: false, status: null, error: err instanceof StudioJobError && err.kind === 'timeout' ? t('worldStudio.common.timeout') : errorMessage(err, t('worldStudio.common.failed')) });
    }
  };

  // Showcase "Make your own track": locked visitors (launch campaign, guests) get the early-access dialog.
  const createOwn = () => {
    if (actionsLocked(apiClient.getToken())) {
      openGuestGate({ redirect: '/studio/audio' });
      return;
    }
    setTab('music');
    window.setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>('[data-testid="audio-idea"]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    }, 50);
  };

  const canGo = !run.busy && (tab === 'voice' ? speech.trim().length > 0 : true);

  return (
    <WorldStudioLayout world="audio" aside={<OtherWorlds current="audio" />}>
      <AudioShowcase onCreate={createOwn} />
      <div className="sx-tabs ws-tabs" role="tablist" aria-label={t('worldStudio.audio.title')}>
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`sx-tab ${tab === k ? 'is-active' : ''}`}
            onClick={() => { setTab(k); setRun({ busy: false, status: null }); }} data-testid={`audio-tab-${k}`}>
            {t(`worldStudio.audio.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'music' && (
        <StudioPanel step={1} title={t('worldStudio.audio.musicTitle')} id="audio-music">
          <label className="ws-field">
            <span className="sx-label">{t('worldStudio.audio.ideaLabel')}</span>
            <input className="sx-input" dir="auto" maxLength={2000} value={idea} onChange={(e) => setIdea(e.target.value)}
              placeholder={t('worldStudio.audio.ideaPlaceholder')} data-testid="audio-idea" />
          </label>
          <span className="sx-label">{t('worldStudio.audio.mood')}</span>
          <ChoiceChips value={mood} options={MUSIC_MOODS} onChange={setMood} label={t('worldStudio.audio.mood')} render={(m) => t(`worldStudio.audio.moods.${m}`)} />
          <label className="ws-field ws-range">
            <span className="sx-label">{t('worldStudio.audio.length', { n: num(seconds) })}</span>
            <input type="range" min={5} max={120} step={5} value={seconds} onChange={(e) => setSeconds(clamp(Number(e.target.value), 5, 120))} aria-label={t('worldStudio.audio.lengthLabel')} />
          </label>
        </StudioPanel>
      )}

      {tab === 'sfx' && (
        <StudioPanel step={1} title={t('worldStudio.audio.sfxTitle')} id="audio-sfx">
          <ChoiceChips value={sfx} options={SFX_KINDS} onChange={setSfx} label={t('worldStudio.audio.sfxTitle')} render={(k) => t(`worldStudio.audio.sfx.${k}`)} />
        </StudioPanel>
      )}

      {tab === 'voice' && (
        <StudioPanel step={1} title={t('worldStudio.audio.voiceTitle')} id="audio-voice">
          <label className="ws-field">
            <span className="sx-label">{t('worldStudio.audio.textLabel')}</span>
            <textarea className="sx-textarea ws-textarea" dir="auto" rows={4} maxLength={5000} value={speech}
              onChange={(e) => setSpeech(e.target.value)} placeholder={t('worldStudio.audio.textPlaceholder')} data-testid="audio-text" />
          </label>
          <div className="ws-grid-2">
            <label className="ws-field">
              <span className="sx-label">{t('worldStudio.audio.voice')}</span>
              <select className="sx-select" value={voice} onChange={(e) => setVoice(e.target.value)} disabled={!enabledVoices.length}>
                <option value="">{t('worldStudio.audio.voiceAuto')}</option>
                {enabledVoices.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.language}</option>)}
              </select>
            </label>
            <label className="ws-field ws-range">
              <span className="sx-label">{t('worldStudio.audio.speed', { n: num(speed) })}</span>
              <input type="range" min={0.5} max={2} step={0.1} value={speed} onChange={(e) => setSpeed(clamp(Number(e.target.value), 0.5, 2))} aria-label={t('worldStudio.audio.speedLabel')} />
            </label>
          </div>
          {voices && !enabledVoices.length && <ProviderNeeded capability="voice" />}
        </StudioPanel>
      )}

      <div className="ws-actions">
        <button data-guest-action type="button" className="sx-btn sx-btn-gold" disabled={!canGo} onClick={() => void generate()} data-testid="audio-generate">
          {t(`worldStudio.audio.go.${tab}`)}
        </button>
      </div>
      {tab !== 'voice' && <CreditCost jobType="audio_generation" />}
      <JobStatusLine status={run.status} busy={run.busy} world="audio" />
      {run.provider !== undefined && <ProviderNeeded capability="voice" detail={run.provider || undefined} onRetry={() => void generate()} />}
      {run.error && <div className="sx-alert" role="alert">{run.error}</div>}

      <StudioPanel step={2} title={t('worldStudio.audio.libraryTitle')} id="audio-library">
        {tracks.length === 0 ? <p className="sx-muted">{t('worldStudio.audio.libraryEmpty')}</p> : (
          <ul className="ws-tracks" data-testid="audio-tracks">
            {tracks.map((track, i) => (
              <li key={`${track.name}-${i}`} className="ws-track sx-glass">
                <div className="ws-track-head">
                  <span className="ws-track-name" dir="auto">{track.name}</span>
                  {track.meta && <span className="sx-badge">{track.meta}</span>}
                </div>
                <audio controls src={track.url} preload="metadata" />
                <a className="sx-link" href={track.url} download={track.name}>{t('worldStudio.common.download')}</a>
              </li>
            ))}
          </ul>
        )}
        <p className="sx-muted sx-small">{t('worldStudio.audio.license')}</p>
      </StudioPanel>
    </WorldStudioLayout>
  );
};

export default AudioStudio;
