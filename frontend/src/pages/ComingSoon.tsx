import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './CinematicLanding.css';

/** Honest placeholder for surfaces that are designed but not built yet. */
const ComingSoon: React.FC<{ kind: 'earn' | 'terms' }> = ({ kind }) => {
  const { t } = useTranslation();
  return (
    <main className="cine cine-placeholder">
      <img src="/brand/sina-mark-256.webp" alt="SINA AI STUDIO" width={96} height={98} />
      <h1>{t(`cine.placeholder.${kind}Title`)}</h1>
      <p>{t(`cine.placeholder.${kind}Body`)}</p>
      <Link className="cine-gold-btn" to="/">{t('cine.placeholder.back')}</Link>
    </main>
  );
};

export default ComingSoon;
