import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LegalDocBody } from '../components/legal/LegalModal';
import { LEGAL_DOCS, type LegalDocKey } from '../components/legal/legalDocs';
import SiteLayout from './site/SiteLayout';
import '../components/legal/legal.css';

/**
 * Legal pages: Terms of Use (/terms) and Privacy Policy (/privacy).
 * Drafts pending legal review — said at the top in both languages.
 */
export const LegalPage: React.FC<{ doc: LegalDocKey }> = ({ doc }) => {
  const { t } = useTranslation();
  const other: LegalDocKey = doc === 'terms' ? 'privacy' : 'terms';
  return (
    <SiteLayout eyebrow="SINA AI STUDIO" title={t(`${doc}.title`)} badge={t('sitePages.legal.badge')} testId={`${doc}-page`}>
      <article className="lg-page-body sp-glass sp-legal">
        <nav aria-label={t(`${doc}.toc`)} className="lg-toc">
          <ol>
            {LEGAL_DOCS[doc].map((k) => <li key={k}><a href={`#${doc}-${k}`} onClick={(e) => { e.preventDefault(); document.getElementById(`${doc}-${k}`)?.scrollIntoView({ block: 'start' }); }}>{t(`${doc}.sections.${k}.title`)}</a></li>)}
          </ol>
        </nav>
        <LegalDocBody doc={doc} />
        <p className="sp-legal-foot">
          <span>{t('sitePages.legal.related')}: </span>
          <Link to={`/${other}`}>{t(`${other}.title`)}</Link>
          {' · '}
          <Link to="/contact">{t('sitePages.legal.contactCta')}</Link>
        </p>
      </article>
    </SiteLayout>
  );
};

const Terms: React.FC = () => <LegalPage doc="terms" />;

export const Privacy: React.FC = () => <LegalPage doc="privacy" />;

export default Terms;
