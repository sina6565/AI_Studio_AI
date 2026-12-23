import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { OPEN_AUTH_EVENT } from '../components/auth/authModal';
import { CAMPAIGN_MODE } from '../launch/campaign';
import WaitlistForm from '../launch/WaitlistForm';
import { actionsLocked, OPEN_GUEST_GATE_EVENT, type GuestGateDetail } from './guest';
import BrandMark from '../brand/BrandMark';
import './explore.css';

/**
 * The glass modal a visitor sees when pressing an action (generate, build,
 * export …). During the launch campaign: "Coming soon — register your email
 * for early access" with the email form (no account sign-up). Outside the
 * campaign, for signed-out visitors: "Sign up free to use this", which opens
 * the normal auth modal (Terms/Privacy consent checkbox) and comes back here.
 */
const GuestGateModal: React.FC<{ campaign?: boolean }> = ({ campaign = CAMPAIGN_MODE }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [redirect, setRedirect] = useState<string | undefined>();
  const card = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<Element | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    if (lastFocus.current instanceof HTMLElement) lastFocus.current.focus();
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      if (!actionsLocked(apiClient.getToken(), campaign)) return;
      lastFocus.current = document.activeElement;
      setRedirect((event as CustomEvent<GuestGateDetail>).detail?.redirect);
      setOpen(true);
    };
    window.addEventListener(OPEN_GUEST_GATE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_GUEST_GATE_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    window.setTimeout(() => card.current?.querySelector<HTMLElement>('[data-autofocus], input[type=email]')?.focus(), 30);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => { setOpen(false); }, [location.pathname]);

  if (!open) return null;
  const back = redirect || location.pathname + location.search;
  const go = (mode: 'signup' | 'login') => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent(OPEN_AUTH_EVENT, { detail: { mode, redirect: back } }));
  };
  const k = campaign ? 'explore.soon' : 'explore.gate';

  return (
    <div className="gx-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} data-testid="guest-gate">
      <div className="gx-card" role="dialog" aria-modal="true" aria-labelledby="gx-title" ref={card}>
        <span className="gx-sheen" aria-hidden="true" />
        <button type="button" className="gx-close" onClick={close} aria-label={t('common.close')}>✕</button>
        <span className="gx-orb" aria-hidden="true"><BrandMark size={64} /></span>
        <span className="gx-kicker">{t(`${k}.kicker`)}</span>
        <h2 id="gx-title">{t(`${k}.title`)}</h2>
        <p>{t(`${k}.body`)}</p>
        {campaign ? (
          <div className="gx-form" data-testid="guest-gate-waitlist"><WaitlistForm source="explore" compact /></div>
        ) : (
          <>
        <ul className="gx-perks">
          {(['credits', 'worlds', 'keep'] as const).map((p) => <li key={p}>✦ {t(`explore.gate.perks.${p}`)}</li>)}
        </ul>
        <div className="gx-actions">
          <button type="button" className="gx-btn-gold" onClick={() => go('signup')} data-autofocus data-testid="guest-gate-signup">{t('explore.gate.signup')}</button>
          <button type="button" className="gx-btn-glass" onClick={close} data-testid="guest-gate-keep">{t('explore.gate.keep')}</button>
        </div>
        <button type="button" className="gx-link" onClick={() => go('login')}>{t('explore.gate.login')}</button>
          </>
        )}
        {campaign && <button type="button" className="gx-link" onClick={close} data-testid="guest-gate-keep">{t('explore.soon.keep')}</button>}
      </div>
    </div>
  );
};

export default GuestGateModal;
