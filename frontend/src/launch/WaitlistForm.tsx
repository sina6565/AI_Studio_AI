import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { IS_DEMO_BUILD } from '../demo/config';
import './launch.css';

type Status = 'idle' | 'sending' | 'joined' | 'invalid' | 'consent' | 'error' | 'rate' | 'soon' | 'demo';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * "Get free early access": POST /api/v1/waitlist (stored only, never emailed).
 * `website` is a honeypot hidden from people. The static demo has no backend,
 * so it shows a notice instead of sending.
 */
const WaitlistForm: React.FC<{ source: 'hero' | 'launch' | 'explore' | 'footer'; demo?: boolean; compact?: boolean }> = ({ source, demo = IS_DEMO_BUILD, compact = false }) => {
  const { t, i18n } = useTranslation();
  const uid = useId().replace(/:/g, '');
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>('idle');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) { setStatus('invalid'); return; }
    if (!consent) { setStatus('consent'); return; }
    if (demo) { setStatus('demo'); return; }
    setStatus('sending');
    try {
      await apiClient.joinWaitlist({
        email: email.trim(),
        locale: i18n.language.startsWith('fa') ? 'fa' : 'en',
        source,
        consent: true,
        ...(trap ? { website: trap } : {}),
      });
      setStatus('joined');
    } catch (error) {
      const code = (error as { response?: { status?: number } })?.response?.status;
      // 503 = the list isn't open yet (database not connected) or briefly busy.
      setStatus(code === 429 ? 'rate' : code === 503 ? 'soon' : 'error');
    }
  };

  if (status === 'joined') {
    return (
      <div className="lc-form is-done" role="status" data-testid="waitlist-joined">
        <span className="lc-done-orb" aria-hidden="true">✦</span>
        <strong>{t('campaign.form.joinedTitle')}</strong>
        <span>{t('campaign.form.joinedBody')}</span>
      </div>
    );
  }

  return (
    <form className={`lc-form ${compact ? 'is-compact' : ''}`} onSubmit={submit} noValidate aria-labelledby={`${uid}-t`} data-testid={`waitlist-form-${source}`}>
      <strong id={`${uid}-t`} className={compact ? 'lc-sr' : 'lc-form-title'}>{t('campaign.form.title')}</strong>
      {!compact && <span className="lc-form-sub">{t('campaign.form.sub')}</span>}
      <div className="lc-form-row">
        <label className="lc-sr" htmlFor={`${uid}-email`}>{t('campaign.form.emailLabel')}</label>
        <input
          id={`${uid}-email`} name="email" type="email" dir="ltr" autoComplete="email" inputMode="email" maxLength={254}
          placeholder={t('campaign.form.placeholder')} value={email}
          onChange={(e) => { setEmail(e.target.value); if (status !== 'sending') setStatus('idle'); }}
          aria-invalid={status === 'invalid'} aria-describedby={status !== 'idle' ? `${uid}-msg` : undefined}
          data-testid="waitlist-email"
        />
        <button type="submit" className="lc-btn-gold" disabled={status === 'sending'} data-testid="waitlist-submit">
          {status === 'sending' ? t('campaign.form.sending') : t('campaign.form.cta')}
        </button>
      </div>
      <label className={`lc-consent ${status === 'consent' ? 'is-invalid' : ''}`}>
        <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); if (status === 'consent') setStatus('idle'); }} aria-invalid={status === 'consent'} data-testid="waitlist-consent" />
        <span>
          {t('campaign.form.consentPre')} <Link to="/privacy" target="_blank" rel="noopener">{t('campaign.form.privacy')}</Link> {t('campaign.form.consentPost')}
        </span>
      </label>
      {/* Honeypot: hidden from people and screen readers; bots fill it. */}
      <label className="lc-trap" aria-hidden="true">
        <span>{t('campaign.form.trap')}</span>
        <input name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
      </label>
      {status !== 'idle' && status !== 'sending' && (
        <span id={`${uid}-msg`} className={`lc-form-msg ${status === 'demo' || status === 'soon' ? 'is-info' : ''}`} role={status === 'demo' || status === 'soon' ? 'status' : 'alert'}>
          {t(`campaign.form.${status}`)}
        </span>
      )}
      <small className="lc-form-note">{t('campaign.form.note')}</small>
    </form>
  );
};

export default WaitlistForm;
