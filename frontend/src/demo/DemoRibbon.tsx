import React from 'react';
import { useTranslation } from 'react-i18next';
import './showcase.css';

/** Floating "public demo · preview" label + the way into the showcase, shown over the landing. */
const DemoRibbon: React.FC<{ onTry: () => void }> = ({ onTry }) => {
  const { t } = useTranslation('demo');
  return (
    <div className="demo-float" role="note" data-testid="demo-ribbon">
      <span className="demo-float-tag">{t('ribbon')}</span>
      <button type="button" className="demo-create demo-float-cta" onClick={onTry} data-testid="demo-try">
        <span className="demo-create-spark" aria-hidden="true" />
        {t('tryDemo')}
      </button>
    </div>
  );
};

export default DemoRibbon;
