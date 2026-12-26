/**
 * Version of the Terms of Use + Privacy Policy + User Agreement a new account
 * agrees to (one acceptance covers all three and every SINA AI STUDIO product).
 * Bump it whenever the published wording changes (frontend/src/components/legal,
 * i18n/locales/studio.{en,fa}.json; the mobile app links to the same web pages),
 * so each account records which text it accepted.
 * Current texts: public beta version of 2026-12-25. SINA AI STUDIO is owned and
 * operated by Mahdi Safarpour (M. Safarpour).
 */
export const CURRENT_TERMS_VERSION = '2026-12-25-beta';

/** The owner/operator named in the Terms of Use and Privacy Policy. */
export const SERVICE_OPERATOR = 'Mahdi Safarpour (M. Safarpour)';

/** Fields stored on a User when they tick "I have read and agree…". */
export const termsAcceptance = (now: Date = new Date()): { termsAcceptedAt: Date; acceptedTermsVersion: string } => ({
  termsAcceptedAt: now,
  acceptedTermsVersion: CURRENT_TERMS_VERSION,
});
