import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import BrandMark from '../brand/BrandMark';
import '../theme/cosmic.css';
import '../components/worlds/worldStudio.css';

const SECTIONS = ['service', 'account', 'content', 'generated', 'acceptable', 'credits', 'privacy', 'availability', 'changes', 'contact'] as const;

/** Terms of use (draft wording, pending the owner's legal review — said on the page). */
const Terms: React.FC = () => {
  const { t, i18n } = useTranslation();
  return (
    <main className={`ws-terms ${i18n.language.startsWith('fa') ? 'is-fa' : 'is-en'}`} data-testid="terms-page">
      <header className="ws-terms-head">
        <Link to="/" className="ws-terms-brand" aria-label={t('terms.home')}>
          <BrandMark size={56} title="SINA AI STUDIO" eager />
        </Link>
        <LanguageToggle />
      </header>
      <article className="ws-terms-body">
        <p className="sx-eyebrow">{t('terms.eyebrow')}</p>
        <h1>{t('terms.title')}</h1>
        <p className="ws-terms-note" role="note">{t('terms.draftNote')}</p>
        <p className="sx-muted">{t('terms.updated')}</p>
        <nav aria-label={t('terms.toc')} className="ws-terms-toc">
          <ol>
            {SECTIONS.map((k) => <li key={k}><a href={`#terms-${k}`}>{t(`terms.sections.${k}.title`)}</a></li>)}
          </ol>
        </nav>
        {SECTIONS.map((k) => (
          <section key={k} id={`terms-${k}`} aria-labelledby={`terms-${k}-h`}>
            <h2 id={`terms-${k}-h`}>{t(`terms.sections.${k}.title`)}</h2>
            <p>{t(`terms.sections.${k}.body`)}</p>
          </section>
        ))}
        <Link className="sx-btn sx-btn-gold" to="/">{t('terms.back')}</Link>
      </article>
    </main>
  );
};

export default Terms;
