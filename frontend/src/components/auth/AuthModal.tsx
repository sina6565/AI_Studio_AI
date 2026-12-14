import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AuthPanel from './AuthPanel';
import { AuthMode, OPEN_AUTH_EVENT, OpenAuthDetail } from './authModal';
import { safeRedirect } from './validation';
import '../../theme/cosmic.css';
import './auth.css';

/**
 * App-wide sign-in modal. Mounted once; opened with openAuthModal() from
 * anywhere (header Login button, locked actions, the landing page).
 */
const AuthModal: React.FC<{ pending?: OpenAuthDetail | null }> = ({ pending = null }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(Boolean(pending));
  const [mode, setMode] = useState<AuthMode>(pending?.mode || 'login');
  const [redirect, setRedirect] = useState<string | undefined>(pending?.redirect);
  const dialog = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<Element | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    if (lastFocus.current instanceof HTMLElement) lastFocus.current.focus();
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenAuthDetail>).detail || {};
      lastFocus.current = document.activeElement;
      setMode(detail.mode || 'login');
      setRedirect(detail.redirect);
      setOpen(true);
    };
    window.addEventListener(OPEN_AUTH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_AUTH_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => dialog.current?.querySelector<HTMLElement>('input, button')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, close]);

  // Close on navigation (e.g. the Earn credits button inside the panel).
  const firstPath = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname !== firstPath.current) setOpen(false);
    firstPath.current = location.pathname;
  }, [location.pathname]);

  if (!open) return null;
  return (
    <div className="sx-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} data-testid="auth-modal">
      <div className="sx-modal" role="dialog" aria-modal="true" aria-label={t('authPanel.dialogLabel')} ref={dialog}>
        <button type="button" className="sx-modal-close" onClick={close} aria-label={t('common.close')}>✕</button>
        <AuthPanel
          compact
          initialMode={mode}
          onSuccess={() => {
            setOpen(false);
            navigate(safeRedirect(redirect, location.pathname === '/' || location.pathname === '/login' ? '/dashboard' : location.pathname + location.search));
          }}
        />
      </div>
    </div>
  );
};

export default AuthModal;
