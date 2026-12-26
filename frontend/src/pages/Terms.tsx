import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LegalDocBody } from '../components/legal/LegalModal';
import { LEGAL_DOCS, LEGAL_DOC_ROUTES, type LegalDocKey } from '../components/legal/legalDocs';
import SiteLayout from './site/SiteLayout';
import '../components/legal/legal.css';

/**
 * Legal pages: Terms of Use (/terms), Privacy Policy (/privacy) and
 * User Agreement (/user-agreement).
 * Public beta version (see backend/src/legal/terms.ts CURRENT_TERMS_VERSION);
 * the owner/operator notice is shown at the top in both languages.
 */
export const LegalPage: React.FC<{ doc: LegalDocKey }> = ({ doc }) => {
  const { t } = useTranslation();
  const others = (Object.keys(LEGAL_DOCS) as LegalDocKey[]).filter((k) => k !== doc);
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
          {others.map((o) => (
            <React.Fragment key={o}>
              <Link to={LEGAL_DOC_ROUTES[o]}>{t(`${o}.title`)}</Link>
              {' · '}
            </React.Fragment>
          ))}
          <Link to="/contact">{t('sitePages.legal.contactCta')}</Link>
        </p>
      </article>
    </SiteLayout>
  );
};

const Terms: React.FC = () => <LegalPage doc="terms" />;

export const Privacy: React.FC = () => <LegalPage doc="privacy" />;

export const UserAgreement: React.FC = () => <LegalPage doc="agreement" />;

export default Terms;
