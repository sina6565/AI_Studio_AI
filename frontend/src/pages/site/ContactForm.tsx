import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import { IS_DEMO_BUILD } from '../../demo/config';
import type { ContactTopic } from '../../components/legal/legalDocs';

type Field = 'name' | 'email' | 'message';
type Status = 'idle' | 'sending' | 'sent' | 'error' | 'rate' | 'demo';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Contact form for one topic. Posts to POST /api/v1/contact (stored, never
 * emailed). `website` is a honeypot hidden from people. In the static public
 * demo there is no backend, so it shows a friendly notice instead of sending.
 */
export function ContactForm({ topic, title, demo = IS_DEMO_BUILD }: { topic: ContactTopic; title: string; demo?: boolean }) {
  const { t, i18n } = useTranslation();
  const uid = useId().replace(/:/g, '');
  const [values, setValues] = useState({ name: '', email: '', organization: '', subject: '', message: '', website: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState<Status>('idle');
  const withOrg = topic === 'investment' || topic === 'partners' || topic === 'developers';

  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (k in errors) setErrors((prev) => ({ ...prev, [k]: undefined }));
  };

  const validate = () => {
    const next: Partial<Record<Field, string>> = {};
    if (!values.name.trim()) next.name = 'required';
    if (!values.email.trim()) next.email = 'required';
    else if (!EMAIL_RE.test(values.email.trim())) next.email = 'emailInvalid';
    if (!values.message.trim()) next.message = 'required';
    else if (values.message.trim().length < 10) next.message = 'tooShort';
    return next;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    if (demo) { setStatus('demo'); return; }
    setStatus('sending');
    try {
      await apiClient.sendContact({
        topic,
        name: values.name.trim(),
        email: values.email.trim(),
        message: values.message.trim(),
        ...(values.organization.trim() ? { organization: values.organization.trim() } : {}),
        ...(values.subject.trim() ? { subject: values.subject.trim() } : {}),
        language: i18n.language.startsWith('fa') ? 'fa' : 'en',
        ...(values.website ? { website: values.website } : {}),
      });
      setStatus('sent');
    } catch (error) {
      const code = (error as { response?: { status?: number } })?.response?.status;
      setStatus(code === 429 ? 'rate' : 'error');
    }
  };

  if (status === 'sent') {
    return (
      <div className="sp-form sp-glass sp-sent" role="status" data-testid="contact-sent">
        <span className="sp-sent-orb" aria-hidden="true" />
        <h2>{t('sitePages.form.sentTitle')}</h2>
        <p>{t('sitePages.form.sentBody')}</p>
        <button type="button" className="sp-btn-glass" onClick={() => { setValues({ name: '', email: '', organization: '', subject: '', message: '', website: '' }); setStatus('idle'); }}>
          {t('sitePages.form.another')}
        </button>
      </div>
    );
  }

  const err = (k: Field) => (errors[k] ? <span className="sp-field-error" id={`${uid}-${k}-err`} role="alert">{t(`sitePages.form.${errors[k]}`)}</span> : null);
  const aria = (k: Field) => ({ 'aria-invalid': Boolean(errors[k]), 'aria-describedby': errors[k] ? `${uid}-${k}-err` : undefined });

  return (
    <form className="sp-form sp-glass" onSubmit={submit} noValidate data-testid={`contact-form-${topic}`} aria-labelledby={`${uid}-title`}>
      <span className="sp-glass-sheen" aria-hidden="true" />
      <h2 id={`${uid}-title`}>{title}</h2>
      {demo && (
        <p className="sp-demo" role="note" data-testid="contact-demo-note">
          <strong>{t('sitePages.form.demoTitle')}</strong> {t('sitePages.form.demoBody')}
        </p>
      )}
      <div className="sp-row">
        <label className="sp-field">
          <span>{t('sitePages.form.name')} <em aria-hidden="true">*</em></span>
          <input name="name" autoComplete="name" value={values.name} onChange={set('name')} maxLength={120} required {...aria('name')} data-testid="contact-name" />
          {err('name')}
        </label>
        <label className="sp-field">
          <span>{t('sitePages.form.email')} <em aria-hidden="true">*</em></span>
          <input name="email" type="email" dir="ltr" autoComplete="email" value={values.email} onChange={set('email')} maxLength={254} required {...aria('email')} data-testid="contact-email" />
          {err('email')}
        </label>
      </div>
      <div className="sp-row">
        {withOrg && (
          <label className="sp-field">
            <span>{t('sitePages.form.organization')}</span>
            <input name="organization" autoComplete="organization" value={values.organization} onChange={set('organization')} maxLength={160} />
          </label>
        )}
        <label className="sp-field">
          <span>{t('sitePages.form.subject')}</span>
          <input name="subject" value={values.subject} onChange={set('subject')} maxLength={200} />
        </label>
      </div>
      <label className="sp-field">
        <span>{t('sitePages.form.message')} <em aria-hidden="true">*</em></span>
        <textarea name="message" rows={6} value={values.message} onChange={set('message')} maxLength={4000} required {...aria('message')} data-testid="contact-message" />
        <small className="sp-hint">{t('sitePages.form.messageHint')}</small>
        {err('message')}
      </label>
      {/* Honeypot: hidden from people and screen readers; bots fill it. */}
      <label className="sp-trap" aria-hidden="true">
        <span>{t('sitePages.form.trap')}</span>
        <input name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={set('website')} />
      </label>
      {status === 'error' && <p className="sp-alert" role="alert">{t('sitePages.form.error')}</p>}
      {status === 'rate' && <p className="sp-alert" role="alert">{t('sitePages.form.rateLimited')}</p>}
      {status === 'demo' && <p className="sp-alert is-info" role="status" data-testid="contact-demo-result">{t('sitePages.form.demoBody')}</p>}
      {Object.keys(errors).some((k) => errors[k as Field]) && <p className="sp-alert" role="alert">{t('sitePages.form.invalid')}</p>}
      <div className="sp-form-foot">
        <small className="sp-hint"><Link to="/privacy">{t('sitePages.form.privacy')}</Link></small>
        <button type="submit" className="sp-btn-gold" disabled={status === 'sending'} data-testid="contact-submit">
          {status === 'sending' ? t('sitePages.form.sending') : t('sitePages.form.send')}
        </button>
      </div>
    </form>
  );
}

export default ContactForm;
