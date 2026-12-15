/**
 * Google Sign-In (Google Identity Services) for the web app.
 *
 * The browser gets a Google ID token (JWT) from accounts.google.com and posts
 * it here. We verify it with Google's free tokeninfo endpoint (signature,
 * expiry and issuer are checked by Google) and then check the audience
 * against our own OAuth client id(s). Free: no paid API, no SDK.
 *
 * Off until the owner sets GOOGLE_OAUTH_CLIENT_ID (a free OAuth "Web
 * application" client from Google Cloud console). Comma-separate several ids.
 */

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

export class GoogleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

export function googleClientIds(): string[] {
  return String(process.env.GOOGLE_OAUTH_CLIENT_ID || '')
    .split(',').map((value) => value.trim()).filter(Boolean);
}

export function isGoogleAuthEnabled(): boolean {
  return googleClientIds().length > 0;
}

const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const TOKENINFO = 'https://oauth2.googleapis.com/tokeninfo';

export async function verifyGoogleIdToken(idToken: string, fetchImpl: typeof fetch = fetch): Promise<GoogleIdentity> {
  const audiences = googleClientIds();
  if (!audiences.length) throw new GoogleAuthError('Google sign-in is not configured');
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken) || idToken.length > 4096) {
    throw new GoogleAuthError('Malformed Google credential');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let payload: Record<string, unknown>;
  try {
    const response = await fetchImpl(`${TOKENINFO}?id_token=${encodeURIComponent(idToken)}`, { signal: controller.signal });
    if (!response.ok) throw new GoogleAuthError('Google rejected the credential');
    payload = (await response.json()) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof GoogleAuthError) throw error;
    throw new GoogleAuthError('Could not reach Google to verify the credential');
  } finally {
    clearTimeout(timer);
  }
  const aud = String(payload.aud || '');
  const iss = String(payload.iss || '');
  const exp = Number(payload.exp || 0);
  const email = String(payload.email || '').trim().toLowerCase();
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!audiences.includes(aud)) throw new GoogleAuthError('Credential was issued for another app');
  if (!ISSUERS.has(iss)) throw new GoogleAuthError('Credential has an unexpected issuer');
  if (!exp || exp * 1000 < Date.now()) throw new GoogleAuthError('Credential has expired');
  if (!payload.sub || !email) throw new GoogleAuthError('Credential has no account');
  if (!emailVerified) throw new GoogleAuthError('Google account email is not verified');
  return {
    sub: String(payload.sub),
    email,
    emailVerified,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
}

/** A unique, valid username (3-50 chars) derived from the Google profile. */
export function usernameFromIdentity(identity: Pick<GoogleIdentity, 'email' | 'name'>, suffix: string): string {
  const base = (identity.email.split('@')[0] || identity.name || 'sina')
    .normalize('NFKD').replace(/[^A-Za-z0-9_.-]+/g, '').slice(0, 40) || 'sina';
  return `${base.length >= 3 ? base : base + 'user'}-${suffix}`.slice(0, 50);
}
