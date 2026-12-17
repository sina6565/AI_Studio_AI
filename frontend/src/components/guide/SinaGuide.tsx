import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SinaOrb from './SinaOrb';
import {
  CHIP_ROUTES, GuideChip, GuideMood, guideHidden, guideScript, holdMs, readGuideSession, revealStep, writeGuideSession,
} from './guideScript';
import './guide.css';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function sessionStore(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}

/**
 * The SINA guide: greets, tells what the platform makes, asks what to build,
 * and offers one-tap chips into each world. Fully keyboard and screen-reader
 * usable; the typewriter is visual only (the full line is announced once).
 */
const SinaGuide: React.FC<{ routeFor?: (chip: GuideChip) => string }> = ({ routeFor }) => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const script = useMemo(() => guideScript(location.pathname), [location.pathname]);
  const reduced = useMemo(prefersReducedMotion, []);
  const [open, setOpen] = useState(false);
  const [lineIdx, setLineIdx] = useState(0);
  const [shown, setShown] = useState(0);
  const [mood, setMood] = useState<GuideMood>('idle');
  const [speaking, setSpeaking] = useState(false);
  const timers = useRef<number[]>([]);
  const fa = i18n.language.startsWith('fa');

  const clearTimers = () => { timers.current.forEach((h) => window.clearTimeout(h)); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const line = t(`guide.lines.${script.lines[lineIdx] || 'greet'}`);
  const isLast = lineIdx >= script.lines.length - 1;
  const typing = shown < line.length;

  // Auto-open once per session on home surfaces, after a short beat (never blocks first paint).
  useEffect(() => {
    const s = readGuideSession(sessionStore());
    if (!script.autoOpen || s.greeted || s.closed) return undefined;
    const h = window.setTimeout(() => {
      setOpen(true);
      setMood('wave');
      writeGuideSession(sessionStore(), { ...s, greeted: true });
    }, 1400);
    return () => window.clearTimeout(h);
  }, [script.autoOpen]);

  // Restart the script when the surface or language changes.
  useEffect(() => { setLineIdx(0); setShown(0); }, [location.pathname, i18n.language]);

  // Typewriter + mood + advance.
  useEffect(() => {
    clearTimers();
    if (!open) { setMood('idle'); return undefined; }
    if (reduced) {
      setShown(line.length);
      setMood('idle');
      return undefined;
    }
    if (typing) {
      // The first line opens with a wave, then the voice bars take over.
      const opening = lineIdx === 0 && shown === 0;
      setMood(opening ? 'wave' : 'talk');
      later(() => setShown((n) => Math.min(line.length, n + revealStep(line.length))), opening ? 900 : 28);
    } else {
      setMood(isLast ? 'think' : 'idle');
      if (!isLast) later(() => { setLineIdx((i) => i + 1); setShown(0); }, holdMs(line));
    }
    return clearTimers;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown, line, lineIdx, isLast, reduced]);

  useEffect(() => () => {
    clearTimers();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  const close = () => {
    setOpen(false);
    writeGuideSession(sessionStore(), { greeted: true, closed: true });
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const skip = () => {
    if (typing) setShown(line.length);
    else if (!isLast) { setLineIdx((i) => i + 1); setShown(0); }
  };

  const go = (chip: GuideChip) => {
    setMood('wave');
    const target = routeFor ? routeFor(chip) : CHIP_ROUTES[chip];
    later(() => { setOpen(false); navigate(target); }, reduced ? 0 : 420);
  };

  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const speak = useCallback(() => {
    if (!canSpeak) return;
    const synth = window.speechSynthesis;
    if (speaking) { synth.cancel(); setSpeaking(false); return; }
    const text = script.lines.map((k) => t(`guide.lines.${k}`)).join(' ');
    const u = new SpeechSynthesisUtterance(text);
    u.lang = fa ? 'fa-IR' : 'en-US';
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(fa ? 'fa' : 'en'));
    if (voice) u.voice = voice;
    u.rate = 1;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
  }, [canSpeak, fa, script.lines, speaking, t]);

  if (guideHidden(location.pathname)) return null;

  const orbMood: GuideMood = speaking ? 'talk' : mood;

  return (
    <div className={`sina-guide ${open ? 'is-open' : ''} ${reduced ? 'is-still' : ''}`} dir={fa ? 'rtl' : 'ltr'} data-testid="sina-guide">
      {open && (
        <section className="sg-bubble" role="dialog" aria-label={t('guide.label')} aria-describedby="sg-line">
          <header className="sg-head">
            <span className="sg-name">{t('guide.name')}</span>
            <span className="sg-role">{t('guide.role')}</span>
            <span className="sg-head-actions">
              {canSpeak && (
                <button type="button" className="sg-icon-btn" onClick={speak} aria-pressed={speaking} aria-label={speaking ? t('guide.stopVoice') : t('guide.playVoice')} title={speaking ? t('guide.stopVoice') : t('guide.playVoice')}>
                  {speaking ? '■' : '♪'}
                </button>
              )}
              <button type="button" className="sg-icon-btn" onClick={close} aria-label={t('guide.close')} title={t('guide.close')}>×</button>
            </span>
          </header>
          <p className="sg-line" onClick={skip} aria-hidden="true">
            {line.slice(0, shown)}
            {typing && <span className="sg-caret" />}
          </p>
          <p id="sg-line" className="sg-sr" aria-live="polite">{typing ? '' : line}</p>
          <div className="sg-progress" aria-hidden="true">
            {script.lines.map((k, i) => <span key={k} className={i <= lineIdx ? 'is-on' : ''} />)}
          </div>
          {(isLast || reduced) && (
            <div className="sg-chips" role="group" aria-label={t('guide.chipsLabel')}>
              {script.chips.map((c) => (
                <button key={c} type="button" className={`sg-chip sg-chip-${c}`} onClick={() => go(c)} data-testid={`guide-chip-${c}`}>
                  {t(`guide.chips.${c}`)}
                </button>
              ))}
            </div>
          )}
          {!isLast && !reduced && (
            <button type="button" className="sg-next" onClick={skip}>{t('guide.next')}</button>
          )}
        </section>
      )}
      <button
        type="button"
        className="sg-launch"
        onClick={() => (open ? close() : (setOpen(true), setLineIdx(0), setShown(0), setMood('wave')))}
        aria-expanded={open}
        aria-label={open ? t('guide.close') : t('guide.open')}
        data-testid="guide-launch"
      >
        <SinaOrb mood={open ? orbMood : 'idle'} className="sg-orb" />
        {!open && <span className="sg-ping" aria-hidden="true" />}
      </button>
    </div>
  );
};

export default SinaGuide;
