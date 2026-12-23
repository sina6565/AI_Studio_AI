import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandLogo from '../components/brand/BrandLogo';
import LanguageToggle from '../components/LanguageToggle';
import { normalizeLanguage } from '../i18n/language';
import {
  DemoLang, DemoManifest, DemoPreset, contentUrl, demoContentBase, formatBytes, gameFor, presetLabel, loadDemoManifest, localizeDigits,
} from './manifest';
import { wavPeaks } from './wav';
import { registerDemoStrings } from './strings';
import { REPO_URL } from './config';
import { HfLiveCard } from './HfTryPanel';
import './showcase.css';

const ModelViewer = React.lazy(() => import('./ModelViewer'));

registerDemoStrings();

const BASE = demoContentBase(import.meta.env.BASE_URL || '/');
const STEP_KEYS = ['plan', 'game', 'music', 'sfx', 'model', 'voice', 'site'] as const;
type StepKey = typeof STEP_KEYS[number];

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useLang(): DemoLang {
  const { i18n } = useTranslation();
  return normalizeLanguage(i18n.language) === 'fa' ? 'fa' : 'en';
}

/* ---------------------------------------------------------------- audio */

const WavePlayer: React.FC<{ src: string; label: string; compact?: boolean }> = ({ src, label, compact }) => {
  const { t } = useTranslation('demo');
  const audio = useRef<HTMLAudioElement>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch(src).then((r) => r.arrayBuffer()).then((buf) => { if (alive) setPeaks(wavPeaks(buf, compact ? 32 : 56)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [src, compact]);

  useEffect(() => {
    const el = audio.current;
    if (!el) return undefined;
    const onTime = () => setProgress(el.duration ? el.currentTime / el.duration : 0);
    const onEnd = () => { setPlaying(false); setProgress(0); };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('ended', onEnd);
    el.addEventListener('pause', onPause);
    el.addEventListener('play', onPlay);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('ended', onEnd);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('play', onPlay);
    };
  }, []);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      // One sound at a time across the page.
      document.querySelectorAll('audio').forEach((other) => { if (other !== el) other.pause(); });
      void el.play().catch(() => undefined);
    } else el.pause();
  };

  return (
    <div className={`demo-wave ${compact ? 'is-compact' : ''} ${playing ? 'is-playing' : ''}`}>
      <button type="button" className="demo-wave-btn" onClick={toggle} aria-label={`${playing ? t('music.pause') : t('music.play')}: ${label}`}>
        <span className={playing ? 'demo-icon-pause' : 'demo-icon-play'} aria-hidden="true" />
      </button>
      <div className="demo-wave-bars" aria-hidden="true" dir="ltr">
        {(peaks.length ? peaks : Array.from({ length: compact ? 32 : 56 }, () => 0.15)).map((p, i, all) => (
          <span key={i} style={{ height: `${Math.max(8, p * 100)}%` }} className={i / all.length <= progress ? 'is-on' : ''} />
        ))}
      </div>
      <audio ref={audio} src={src} preload="none" />
    </div>
  );
};

/* ---------------------------------------------------------------- cards */

const Card: React.FC<{ kind: string; title: string; index: number; children: React.ReactNode; wide?: boolean }> = ({ kind, title, index, children, wide }) => (
  <section className={`demo-card demo-card-${kind} ${wide ? 'is-wide' : ''}`} style={{ '--i': index } as React.CSSProperties} aria-label={title}>
    <header className="demo-card-head">
      <span className={`demo-card-glyph glyph-${kind}`} aria-hidden="true" />
      <h3>{title}</h3>
    </header>
    {children}
  </section>
);

const Meta: React.FC<{ rows: Array<[string, React.ReactNode]> }> = ({ rows }) => (
  <dl className="demo-meta">
    {rows.map(([k, v]) => (
      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
    ))}
  </dl>
);

const GameCard: React.FC<{ preset: DemoPreset; lang: DemoLang; index: number }> = ({ preset, lang, index }) => {
  const { t } = useTranslation('demo');
  const game = gameFor(preset, lang);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { setPlaying(false); }, [preset.id, lang]);
  if (!game) return null;
  const src = contentUrl(BASE, game.path);
  return (
    <Card kind="game" title={t('game.title')} index={index} wide>
      <div className="demo-game">
        {playing ? (
          <iframe
            className="demo-game-frame"
            src={src}
            title={game.title || t('game.title')}
            // First-party build output from the same Pages site (Godot needs its own origin for
            // focus + service-worker checks), so no sandbox here; generated websites stay sandboxed.
            allow="autoplay; gamepad; fullscreen; focus-without-user-activation"
          />
        ) : (
          <button type="button" className="demo-game-poster" onClick={() => setPlaying(true)} data-testid="demo-play-game">
            <span className="demo-game-title" dir="auto">{game.title}</span>
            <span className="demo-play-ring" aria-hidden="true"><span className="demo-icon-play" /></span>
            <span className="demo-game-cta">{t('game.play')}</span>
          </button>
        )}
      </div>
      <div className="demo-badges">
        {game.selfTest && <span className="demo-badge is-ok">✓ {t('game.selfTest')}</span>}
        {game.soakClean && <span className="demo-badge is-ok">✓ {t('game.soak')}</span>}
        <span className="demo-badge">{game.genre}</span>
        {typeof game.buildScore === 'number' && <span className="demo-badge">score {localizeDigits(game.buildScore, lang)}</span>}
        <a className="demo-badge is-link" href={src} target="_blank" rel="noopener noreferrer">↗ {t('game.fullscreen')}</a>
      </div>
      <p className="demo-fine">{t('game.note')} · {t('game.controls')}</p>
      <Meta rows={[
        [t('prompt'), <span dir="auto" key="p">“{game.prompt}”</span>],
        [t('buildTime'), `${localizeDigits((game.ms / 1000).toFixed(1), lang)} s · ${game.engine || 'Godot 4'}`],
        ['pck', formatBytes(game.bytes)],
      ]} />
    </Card>
  );
};

const MusicCard: React.FC<{ preset: DemoPreset; lang: DemoLang; index: number }> = ({ preset, lang, index }) => {
  const { t } = useTranslation('demo');
  const m = preset.outputs.audio.music;
  return (
    <Card kind="music" title={t('music.title')} index={index}>
      <WavePlayer src={contentUrl(BASE, m.path)} label={t('music.title')} />
      <div className="demo-badges">
        <span className="demo-badge">{t('music.mood')}: {m.mood}</span>
        <span className="demo-badge">{localizeDigits(m.bpm, lang)} {t('music.bpm')}</span>
        <span className="demo-badge">{localizeDigits(m.duration.toFixed(0), lang)} s</span>
      </div>
      <Meta rows={[
        [t('prompt'), <span dir="ltr" key="p">“{m.prompt}”</span>],
        [t('provider'), m.provider],
        [t('buildTime'), `${localizeDigits(m.ms, lang)} ms (CPU)`],
      ]} />
    </Card>
  );
};

const SfxCard: React.FC<{ preset: DemoPreset; index: number }> = ({ preset, index }) => {
  const { t } = useTranslation('demo');
  return (
    <Card kind="sfx" title={t('sfx.title')} index={index}>
      <ul className="demo-sfx">
        {preset.outputs.audio.sfx.map((s) => (
          <li key={s.path}>
            <WavePlayer src={contentUrl(BASE, s.path)} label={s.kind} compact />
            <span className="demo-sfx-name">{s.kind}</span>
          </li>
        ))}
      </ul>
      <p className="demo-fine">sina-procedural-audio · {preset.outputs.audio.sfx.map((s) => `“${s.prompt}”`).join(' · ')}</p>
    </Card>
  );
};

const ModelCard: React.FC<{ preset: DemoPreset; lang: DemoLang; index: number }> = ({ preset, lang, index }) => {
  const { t } = useTranslation('demo');
  const m = preset.outputs.model;
  const src = contentUrl(BASE, m.path);
  return (
    <Card kind="model" title={t('model.title')} index={index}>
      <Suspense fallback={<div className="demo-model is-loading" />}>
        <ModelViewer src={src} label={`${t('model.title')}: ${m.prompt}`} />
      </Suspense>
      <div className="demo-badges">
        <span className="demo-badge">{m.kind}</span>
        <span className="demo-badge">{localizeDigits(m.triangles.toLocaleString('en-US'), lang)} {t('model.triangles')}</span>
        <span className="demo-badge">{formatBytes(m.bytes)}</span>
        <a className="demo-badge is-link" href={src} download>⤓ {t('model.download')}</a>
      </div>
      <p className="demo-fine">{t('model.drag')}</p>
      <Meta rows={[
        [t('prompt'), <span dir="ltr" key="p">“{m.prompt}”</span>],
        [t('provider'), `${m.provider} (CPU)`],
        [t('buildTime'), `${localizeDigits(m.ms, lang)} ms`],
      ]} />
    </Card>
  );
};

const VoiceCard: React.FC<{ preset: DemoPreset; index: number }> = ({ preset, index }) => {
  const { t } = useTranslation('demo');
  const v = preset.outputs.voice;
  return (
    <Card kind="voice" title={t('voice.title')} index={index}>
      {v.available ? (
        <>
          <blockquote className="demo-quote" dir="rtl" lang="fa">{v.text}</blockquote>
          <WavePlayer src={contentUrl(BASE, v.path)} label={t('voice.title')} />
          <p className="demo-fine">Piper TTS · {v.voice}</p>
        </>
      ) : (
        <p className="demo-fine">{t('voice.unavailable')}</p>
      )}
    </Card>
  );
};

const SiteCard: React.FC<{ preset: DemoPreset; lang: DemoLang; index: number }> = ({ preset, lang, index }) => {
  const { t } = useTranslation('demo');
  const site = preset.outputs.site?.[lang];
  if (!site) return null;
  const src = contentUrl(BASE, site.path);
  return (
    <Card kind="site" title={t('site.title')} index={index} wide>
      <div className="demo-browser">
        <div className="demo-browser-bar" aria-hidden="true"><i /><i /><i /><span>{site.path.split('/').pop()}</span></div>
        <iframe className="demo-site-frame" src={src} title={t('site.title')} sandbox="" />
      </div>
      <div className="demo-badges">
        <a className="demo-badge is-link" href={src} target="_blank" rel="noopener noreferrer">↗ {t('site.open')}</a>
        <span className="demo-badge">{formatBytes(site.bytes)} · static HTML</span>
      </div>
      <p className="demo-fine">{site.generator} · {t('site.engine')}</p>
    </Card>
  );
};

const PlanCard: React.FC<{ preset: DemoPreset; index: number }> = ({ preset, index }) => {
  const { t } = useTranslation('demo');
  return (
    <Card kind="plan" title={t('plan.title')} index={index}>
      <Meta rows={[
        [t('plan.genre'), preset.plan.genre || '—'],
        [t('plan.mood'), `${preset.plan.musicMood} · ${preset.plan.bpm} BPM`],
        [t('plan.kind'), preset.plan.modelKind || '—'],
        [t('plan.languages'), 'English · فارسی'],
      ]} />
      <p className="demo-fine">{t('plan.honest')}</p>
    </Card>
  );
};

const ComingSoon: React.FC = () => {
  const { t } = useTranslation('demo');
  return (
    <section className="demo-soon" aria-labelledby="demo-soon-title">
      <h2 id="demo-soon-title">{t('soon.title')}</h2>
      <p className="demo-lead">{t('soon.lead')}</p>
      <div className="demo-soon-grid">
        {(['image', 'video', 'character'] as const).map((k) => {
          const body = (
            <>
              <span className="demo-badge is-soon">{t('soon.badge')}</span>
              <h3>{t(`soon.${k}.name`)}</h3>
              <p>{t(`soon.${k}.arch`)}</p>
            </>
          );
          // Image and 3D can run live on the free SINA Hugging Face Spaces (see docs/HF_SPACES.md).
          return k === 'video'
            ? <article key={k} className={`demo-soon-card soon-${k}`}>{body}</article>
            : <HfLiveCard key={k} kind={k} className={`demo-soon-card soon-${k}`}>{body}</HfLiveCard>;
        })}
      </div>
    </section>
  );
};

/* ---------------------------------------------------------------- page */

const ShowcasePage: React.FC = () => {
  const { t } = useTranslation('demo');
  const lang = useLang();
  const [manifest, setManifest] = useState<DemoManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const [typed, setTyped] = useState('');
  const [phase, setPhase] = useState<'idle' | 'typing' | 'building' | 'done'>('idle');
  const [step, setStep] = useState(-1);
  const [custom, setCustom] = useState(false);
  const [edited, setEdited] = useState(false);
  const outputsRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    document.title = lang === 'fa' ? 'سینا AI استودیو — دموی عمومی (پیش‌نمایش)' : 'SINA AI STUDIO — Public Demo (Preview)';
  }, [lang]);

  useEffect(() => {
    loadDemoManifest(BASE).then(setManifest).catch((e: Error) => setError(e.message));
  }, []);

  const clearTimers = () => { timers.current.forEach((id) => window.clearTimeout(id)); timers.current = []; };
  useEffect(() => clearTimers, []);

  const preset = manifest?.presets[selected] || null;
  const fullPrompt = preset ? preset.prompt[lang] : '';

  const typeIn = useCallback((text: string) => {
    clearTimers();
    setCustom(false);
    setEdited(false);
    if (prefersReducedMotion()) { setTyped(text); setPhase('idle'); return; }
    setPhase('typing');
    const chars = Array.from(text);
    const each = Math.max(12, Math.min(28, 1100 / chars.length));
    chars.forEach((_, i) => {
      timers.current.push(window.setTimeout(() => {
        setTyped(chars.slice(0, i + 1).join(''));
        if (i === chars.length - 1) setPhase('idle');
      }, i * each));
    });
  }, []);

  // New preset or language: retype the prompt and hide the old universe.
  useEffect(() => {
    if (!preset) return;
    setStep(-1);
    typeIn(fullPrompt);
  }, [preset, fullPrompt, typeIn]);

  const activeSteps = useMemo<StepKey[]>(() => {
    if (!preset) return [];
    return STEP_KEYS.filter((k) => (k === 'game' ? !!preset.outputs.game : k === 'site' ? !!preset.outputs.site : k === 'voice' ? preset.outputs.voice.available : true));
  }, [preset]);

  const create = () => {
    if (!preset) return;
    // Only a prompt the visitor wrote themselves is "custom"; a half-typed preset just completes.
    if (edited && typed.trim() !== fullPrompt.trim()) { setCustom(true); return; }
    clearTimers();
    setTyped(fullPrompt);
    setCustom(false);
    setPhase('building');
    setStep(0);
    const per = prefersReducedMotion() ? 0 : 340;
    activeSteps.forEach((_, i) => {
      timers.current.push(window.setTimeout(() => setStep(i + 1), per * (i + 1)));
    });
    timers.current.push(window.setTimeout(() => {
      setPhase('done');
      outputsRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }, per * (activeSteps.length + 1)));
  };

  let index = 0;
  const next = () => { index += 1; return index; };

  return (
    <div className="demo-page" data-testid="demo-showcase">
      <div className="demo-ribbon" role="note">
        <strong>{t('ribbon')}</strong><span>{t('ribbonNote')}</span>
      </div>
      <header className="demo-top">
        <BrandLogo size={34} to="/" />
        <nav className="demo-top-actions">
          <Link className="demo-ghost" to="/">{t('back')}</Link>
          <LanguageToggle compact />
        </nav>
      </header>

      <main>
        <section className="demo-hero">
          <p className="demo-kicker">{t('heroKicker')}</p>
          <h1 className="demo-title">{t('heroTitle')}</h1>
          <p className="demo-lead">{t('heroLead')}</p>

          <div className={`demo-console phase-${phase}`}>
            <label htmlFor="demo-prompt" className="demo-console-label">{t('promptLabel')}</label>
            <div className="demo-console-box">
              <textarea
                id="demo-prompt"
                dir="auto"
                rows={3}
                value={typed}
                onChange={(e) => { clearTimers(); setPhase('idle'); setTyped(e.target.value); setEdited(true); setCustom(false); }}
                data-testid="demo-prompt"
              />
              <button
                type="button"
                className="demo-create"
                onClick={create}
                disabled={!preset || phase === 'building'}
                data-testid="demo-create"
              >
                <span className="demo-create-spark" aria-hidden="true" />
                {phase === 'building' ? t('creating') : t('create')}
              </button>
            </div>
            {custom && <p className="demo-custom-note" role="status">{lang === 'fa'
              ? 'این پیش‌نمایش ایستا فقط ایده‌های آماده را بازپخش می‌کند. پرامپت دلخواه در استودیوی کامل اجرا می‌شود؛ یکی از ایده‌های زیر را انتخاب کنید.'
              : 'This static preview can only replay its prepared ideas. Your own prompts run in the full studio — pick one of the ideas below.'}</p>}
            <p className="demo-console-label">{t('presetsLabel')}</p>
            <div className="demo-presets" role="list">
              {(manifest?.presets || []).map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  role="listitem"
                  className={`demo-chip chip-${p.id} ${i === selected ? 'is-active' : ''}`}
                  aria-pressed={i === selected}
                  onClick={() => { if (i === selected) typeIn(p.prompt[lang]); else setSelected(i); }}
                  data-testid={`demo-preset-${p.id}`}
                  dir="auto"
                >
                  {presetLabel(p, lang)}
                </button>
              ))}
            </div>
            <p className="demo-fine">{t('replayNote')}</p>
          </div>

          {preset && step >= 0 && (
            <ol className="demo-steps" aria-label={t('pipeline')}>
              {activeSteps.map((k, i) => (
                <li key={k} className={i < step ? 'is-done' : i === step ? 'is-active' : ''}>
                  <span className="demo-step-dot" aria-hidden="true" />{t(`steps.${k}`)}
                </li>
              ))}
            </ol>
          )}
        </section>

        {error && (
          <section className="demo-error" role="alert">
            <h2>{t('errorTitle')}</h2>
            <p>{t('errorBody')}</p>
          </section>
        )}

        <div ref={outputsRef} className="demo-outputs-anchor" />
        {preset && phase === 'done' && (
          <section className={`demo-outputs preset-${preset.id}`} aria-label={t('outputs')} data-testid="demo-outputs">
            <h2 className="demo-section-title">{t('outputs')}</h2>
            <div className="demo-grid">
              <GameCard preset={preset} lang={lang} index={next()} />
              <MusicCard preset={preset} lang={lang} index={next()} />
              <ModelCard preset={preset} lang={lang} index={next()} />
              <VoiceCard preset={preset} index={next()} />
              <SfxCard preset={preset} index={next()} />
              <PlanCard preset={preset} index={next()} />
              <SiteCard preset={preset} lang={lang} index={next()} />
            </div>
          </section>
        )}

        <ComingSoon />

        <footer className="demo-footer">
          <h2>{t('footerTitle')}</h2>
          <p>{t('footer1')}</p>
          <p>{t('footer2')}</p>
          <h3>{t('credits')}</h3>
          <p className="demo-fine">{t('creditsBody')}</p>
          {manifest && (
            <p className="demo-fine" dir="ltr">
              {t('generatedAt')}: {new Date(manifest.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC
              {manifest.commit ? ` · ${manifest.commit.slice(0, 7)}` : ''}
            </p>
          )}
          <a className="demo-ghost" href={REPO_URL} target="_blank" rel="noopener noreferrer">{t('sourceCode')} ↗</a>
        </footer>
      </main>
    </div>
  );
};

export default ShowcasePage;
