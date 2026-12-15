import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../components/LanguageToggle';
import BrandMark from '../brand/BrandMark';
import './CinematicLanding.css';

/** Honest placeholder for surfaces that are designed but not built yet. */
const ComingSoon: React.FC<{ kind: 'earn' | 'terms' }> = ({ kind }) => {
  const { t, i18n } = useTranslation();
  return (
    <main className={`cine cine-placeholder ${i18n.language.startsWith('fa') ? 'is-fa' : 'is-en'}`}>
      <LanguageToggle className="cine-placeholder-lang" />
      <BrandMark size={98} title="SINA AI STUDIO" eager />
      <h1>{t(`cine.placeholder.${kind}Title`)}</h1>
      <p>{t(`cine.placeholder.${kind}Body`)}</p>
      <Link className="cine-gold-btn" to="/">{t('cine.placeholder.back')}</Link>
    </main>
  );
};

export default ComingSoon;
