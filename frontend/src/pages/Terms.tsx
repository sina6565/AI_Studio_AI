import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import BrandMark from '../brand/BrandMark';
import { LegalDocBody } from '../components/legal/LegalModal';
import { LEGAL_DOCS, type LegalDocKey } from '../components/legal/legalDocs';
import '../theme/cosmic.css';
import '../components/worlds/worldStudio.css';
import '../components/legal/legal.css';

/**
 * Legal pages: terms of use (/terms) and privacy policy (/privacy).
 * Draft wording pending the owner's legal review — said on the page.
 */
export const LegalPage: React.FC<{ doc: LegalDocKey }> = ({ doc }) => {
  const { t, i18n } = useTranslation();
  return (
    <main className={`ws-terms lg-page ${i18n.language.startsWith('fa') ? 'is-fa' : 'is-en'}`} data-testid={`${doc}-page`}>
      <header className="ws-terms-head lg-page-head">
        <Link to="/" className="ws-terms-brand" aria-label={t('terms.home')}>
          <BrandMark size={56} title="SINA AI STUDIO" eager />
        </Link>
        <LanguageToggle />
      </header>
      <article className="ws-terms-body lg-page-body">
        <p className="sx-eyebrow">{t(`${doc}.eyebrow`)}</p>
        <h1>{t(`${doc}.title`)}</h1>
        <nav aria-label={t(`${doc}.toc`)} className="ws-terms-toc lg-toc">
          <ol>
            {LEGAL_DOCS[doc].map((k) => <li key={k}><a href={`#${doc}-${k}`}>{t(`${doc}.sections.${k}.title`)}</a></li>)}
          </ol>
        </nav>
        <LegalDocBody doc={doc} />
        <Link className="sx-btn sx-btn-gold" to="/">{t('terms.back')}</Link>
      </article>
    </main>
  );
};

const Terms: React.FC = () => <LegalPage doc="terms" />;

export const Privacy: React.FC = () => <LegalPage doc="privacy" />;

export default Terms;
