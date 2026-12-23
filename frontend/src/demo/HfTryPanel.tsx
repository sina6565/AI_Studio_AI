import React, { Suspense, useCallback, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HfFailure, HfKind, classifyHfError, connectSpace, generateImage, imageTo3d, spaceFor, spacePageUrl,
} from './hfSpaces';
import { registerHfStrings } from './hfStrings';
import './hfTry.css';

const ModelViewer = React.lazy(() => import('./ModelViewer'));

registerHfStrings();

/* The last image the image panel made, so the 3D panel can chain from it. */
let lastImage: string | null = null;
const listeners = new Set<() => void>();
const imageStore = {
  set(url: string) { lastImage = url; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  get: () => lastImage,
};

type Phase = 'idle' | 'connecting' | 'ready' | 'running' | 'done' | 'failed';

/**
 * A "coming soon" card that can turn into a live try-it panel. Until the visitor
 * presses the button nothing touches the network; any failure (quota, asleep,
 * refused, offline) puts the original card back with an honest reason.
 */
export const HfLiveCard: React.FC<{ kind: HfKind; className?: string; children: React.ReactNode }> = ({ kind, className, children }) => {
  const { t } = useTranslation('demo-hf');
  const space = spaceFor(kind);
  const [phase, setPhase] = useState<Phase>('idle');
  const [failure, setFailure] = useState<HfFailure | null>(null);

  const fail = useCallback((error: unknown) => { setFailure(classifyHfError(error)); setPhase('failed'); }, []);

  const start = useCallback(async () => {
    if (!space) return;
    setFailure(null);
    setPhase('connecting');
    try {
      await connectSpace(space);
      setPhase('ready');
    } catch (error) {
      fail(error);
    }
  }, [space, fail]);

  const live = phase === 'ready' || phase === 'running' || phase === 'done';
  return (
    <article className={`${className || ''} demo-hf-card${live ? ' is-live' : ''}`} data-testid={`hf-card-${kind}`}>
      {!live && children}
      {space && phase === 'idle' && (
        <div className="demo-hf-cta">
          <button type="button" className="demo-ghost demo-hf-try" onClick={start} data-testid={`hf-try-${kind}`}>{t('tryLive')}</button>
          <p className="demo-hf-note">{t('quotaNote')}</p>
        </div>
      )}
      {phase === 'connecting' && <p className="demo-hf-status" role="status">{t('connecting')}</p>}
      {phase === 'failed' && failure && (
        <div className="demo-hf-cta" role="status" data-testid={`hf-fail-${kind}`}>
          <p className="demo-hf-reason">{t(`fail.${failure}`)}</p>
          {failure !== 'quota' && <button type="button" className="demo-ghost demo-hf-try" onClick={start}>{t('retry')}</button>}
        </div>
      )}
      {live && space && (
        <>
          <span className="demo-badge is-ok">{t('liveBadge')}</span>
          {kind === 'image'
            ? <ImageTry space={space} onBusy={(b) => setPhase(b ? 'running' : 'done')} onFail={fail} />
            : <ModelTry space={space} onBusy={(b) => setPhase(b ? 'running' : 'done')} onFail={fail} />}
          {phase === 'running' && <p className="demo-hf-status" role="status">{t('running')}</p>}
          <p className="demo-hf-links">
            <a href={spacePageUrl(space)} target="_blank" rel="noopener noreferrer">{t('openSpace')}</a>
            <button type="button" className="demo-hf-link" onClick={() => setPhase('idle')}>{t('close')}</button>
          </p>
        </>
      )}
    </article>
  );
};

interface TryProps { space: string; onBusy: (busy: boolean) => void; onFail: (error: unknown) => void }

const ImageTry: React.FC<TryProps> = ({ space, onBusy, onFail }) => {
  const { t } = useTranslation('demo-hf');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; seed?: number; note?: string } | null>(null);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || busy) return;
    setBusy(true); onBusy(true);
    try {
      const out = await generateImage(space, text);
      setResult(out);
      imageStore.set(out.url);
      onBusy(false);
    } catch (error) {
      onFail(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="demo-hf-form" onSubmit={run}>
      <h3>{t('image.title')}</h3>
      <label className="demo-hf-label" htmlFor="hf-image-prompt">{t('image.label')}</label>
      <textarea id="hf-image-prompt" dir="auto" rows={3} maxLength={600} value={prompt}
        placeholder={t('image.placeholder')} onChange={(e) => setPrompt(e.target.value)} data-testid="hf-image-prompt" />
      <button type="submit" className="demo-create demo-hf-go" disabled={busy || !prompt.trim()} data-testid="hf-image-go">{t('image.go')}</button>
      {result && (
        <figure className="demo-hf-result">
          <img src={result.url} alt={t('image.alt')} data-testid="hf-image-result" />
          {(result.note || result.seed) && <figcaption dir="auto">{result.seed ? `${t('image.seed')} ${result.seed}` : ''}{result.note ? ` · ${result.note}` : ''}</figcaption>}
        </figure>
      )}
    </form>
  );
};

const ModelTry: React.FC<TryProps> = ({ space, onBusy, onFail }) => {
  const { t } = useTranslation('demo-hf');
  const generated = useSyncExternalStore(imageStore.subscribe, imageStore.get, imageStore.get);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; info?: string } | null>(null);

  const run = async (source: File | string) => {
    if (busy) return;
    setBusy(true); onBusy(true);
    try {
      setResult(await imageTo3d(space, source));
      onBusy(false);
    } catch (error) {
      onFail(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="demo-hf-form">
      <h3>{t('character.title')}</h3>
      <label className="demo-hf-label" htmlFor="hf-3d-file">{t('character.label')}</label>
      <input id="hf-3d-file" type="file" accept="image/png,image/jpeg,image/webp"
        onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="hf-3d-file" />
      <div className="demo-hf-row">
        <button type="button" className="demo-create demo-hf-go" disabled={busy || !file} onClick={() => file && run(file)} data-testid="hf-3d-go">{t('character.go')}</button>
        {generated && <button type="button" className="demo-ghost" disabled={busy} onClick={() => run(generated)} data-testid="hf-3d-chain">{t('character.useImage')}</button>}
      </div>
      {result && (
        <div className="demo-hf-result">
          <Suspense fallback={null}><ModelViewer src={result.url} label={t('character.model')} /></Suspense>
          <p className="demo-hf-links">
            <a href={result.url} download="sina-3d.glb" data-testid="hf-3d-download">{t('character.download')}</a>
            {result.info && <span dir="auto"> · {result.info}</span>}
          </p>
        </div>
      )}
    </div>
  );
};

export default HfLiveCard;
