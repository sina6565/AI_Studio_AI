import React from 'react';
import { useTranslation } from 'react-i18next';
import { setAppLanguage } from '../i18n/config';
import { AppLanguage, normalizeLanguage } from '../i18n/language';
import './LanguageToggle.css';

const OPTIONS: { lang: AppLanguage; label: string; dir: 'ltr' | 'rtl' }[] = [
  { lang: 'en', label: 'EN', dir: 'ltr' },
  { lang: 'fa', label: 'فارسی', dir: 'rtl' },
];

/**
 * Always-visible EN / فارسی switch. Both options are shown in their own
 * script so a visitor who reads only one of them can still find it.
 */
const LanguageToggle: React.FC<{ className?: string; compact?: boolean }> = ({ className = '', compact = false }) => {
  const { t, i18n } = useTranslation();
  const current = normalizeLanguage(i18n.language) ?? 'en';
  return (
    <div
      className={`lang-toggle ${compact ? 'is-compact' : ''} ${className}`.trim()}
      role="group"
      aria-label={t('language.label')}
      dir="ltr"
      data-testid="language-toggle"
    >
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="button"
          lang={o.lang}
          dir={o.dir}
          className={`lang-toggle-opt ${current === o.lang ? 'is-active' : ''}`}
          aria-pressed={current === o.lang}
          title={o.lang === 'en' ? 'English' : 'فارسی'}
          onClick={() => {
            if (current !== o.lang) void setAppLanguage(o.lang);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
};

export default LanguageToggle;
