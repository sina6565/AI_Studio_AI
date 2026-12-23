/**
 * Site footer + legal documents.
 * Terms of Use and Privacy Policy are drafts pending legal review (said at the
 * top of each, in both languages); their wording lives in
 * i18n/locales/studio.{en,fa}.json. Bump backend/src/legal/terms.ts
 * CURRENT_TERMS_VERSION whenever the wording changes.
 */
export const LEGAL_DOCS = {
  terms: ['service', 'eligibility', 'account', 'content', 'generated', 'acceptable', 'thirdParty', 'credits', 'availability', 'liability', 'termination', 'changes', 'contact'],
  privacy: ['who', 'collect', 'use', 'ai', 'sharing', 'storage', 'security', 'rights', 'cookies', 'children', 'transfers', 'changes', 'contact'],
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

export type FooterLink = 'universe' | 'pricing' | 'about' | 'roadmap' | 'contact' | 'support' | 'investment' | 'partners' | 'developers' | 'privacy' | 'terms';
export const FOOTER_ROUTES: Record<FooterLink, string> = {
  universe: '/universe',
  pricing: '/plus',
  about: '/about',
  roadmap: '/about#roadmap',
  ...TOPIC_ROUTES,
  privacy: '/privacy',
  terms: '/terms',
};

export const FOOTER_COLUMNS: { col: 'studio' | 'business' | 'legal'; items: FooterLink[] }[] = [
  { col: 'studio', items: ['universe', 'pricing', 'about', 'roadmap', 'contact', 'support'] },
  { col: 'business', items: ['investment', 'partners', 'developers'] },
  { col: 'legal', items: ['privacy', 'terms'] },
];

/** Every public page the site shows a footer on (used by App routing). */
export const SITE_PAGE_ROUTES = ['/about', ...Object.values(TOPIC_ROUTES), '/privacy', '/terms'];

export const isLegalDoc = (k: string): k is LegalDocKey => k === 'terms' || k === 'privacy';
export const docRoute = (k: LegalDocKey): string => (k === 'terms' ? '/terms' : '/privacy');
