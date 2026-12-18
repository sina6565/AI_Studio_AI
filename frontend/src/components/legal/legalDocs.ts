/**
 * Footer / legal documents (v3). Terms and Privacy are full documents with
 * their own pages (/terms, /privacy) and open as modals from the footer and
 * the sign-up consent box; the four info panels open as modals only.
 * All wording is a DRAFT placeholder for the owner (see docs/LEGAL_DRAFTS.md).
 */
export const LEGAL_DOCS = {
  terms: ['service', 'account', 'content', 'generated', 'acceptable', 'credits', 'privacy', 'availability', 'changes', 'contact'],
  privacy: ['who', 'collect', 'use', 'ai', 'sharing', 'storage', 'rights', 'cookies', 'children', 'changes'],
} as const;
export type LegalDocKey = keyof typeof LEGAL_DOCS;

export const INFO_PANELS = ['contact', 'product', 'partners', 'invest'] as const;
export type InfoKey = (typeof INFO_PANELS)[number];

export type FooterItem = InfoKey | LegalDocKey;
export const FOOTER_ITEMS: { col: 'company' | 'legal'; items: FooterItem[] }[] = [
  { col: 'company', items: ['contact', 'product', 'partners', 'invest'] },
  { col: 'legal', items: ['privacy', 'terms'] },
];

export const isLegalDoc = (k: string): k is LegalDocKey => k === 'terms' || k === 'privacy';
export const docRoute = (k: LegalDocKey): string => (k === 'terms' ? '/terms' : '/privacy');
