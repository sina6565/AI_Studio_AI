/**
 * Email normalisation and disposable-domain blocking (docs/ANTI_ABUSE.md).
 *
 * canonicalEmail() maps addresses that reach the same inbox to one key, so one
 * mailbox cannot open several accounts:
 * - everything lower-cased, surrounding spaces removed;
 * - Gmail / Googlemail: dots in the local part removed, "+tag" removed,
 *   domain unified to gmail.com;
 * - providers that document "+tag" sub-addressing (Outlook/Hotmail/Live,
 *   iCloud, Proton, Fastmail, Yahoo uses "-" but only for created aliases,
 *   so Yahoo is left alone): "+tag" removed.
 * The address the user typed is still stored as `email`; the canonical form
 * goes to `emailCanonical` (unique).
 *
 * The disposable list is the CC0 list from
 * github.com/disposable-email-domains/disposable-email-domains (see
 * THIRD_PARTY_NOTICES.md). Subdomains of a listed domain are blocked too.
 */
import list from './disposableDomains.json';

const GMAIL = new Set(['gmail.com', 'googlemail.com']);
const PLUS_TAG = new Set([
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com',
  'proton.me', 'protonmail.com', 'pm.me', 'fastmail.com', 'fastmail.fm',
]);

const disposable = new Set<string>((list as { domains: string[] }).domains);

/** Remove trailing dots without a regex (linear time on any input). */
function trimTrailingDots(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 46) end -= 1;
  return value.slice(0, end);
}

export function canonicalEmail(raw: string): string | null {
  if (typeof raw !== 'string' || raw.length > 320) return null;
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return null;
  let local = email.slice(0, at);
  let domain = trimTrailingDots(email.slice(at + 1));
  if (GMAIL.has(domain)) {
    local = local.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  } else if (PLUS_TAG.has(domain)) {
    local = local.split('+')[0];
  }
  if (!local) return null;
  return `${local}@${domain}`;
}

export function emailDomain(raw: string): string {
  const email = String(raw || '').slice(0, 320).trim().toLowerCase();
  return trimTrailingDots(email.slice(email.lastIndexOf('@') + 1));
}

/** True when the domain (or a parent domain) is on the disposable list. */
export function isDisposableEmail(raw: string): boolean {
  if (process.env.BLOCK_DISPOSABLE_EMAIL === 'false') return false;
  const parts = emailDomain(raw).split('.');
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (disposable.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

export const DISPOSABLE_LIST_INFO = {
  source: (list as { source: string }).source,
  license: (list as { license: string }).license,
  commit: (list as { commit: string }).commit,
  count: disposable.size,
};
