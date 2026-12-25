import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { OPEN_GUIDE_EVENT, consumeOpenRequest } from './guideBus';
import { useTranslation } from 'react-i18next';
import SinaOrb from './SinaOrb';
import {
  CHIP_ROUTES, FORM_SELECTOR, PHONE_QUERY, anyOnScreen, GuideChip, GuideMood, guideHidden, guideLine, guideScript, writeGuideSession,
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
 * The SINA guide: a small orb docked in the corner; a tap opens a compact bubble that greets, tells what the platform makes, asks what to build,
 * and offers one-tap chips into each world. Fully keyboard and screen-reader
 * usable; the typewriter is visual only (the full line is announced once).
 */
const SinaGuide: React.FC<{ routeFor?: (chip: GuideChip) => string }> = ({ routeFor }) => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const script = useMemo(() => guideScript(location.pathname), [location.pathname]);
  const reduced = useMemo(prefersReducedMotion, []);
  // Docked and collapsed by default (2026-12-21): the guide opens only on a tap,
  // so it never sits over a call to action and never shows an empty bubble.
  const [open, setOpen] = useState(false);
  // On phones the dock tucks away whenever an early-access form or the
  // coming-soon dialog is on screen, so nothing ever covers the form.
  const [tucked, setTucked] = useState(false);
  const [lineIdx, setLineIdx] = useState(0);
  const [mood, setMood] = useState<GuideMood>('idle');
  const [speaking, setSpeaking] = useState(false);
  const timers = useRef<number[]>([]);
  const fa = i18n.language.startsWith('fa');

  // "AI Chat" card on the home: open on request (also when the request came before we mounted).
  useEffect(() => {
    const on = () => { if (consumeOpenRequest()) { setOpen(true); setLineIdx(0); } };
    on();
    window.addEventListener(OPEN_GUIDE_EVENT, on);
    return () => window.removeEventListener(OPEN_GUIDE_EVENT, on);
  }, []);

  const clearTimers = () => { timers.current.forEach((h) => window.clearTimeout(h)); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const lines = script.lines;
  const line = guideLine(lines[lineIdx], (k) => t(`guide.lines.${k}`), t('guide.lines.greet'));
  const isLast = lineIdx >= lines.length - 1;

  // Restart the script when the surface or language changes.
  useEffect(() => { setLineIdx(0); }, [location.pathname, i18n.language]);

  // A short wave on open, then calm.
  useEffect(() => {
    clearTimers();
    if (!open || reduced) { setMood('idle'); return undefined; }
    setMood('wave');
    later(() => setMood(isLast ? 'think' : 'idle'), 1100);
    return clearTimers;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lineIdx, isLast, reduced]);

  // Scrolling on means the visitor is busy with the page: fold back into the dock.
  useEffect(() => {
    if (!open) return undefined;
    const start = window.scrollY;
    const on = () => { if (Math.abs(window.scrollY - start) > 240) setOpen(false); };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [open]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const narrow = window.matchMedia(PHONE_QUERY);
    let raf = 0;
    const check = () => {
      raf = 0;
      const rects = Array.from(document.querySelectorAll(FORM_SELECTOR)).map((el) => el.getBoundingClientRect());
      const hit = narrow.matches && anyOnScreen(rects, window.innerHeight);
      setTucked(hit);
      if (hit) setOpen(false);
    };
    const schedule = () => { if (!raf) raf = window.requestAnimationFrame(check); };
    check();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      mo.disconnect();
    };
  }, [location.pathname]);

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

  const next = () => { if (!isLast) setLineIdx((i) => i + 1); };
  const back = () => { if (lineIdx > 0) setLineIdx((i) => i - 1); };

  const go = (chip: GuideChip) => {
    setMood('wave');
    const target = routeFor ? routeFor(chip) : CHIP_ROUTES[chip];
    later(() => { setOpen(false); navigate(target); }, reduced ? 0 : 320);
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

  if (guideHidden(location.pathname) || tucked) return null;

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
          <p id="sg-line" className="sg-line" aria-live="polite" key={`${location.pathname}-${lineIdx}`}>{line}</p>
          {isLast && (
            <div className="sg-chips" role="group" aria-label={t('guide.chipsLabel')}>
              {script.chips.map((c) => (
                <button key={c} type="button" className={`sg-chip sg-chip-${c}`} onClick={() => go(c)} data-testid={`guide-chip-${c}`}>
                  {t(`guide.chips.${c}`)}
                </button>
              ))}
            </div>
          )}
          <div className="sg-foot">
            <div className="sg-steps" aria-hidden="true">
              {lines.map((k, i) => <span key={k} className={i <= lineIdx ? 'is-on' : ''} />)}
            </div>
            {lineIdx > 0 && <button type="button" className="sg-next sg-back" onClick={back}>{t('guide.back')}</button>}
            {!isLast && <button type="button" className="sg-next" onClick={next} data-testid="guide-next">{t('guide.next')}</button>}
          </div>
        </section>
      )}
      <button
        type="button"
        className="sg-launch"
        onClick={() => (open ? close() : (setOpen(true), setLineIdx(0)))}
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
