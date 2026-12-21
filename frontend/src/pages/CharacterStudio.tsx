import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { notifyCreditsChanged } from '../services/credits';
import {
  ChoiceChips, JobStatusLine, OtherWorlds, ProviderNeeded, StudioPanel, WorldStudioLayout,
} from '../components/worlds/WorldParts';
import {
  Archetype, ArtStyle, CharacterDraft, characterPortraitPrompt, characterSheet, detectLanguage,
} from '../components/worlds/plans';
import { StudioJobError, errorMessage, fileSlug, isProviderMissing, mediaUrlOf, playableUrl, runStudioJob } from '../components/worlds/studioJob';

const ARCHETYPES: Archetype[] = ['hero', 'villain', 'mentor', 'mascot', 'robot', 'explorer'];
const STYLES: ArtStyle[] = ['painted', 'anime', 'pixel', 'realistic', 'clay'];

interface Part { busy: boolean; status: string | null; url?: string; error?: string; provider?: string; meta?: string }
const idle: Part = { busy: false, status: null };

/** CHARACTER world: look & style → portrait (image route) → voice line (TTS) → character sheet. */
const CharacterStudio: React.FC = () => {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [draft, setDraft] = useState<CharacterDraft>({
    name: '', archetype: 'hero', style: 'painted', look: params.get('prompt') || '', personality: '',
  });
  const [intro, setIntro] = useState('');
  const [portrait, setPortrait] = useState<Part>(idle);
  const [voice, setVoice] = useState<Part>(idle);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const set = <K extends keyof CharacterDraft>(k: K, v: CharacterDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const fail = (err: unknown): Part => {
    if (isProviderMissing(err)) return { busy: false, status: null, provider: errorMessage(err, '') };
    const timeout = err instanceof StudioJobError && err.kind === 'timeout';
    return { busy: false, status: null, error: timeout ? t('worldStudio.common.timeout') : errorMessage(err, t('worldStudio.common.failed')) };
  };

  const makePortrait = async () => {
    setPortrait({ busy: true, status: 'queued' });
    try {
      const job = await runStudioJob('image_generation', { prompt: characterPortraitPrompt(draft), size: '1024x1024', quality: 'standard' }, {
        onStatus: (j) => setPortrait((p) => ({ ...p, status: j.status })), isCancelled: () => !alive.current,
      });
      notifyCreditsChanged();
      const url = playableUrl(mediaUrlOf(job));
      setPortrait(url ? { busy: false, status: null, url } : { busy: false, status: null, error: t('worldStudio.common.noMedia') });
    } catch (err) {
      notifyCreditsChanged();
      setPortrait(fail(err));
    }
  };

  const introText = intro.trim() || t('worldStudio.character.defaultIntro', { name: draft.name.trim() || t('worldStudio.character.unnamed') });

  const makeVoice = async () => {
    setVoice({ busy: true, status: 'processing' });
    try {
      const res = await apiClient.synthesizeSpeech({ text: introText, language: detectLanguage(introText), format: 'wav' });
      if (!res.success || !res.data?.url) throw new StudioJobError('failed', res.error?.message || '');
      notifyCreditsChanged();
      setVoice({ busy: false, status: null, url: res.data.url, meta: [res.data.provider, res.data.voice].filter(Boolean).join(' · ') });
    } catch (err) {
      setVoice(fail(err));
    }
  };

  const downloadSheet = () => {
    const sheet = characterSheet(draft, introText, portrait.url || '', voice.meta || '');
    const blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${fileSlug(draft.name, 'sina-character')}.character.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <WorldStudioLayout world="character" aside={<OtherWorlds current="character" />}>
      <StudioPanel step={1} title={t('worldStudio.character.ideaTitle')} id="char-idea">
        <div className="ws-grid-2">
          <label className="ws-field">
            <span className="sx-label">{t('worldStudio.character.name')}</span>
            <input className="sx-input" dir="auto" maxLength={60} value={draft.name} onChange={(e) => set('name', e.target.value)}
              placeholder={t('worldStudio.character.namePlaceholder')} data-testid="char-name" />
          </label>
          <label className="ws-field">
            <span className="sx-label">{t('worldStudio.character.personality')}</span>
            <input className="sx-input" dir="auto" maxLength={120} value={draft.personality} onChange={(e) => set('personality', e.target.value)}
              placeholder={t('worldStudio.character.personalityPlaceholder')} />
          </label>
        </div>
        <span className="sx-label">{t('worldStudio.character.archetype')}</span>
        <ChoiceChips value={draft.archetype} options={ARCHETYPES} onChange={(v) => set('archetype', v)} label={t('worldStudio.character.archetype')} render={(a) => t(`worldStudio.character.archetypes.${a}`)} />
      </StudioPanel>

      <StudioPanel step={2} title={t('worldStudio.character.lookTitle')} id="char-look">
        <label className="ws-field">
          <span className="sx-label">{t('worldStudio.character.look')}</span>
          <textarea className="sx-textarea ws-textarea" dir="auto" rows={3} maxLength={600} value={draft.look} onChange={(e) => set('look', e.target.value)}
            placeholder={t('worldStudio.character.lookPlaceholder')} data-testid="char-look" />
        </label>
        <span className="sx-label">{t('worldStudio.character.style')}</span>
        <ChoiceChips value={draft.style} options={STYLES} onChange={(v) => set('style', v)} label={t('worldStudio.character.style')} render={(s) => t(`worldStudio.character.styles.${s}`)} />
        <div className="ws-actions">
          <button data-guest-action type="button" className="sx-btn sx-btn-gold" disabled={portrait.busy} onClick={() => void makePortrait()} data-testid="char-portrait">
            {portrait.url ? t('worldStudio.character.redoPortrait') : t('worldStudio.character.makePortrait')}
          </button>
        </div>
        <JobStatusLine status={portrait.status} busy={portrait.busy} world="character" />
        {portrait.provider !== undefined && <ProviderNeeded capability="image" detail={portrait.provider || undefined} onRetry={() => void makePortrait()} />}
        {portrait.error && <div className="sx-alert" role="alert">{portrait.error}</div>}
      </StudioPanel>

      <StudioPanel step={3} title={t('worldStudio.character.voiceTitle')} id="char-voice">
        <label className="ws-field">
          <span className="sx-label">{t('worldStudio.character.intro')}</span>
          <textarea className="sx-textarea ws-textarea" dir="auto" rows={2} maxLength={400} value={intro} onChange={(e) => setIntro(e.target.value)}
            placeholder={introText} />
        </label>
        <div className="ws-actions">
          <button data-guest-action type="button" className="sx-btn sx-btn-outline-gold" disabled={voice.busy} onClick={() => void makeVoice()} data-testid="char-voice">
            {t('worldStudio.character.makeVoice')}
          </button>
        </div>
        <JobStatusLine status={voice.status} busy={voice.busy} world="character" />
        {voice.provider !== undefined && <ProviderNeeded capability="voice" detail={voice.provider || undefined} onRetry={() => void makeVoice()} />}
        {voice.error && <div className="sx-alert" role="alert">{voice.error}</div>}
      </StudioPanel>

      <StudioPanel step={4} title={t('worldStudio.character.cardTitle')} id="char-card">
        <article className="ws-card" data-testid="char-card">
          <div className="ws-card-portrait">
            {portrait.url ? <img src={portrait.url} alt={draft.name || t('worldStudio.character.unnamed')} /> : <span aria-hidden="true">✦</span>}
          </div>
          <div className="ws-card-body">
            <h3 dir="auto">{draft.name.trim() || t('worldStudio.character.unnamed')}</h3>
            <p className="ws-card-tags">
              <span className="sx-badge">{t(`worldStudio.character.archetypes.${draft.archetype}`)}</span>
              <span className="sx-badge">{t(`worldStudio.character.styles.${draft.style}`)}</span>
            </p>
            {draft.personality.trim() && <p dir="auto">{draft.personality}</p>}
            <blockquote dir="auto">{introText}</blockquote>
            {voice.url && <audio controls src={voice.url} preload="metadata" />}
            <div className="ws-actions">
              <button data-guest-action type="button" className="sx-btn sx-btn-sm sx-btn-ghost" onClick={downloadSheet}>{t('worldStudio.character.downloadSheet')}</button>
              {portrait.url && <a className="sx-btn sx-btn-sm sx-btn-ghost" href={portrait.url} download={`${fileSlug(draft.name, 'sina-character')}.png`}>{t('worldStudio.character.downloadPortrait')}</a>}
            </div>
          </div>
        </article>
      </StudioPanel>

      <StudioPanel step={5} title={t('worldStudio.character.motionTitle')} id="char-motion">
        <ProviderNeeded capability="rig" />
      </StudioPanel>
    </WorldStudioLayout>
  );
};

export default CharacterStudio;
