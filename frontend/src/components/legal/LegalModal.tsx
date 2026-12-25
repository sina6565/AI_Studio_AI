import { useTranslation } from 'react-i18next';
import { LEGAL_DOCS, type LegalDocKey } from './legalDocs';
import './legal.css';

/** The body of a legal document (Terms of Use / Privacy Policy), with its version notice (owner/operator) on top. */
export function LegalDocBody({ doc, headingLevel = 2, idPrefix = '' }: { doc: LegalDocKey; headingLevel?: 2 | 3; idPrefix?: string }) {
  const { t } = useTranslation();
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <>
      <p className="lg-note" role="note" data-testid={`${doc}-notice`}>{t(`${doc}.notice`)}</p>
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

export default LegalDocBody;
