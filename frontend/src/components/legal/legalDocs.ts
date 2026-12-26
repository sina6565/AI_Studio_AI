/**
 * Site footer + legal documents.
 * Terms of Use, Privacy Policy and User Agreement (public beta version, owned
 * and operated by Mahdi Safarpour (M. Safarpour)); their wording lives in
 * i18n/locales/studio.{en,fa}.json. Bump backend/src/legal/terms.ts
 * CURRENT_TERMS_VERSION whenever the wording changes.
 */
export const LEGAL_DOCS = {
  terms: ['service', 'scope', 'eligibility', 'account', 'email', 'content', 'generated', 'acceptable', 'aiContent', 'takedown', 'thirdParty', 'credits', 'availability', 'liability', 'indemnity', 'termination', 'forceMajeure', 'law', 'notices', 'severability', 'entire', 'changes', 'contact'],
  privacy: ['who', 'collect', 'use', 'antiAbuse', 'ai', 'sharing', 'storage', 'security', 'rights', 'cookies', 'children', 'transfers', 'changes', 'contact'],
  agreement: ['parties', 'scope', 'obligations', 'accounts', 'prohibited', 'aiContent', 'content', 'ip', 'takedown', 'enforcement', 'warranty', 'liability', 'indemnity', 'waiver', 'disputes', 'law', 'forceMajeure', 'notices', 'severability', 'entire', 'changes', 'contact'],
} as const;
export type LegalDocKey = keyof typeof LEGAL_DOCS;

/** Pages with a contact form; each posts to POST /api/v1/contact with its topic. */
export const CONTACT_TOPICS = ['contact', 'support', 'investment', 'developers', 'partners'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const TOPIC_ROUTES: Record<ContactTopic, string> = {
  contact: '/contact',
  support: '/support',
  investment: '/investors',
  developers: '/developers',
  partners: '/partners',
};

export type FooterLink = 'universe' | 'pricing' | 'about' | 'roadmap' | 'contact' | 'support' | 'investment' | 'partners' | 'developers' | 'privacy' | 'terms' | 'agreement';
export const FOOTER_ROUTES: Record<FooterLink, string> = {
  universe: '/universe',
  pricing: '/plus',
  about: '/about',
  roadmap: '/about#roadmap',
  ...TOPIC_ROUTES,
  privacy: '/privacy',
  terms: '/terms',
  agreement: '/user-agreement',
};

export const FOOTER_COLUMNS: { col: 'studio' | 'business' | 'legal'; items: FooterLink[] }[] = [
  { col: 'studio', items: ['universe', 'pricing', 'about', 'roadmap', 'contact', 'support'] },
  { col: 'business', items: ['investment', 'partners', 'developers'] },
  { col: 'legal', items: ['privacy', 'terms', 'agreement'] },
];

/** Every public page the site shows a footer on (used by App routing). */
export const SITE_PAGE_ROUTES = ['/about', ...Object.values(TOPIC_ROUTES), '/privacy', '/terms', '/user-agreement'];

export const LEGAL_DOC_ROUTES: Record<LegalDocKey, string> = { terms: '/terms', privacy: '/privacy', agreement: '/user-agreement' };
export const isLegalDoc = (k: string): k is LegalDocKey => Object.prototype.hasOwnProperty.call(LEGAL_DOCS, k);
export const docRoute = (k: LegalDocKey): string => LEGAL_DOC_ROUTES[k];
