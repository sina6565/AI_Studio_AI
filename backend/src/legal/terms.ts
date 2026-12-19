/**
 * Version of the Terms of Use + Privacy Policy a new account agrees to.
 * Bump it whenever the published wording changes (frontend/src/components/legal
 * and mobile copy), so each account records which text it accepted.
 * The current texts are drafts pending legal review.
 */
export const CURRENT_TERMS_VERSION = '2026-12-19-draft';

/** Fields stored on a User when they tick "I have read and agree…". */
export const termsAcceptance = (now: Date = new Date()): { termsAcceptedAt: Date; acceptedTermsVersion: string } => ({
  termsAcceptedAt: now,
  acceptedTermsVersion: CURRENT_TERMS_VERSION,
});
