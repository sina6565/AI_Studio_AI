import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * "Continue with Google" through Google Identity Services. The GIS script is
 * only loaded when the backend reports a Google client id; otherwise a
 * disabled look-alike button with a "soon" badge is shown, so the panel keeps
 * its shape without promising something that does not work yet.
 */

interface GoogleIdApi {
  initialize: (options: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: string; locale?: string }) => void;
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
}

declare global {
  interface Window { google?: { accounts?: { id?: GoogleIdApi } } }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let gisPromise: Promise<void> | null = null;

export function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => { gisPromise = null; reject(new Error('gis')); };
    document.head.appendChild(script);
  });
  return gisPromise;
}

export const GoogleGlyph: React.FC = () => (
  <svg className="sx-icon" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

export interface GoogleButtonProps {
  clientId: string | null;
  disabled?: boolean;
  onCredential: (credential: string) => void;
}

const GoogleButton: React.FC<GoogleButtonProps> = ({ clientId, disabled = false, onCredential }) => {
  const { t, i18n } = useTranslation();
  const slot = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  callback.current = onCredential;

  useEffect(() => {
    if (!clientId) return undefined;
    let alive = true;
    loadGoogleIdentity()
      .then(() => {
        const api = window.google?.accounts?.id;
        if (!alive || !api || !slot.current) return;
        api.initialize({
          client_id: clientId,
          callback: (response) => { if (response.credential) callback.current(response.credential); },
          locale: i18n.language.startsWith('fa') ? 'fa' : 'en',
        });
        const width = Math.min(400, Math.max(220, Math.round(slot.current.getBoundingClientRect().width || 320)));
        api.renderButton(slot.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width, logo_alignment: 'center' });
        setReady(true);
      })
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [clientId, i18n.language]);

  if (!clientId || failed) {
    return (
      <button type="button" className="sx-btn sx-btn-white sx-btn-block sx-google-off" disabled aria-describedby="sx-google-soon" data-testid="google-soon">
        <GoogleGlyph />
        <span>{t('authPanel.google')}</span>
        <span id="sx-google-soon" className="sx-badge">{failed ? t('authPanel.googleUnavailable') : t('authPanel.soon')}</span>
      </button>
    );
  }
  return (
    <div className={`sx-google-slot ${disabled ? 'is-disabled' : ''}`} aria-busy={!ready} data-testid="google-live">
      <div ref={slot} />
      {!ready && (
        <div className="sx-btn sx-btn-white sx-btn-block" aria-hidden="true"><GoogleGlyph /><span>{t('authPanel.google')}</span></div>
      )}
    </div>
  );
};

export default GoogleButton;
