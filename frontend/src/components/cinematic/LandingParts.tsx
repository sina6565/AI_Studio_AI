import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BRAND } from '../../brand/logo';
import Icon from '../brand/Icons';
import apiClient from '../../services/api';
import { openAuthModal } from '../auth/authModal';
import { sfx } from './fx/sfx';

/* ------------------------------------------------------------------ */
/* Intro: promo-style logo reveal (light streak → chrome lockup → gold */
/* burst). Shown once per session; skipped for reduced motion.         */
/* ------------------------------------------------------------------ */
export function IntroReveal({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);
  const finish = React.useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    window.setTimeout(onDone, 700);
  }, [onDone]);
  useEffect(() => {
    // Safety net: never hold the page longer than the film (12 s) plus a beat.
    const id = window.setTimeout(finish, 13500);
    return () => window.clearTimeout(id);
  }, [finish]);
  return (
    <div className={`cine-intro cine-intro-film ${leaving ? 'is-leaving' : ''}`} role="presentation">
      <video
        className="cine-intro-video"
        poster={BRAND.promoPoster}
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={finish}
        onError={finish}
        aria-label={t('cine.promo.title')}
      >
        <source src={BRAND.promoWebm} type="video/webm" />
        <source src={BRAND.promoMp4} type="video/mp4" />
      </video>
      <button type="button" className="cine-intro-skip" onClick={finish}>
        {t('cine.intro.skip')}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Glass sign-in panel. Google is live only when GET /auth/providers  */
/* reports a client id (then it opens the shared sign-in modal, which */
/* renders the real Google button); otherwise it is marked "soon".    */
/* ------------------------------------------------------------------ */
export function LoginPanel({ className = '', onClose }: { className?: string; onClose?: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [agree, setAgree] = useState(false);
  const [googleOn, setGoogleOn] = useState(false);
  useEffect(() => {
    let alive = true;
    apiClient.getAuthProviders()
      .then((res) => { if (alive) setGoogleOn(Boolean(res?.success && res.data?.google?.clientId)); })
      .catch(() => { if (alive) setGoogleOn(false); });
    return () => { alive = false; };
  }, []);
  // The shared sign-in modal (#157) holds the real Google + email flows.
  const openModal = () => {
    onClose?.();
    openAuthModal({ mode: tab, redirect: '/dashboard' });
  };
  const go = () => {
    if (!agree) return;
    openModal();
  };
  return (
    <aside className={`cine-panel ${className}`} aria-label={t('cine.panel.login')}>
      {onClose && (
        <button type="button" className="cine-panel-close" onClick={onClose} aria-label={t('cine.panel.close')}>
          ×
        </button>
      )}
      <div className="cine-panel-head">
        <span className="cine-panel-welcome">{t('cine.panel.welcome')}</span>
        <span className="cine-panel-brand" dir="ltr">SINA AI STUDIO</span>
        <span className="cine-panel-tag">{t('cine.panel.tagline')}</span>
      </div>
      <div className="cine-tabs" role="tablist">
        {(['login', 'signup'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? 'is-on' : ''}
            onClick={() => setTab(k)}
          >
            <Icon name={k === 'login' ? 'user' : 'plus'} size={16} />
            {t(`cine.panel.${k}`)}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="cine-google"
        disabled={!googleOn}
        aria-disabled={!googleOn}
        onClick={googleOn ? openModal : undefined}
        data-testid={googleOn ? 'landing-google-live' : 'landing-google-soon'}
      >
        <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {t('cine.panel.google')}
        {!googleOn && <span className="cine-soon">{t('cine.panel.soon')}</span>}
      </button>
      <div className="cine-or"><span>{t('cine.panel.or')}</span></div>
      <label className="cine-phone">
        <span className="cine-phone-code" aria-hidden="true"><Icon name="phone" size={17} /></span>
        <input type="tel" placeholder={t('cine.panel.phone')} disabled aria-disabled="true" />
        <span className="cine-soon">{t('cine.panel.soon')}</span>
      </label>
      <button type="button" className="cine-continue" onClick={go} disabled={!agree}>
        {t('cine.panel.continue')}
        <Icon name="chevron" size={16} className="cine-continue-chev cine-flip-rtl" />
      </button>
      <label className="cine-terms">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>{t('cine.panel.terms')}</span>
      </label>
      <p className="cine-note">{t(googleOn ? 'cine.panel.altNoteGoogle' : 'cine.panel.altNote')}</p>
      <div className="cine-or"><span>{t('cine.panel.or')}</span></div>
      <button type="button" className="cine-earn" onClick={() => navigate('/earn-credits')}>
        <span className="cine-earn-ic" aria-hidden="true"><Icon name="play" size={12} /></span>
        {t('cine.panel.earn')}
        <Icon name="chevron" size={14} className="cine-earn-chev cine-flip-rtl" />
      </button>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Promo modal: the video loads only when opened; never autoplays with */
/* sound (muted autoplay, user unmutes with the native controls).      */
/* ------------------------------------------------------------------ */
export function PromoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="cine-modal" role="presentation" onClick={onClose}>
      <div className="cine-modal-box" role="dialog" aria-modal="true" aria-label={t('cine.promo.title')} onClick={(e) => e.stopPropagation()}>
        <video className="cine-video" poster={BRAND.promoPoster} controls playsInline muted autoPlay preload="none">
          <source src={BRAND.promoWebm} type="video/webm" />
          <source src={BRAND.promoMp4} type="video/mp4" />
        </video>
        <div className="cine-modal-bar">
          <span>{t('cine.promo.title')}</span>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('cine.promo.close')}>×</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Journey bar: space → planets → core → digital city → worlds → founder */
/* ------------------------------------------------------------------ */
export function JourneyBar({ stage, onJump, floating }: { stage: number; onJump: (i: number) => void; floating: boolean }) {
  const { t } = useTranslation();
  const raw = t('cine.journey.stages', { returnObjects: true });
  const stages = Array.isArray(raw) ? (raw as string[]) : [];
  const rawHints = t('cine.journey.hints', { returnObjects: true });
  const hints = Array.isArray(rawHints) ? (rawHints as string[]) : [];
  return (
    <nav className={`cine-journey ${floating ? 'is-floating' : ''}`} aria-label={t('cine.journey.label')}>
      <ol>
        {stages.map((s, i) => (
          <li key={s} className={i === stage ? 'is-now' : i < stage ? 'is-past' : ''}>
            <button type="button" onClick={() => onJump(i)} aria-current={i === stage ? 'step' : undefined}>
              <span className="cine-journey-dot" aria-hidden="true" />
              <span className="cine-journey-txt">
                {s}
                {hints[i] && <small className="cine-journey-hint">{hints[i]}</small>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Community icons — channels are not public yet, so they are inert.   */
/* ------------------------------------------------------------------ */
const ICONS: Record<string, React.ReactNode> = {
  YouTube: <path d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.8 15.1V8.9l5.8 3.1-5.8 3.1z" />,
  Discord: <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.6 19.6 0 0 0-4.9 1.4C.6 9 0 13.5.3 18a19.8 19.8 0 0 0 6 3l1.3-2a12.7 12.7 0 0 1-2-1l.5-.4a14 14 0 0 0 11.8 0l.5.4-2 1 1.3 2a19.7 19.7 0 0 0 6-3c.4-5.2-.7-9.6-3.4-13.6zM8.5 15.3c-1.2 0-2.1-1-2.1-2.3s.9-2.3 2.1-2.3 2.2 1 2.1 2.3c0 1.2-.9 2.3-2.1 2.3zm7 0c-1.2 0-2.1-1-2.1-2.3s.9-2.3 2.1-2.3 2.2 1 2.1 2.3c0 1.2-.9 2.3-2.1 2.3z" />,
  Telegram: <path d="M21.9 3.4 2.6 10.8c-1.3.5-1.3 1.3-.2 1.6l4.9 1.5 1.9 5.8c.2.6.4.9.9.9.4 0 .6-.2.9-.4l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.2-15c.3-1.3-.5-1.9-1.1-1.3zM9.6 14.1l8.9-5.6c.4-.3.8-.1.5.2l-7.6 6.9-.3 3.2-1.5-4.7z" />,
  Instagram: <path d="M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 3-3 3 3 0 0 1-3 3zm6-7.9a1.1 1.1 0 1 1-1.1-1.1A1.1 1.1 0 0 1 18 7.1zM21.9 8.2c-.1-1.5-.4-2.8-1.5-3.9S18 2.8 16.5 2.7C15 2.6 9 2.6 7.5 2.7 6 2.8 4.7 3.1 3.6 4.2S2.1 6.7 2 8.2c-.1 1.5-.1 6.1 0 7.6.1 1.5.4 2.8 1.5 3.9s2.4 1.4 3.9 1.5c1.5.1 7.5.1 9 0 1.5-.1 2.8-.4 3.9-1.5s1.4-2.4 1.5-3.9c.2-1.5.2-6.1.1-7.6z" />,
  X: <path d="M17.8 3h3.1l-6.8 7.8 8 10.2h-6.3l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.9L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" />,
};

export function Community() {
  const { t } = useTranslation();
  return (
    <div className="cine-community">
      <span className="cine-community-title">{t('cine.community.title')}</span>
      <ul>
        {Object.entries(ICONS).map(([name, path]) => (
          <li key={name}>
            <span className="cine-social" role="img" aria-label={`${name} — ${t('cine.community.soon')}`} title={`${name} — ${t('cine.community.soon')}`}>
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="currentColor">{path}</svg>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ambient sound — always off until the visitor turns it on.           */
/* ------------------------------------------------------------------ */
export function SoundToggle() {
  const { t } = useTranslation();
  const [on, setOn] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => {
    audio.current?.pause();
    sfx.setEnabled(false);
  }, []);
  const toggle = () => {
    if (!audio.current) {
      audio.current = new Audio('/brand/ambient.m4a');
      audio.current.loop = true;
      audio.current.volume = 0.28;
    }
    if (on) {
      audio.current.pause();
      sfx.setEnabled(false);
      setOn(false);
    } else {
      void audio.current.play().catch(() => setOn(false));
      // Story-beat cues (warp, world entry, UI) play only while sound is on.
      sfx.setEnabled(true);
      sfx.cue('ui-select');
      setOn(true);
    }
  };
  return (
    <button type="button" className={`cine-sound ${on ? 'is-on' : ''}`} onClick={toggle} aria-pressed={on} aria-label={on ? t('cine.sound.on') : t('cine.sound.off')} title={on ? t('cine.sound.on') : t('cine.sound.off')}>
      <span className="cine-sound-bars" aria-hidden="true"><i /><i /><i /><i /></span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* "Build a game" demo — placeholder until the playable demo ships.    */
/* Honest by design: no fake gameplay, just what is coming.            */
/* ------------------------------------------------------------------ */
export function GameDemoOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  const fa = i18n.language.startsWith('fa');
  const raw = t('cine.demo.points', { returnObjects: true });
  const points = Array.isArray(raw) ? (raw as string[]) : [];
  return createPortal(
    <div className={`cine-demo ${fa ? 'is-fa' : ''}`} dir={fa ? 'rtl' : 'ltr'} role="presentation" onClick={onClose}>
      <div className="cine-demo-box" role="dialog" aria-modal="true" aria-labelledby="cine-demo-title" onClick={(e) => e.stopPropagation()}>
        <span className="cine-demo-badge">{t('cine.demo.badge')}</span>
        <h2 id="cine-demo-title">{t('cine.demo.title')}</h2>
        <p>{t('cine.demo.body')}</p>
        <ul>
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="cine-demo-note">{t('cine.demo.note')}</p>
        <button ref={closeRef} type="button" className="cine-demo-close" onClick={onClose}>
          {t('cine.demo.close')}
        </button>
      </div>
    </div>,
    document.body,
  );
}
