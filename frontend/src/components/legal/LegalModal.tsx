import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LEGAL_DOCS, docRoute, isLegalDoc, type FooterItem, type LegalDocKey } from './legalDocs';
import './legal.css';

/** The body of a legal document (shared by /terms, /privacy and the modal). */
export function LegalDocBody({ doc, headingLevel = 2, idPrefix = '' }: { doc: LegalDocKey; headingLevel?: 2 | 3; idPrefix?: string }) {
  const { t } = useTranslation();
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <>
      <p className="lg-note" role="note">{t(`${doc}.draftNote`)}</p>
      <p className="lg-updated">{t(`${doc}.updated`)}</p>
      {LEGAL_DOCS[doc].map((k) => (
        <section key={k} id={`${idPrefix}${doc}-${k}`} className="lg-section" aria-labelledby={`${idPrefix}${doc}-${k}-h`}>
          <H id={`${idPrefix}${doc}-${k}-h`}>{t(`${doc}.sections.${k}.title`)}</H>
          <p>{t(`${doc}.sections.${k}.body`)}</p>
        </section>
      ))}
    </>
  );
}

function InfoBody({ item }: { item: Exclude<FooterItem, LegalDocKey> }) {
  const { t } = useTranslation();
  const raw = t(`site.info.${item}.body`, { returnObjects: true });
  const lines = Array.isArray(raw) ? (raw as string[]) : [];
  return (
    <>
      <p className="lg-note" role="note">{t('site.draft')}</p>
      <p className="lg-lead">{t(`site.info.${item}.lead`)}</p>
      <ul className="lg-list">
        {lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
    </>
  );
}

/** Glass modal for a footer item (info panel or legal document). Esc / backdrop / button close it. */
export function LegalModal({ item, onClose }: { item: FooterItem | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!item) return undefined;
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
  }, [item, onClose]);
  if (!item || typeof document === 'undefined') return null;
  const fa = i18n.language.startsWith('fa');
  const legal = isLegalDoc(item);
  const title = legal ? t(`${item}.title`) : t(`site.info.${item}.title`);
  return createPortal(
    <div className={`lg-modal ${fa ? 'is-fa' : ''}`} dir={fa ? 'rtl' : 'ltr'} role="presentation" onClick={onClose}>
      <div className="lg-box" role="dialog" aria-modal="true" aria-labelledby="lg-modal-title" onClick={(e) => e.stopPropagation()} data-testid={`legal-modal-${item}`}>
        <header className="lg-head">
          <span className="lg-eyebrow" dir="ltr">SINA AI STUDIO</span>
          <h2 id="lg-modal-title">{title}</h2>
          <button ref={closeRef} type="button" className="lg-close" onClick={onClose} aria-label={t('cine.footer.close')}>×</button>
        </header>
        <div className="lg-scroll">
          {legal ? <LegalDocBody doc={item} headingLevel={3} idPrefix="m-" /> : <InfoBody item={item} />}
        </div>
        {legal && (
          <footer className="lg-foot">
            <Link to={docRoute(item)} className="lg-full" onClick={onClose}>{t('cine.footer.fullPage')}</Link>
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default LegalModal;
