/**
 * i18n Configuration — English by default, Persian (RTL) on request.
 * See ./language.ts for the selection rules.
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enTranslations from './locales/en.json';
import faTranslations from './locales/fa.json';
// World studios, the SINA guide and the terms page keep their copy in their own files.
import enStudio from './locales/studio.en.json';
import faStudio from './locales/studio.fa.json';
// Public site pages (about, contact forms, footer).
import enSite from './locales/site.en.json';
import faSite from './locales/site.fa.json';
// Launch campaign + explore mode.
import enCampaign from './locales/campaign.en.json';
import faCampaign from './locales/campaign.fa.json';
// World showcases + daily drops (campaign).
import enShowcase from './locales/showcase.en.json';
import faShowcase from './locales/showcase.fa.json';
// Cinematic universe + world pages (/universe, /world/:key).
import enCosmos from './locales/cosmos.en.json';
import faCosmos from './locales/cosmos.fa.json';
// Studio home (/) + pricing region switch.
import enHome from './locales/home.en.json';
import faHome from './locales/home.fa.json';
// Pro upgrade (2026-12-25): entry splash, orbit home, section cards, video hero, sign-in.
import enPro from './locales/pro.en.json';
import faPro from './locales/pro.fa.json';
import {
  AppLanguage,
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  applyDocumentLanguage,
  normalizeLanguage,
  readUrlLanguage,
  resolveInitialLanguage,
  storeLanguage,
  syncUrlLanguage,
} from './language';

const initialLanguage = resolveInitialLanguage();
// A `?lang=` link is an explicit choice: remember it for the next visit.
if (readUrlLanguage()) storeLanguage(initialLanguage);
applyDocumentLanguage(initialLanguage);

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      en: { translation: { ...enTranslations, ...enStudio, ...enSite, ...enCampaign, ...enShowcase, ...enCosmos, ...enHome, ...enPro } },
      fa: { translation: { ...faTranslations, ...faStudio, ...faSite, ...faCampaign, ...faShowcase, ...faCosmos, ...faHome, ...faPro } },
    },
    lng: initialLanguage,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    // Never consult navigator.language: English is the default for everyone.
    load: 'languageOnly',
    interpolation: {
      escapeValue: false,
    },
  });

  i18n.on('languageChanged', (lng) => {
    applyDocumentLanguage(normalizeLanguage(lng) ?? DEFAULT_LANGUAGE);
  });
}

/** The one way the UI switches language: i18n + <html dir/lang> + storage + URL. */
export function setAppLanguage(lang: AppLanguage): Promise<unknown> {
  storeLanguage(lang);
  syncUrlLanguage(lang);
  applyDocumentLanguage(lang);
  return i18n.changeLanguage(lang);
}

export function currentAppLanguage(): AppLanguage {
  return normalizeLanguage(i18n.language) ?? DEFAULT_LANGUAGE;
}

export default i18n;
