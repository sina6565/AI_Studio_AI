/** Client-side checks for the sign-in / sign-up panel. Server validation stays authoritative. */

export type FieldError = 'required' | 'email' | 'username' | 'passwordShort' | 'passwordWeak' | 'phone' | 'terms' | 'code';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,50}$/;

export function validateEmail(value: string): FieldError | null {
  const v = value.trim();
  if (!v) return 'required';
  return EMAIL_RE.test(v) ? null : 'email';
}

export function validateUsername(value: string): FieldError | null {
  const v = value.trim();
  if (!v) return 'required';
  return USERNAME_RE.test(v) ? null : 'username';
}

export function validatePassword(value: string, forSignup: boolean): FieldError | null {
  if (!value) return 'required';
  if (!forSignup) return null;
  if (value.length < 8) return 'passwordShort';
  return /[A-Za-z]/.test(value) && /\d/.test(value) ? null : 'passwordWeak';
}

/** Persian/Arabic-Indic digits typed on a Persian keyboard become ASCII. */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** E.164 from a dial code and a national number (leading 0 dropped). */
export function toE164(dial: string, national: string): string {
  const raw = normalizeDigits(national).trim();
  // A full international number typed by hand ("+98…" or "0098…") wins over the picker.
  if (/^(\+|00)/.test(raw)) return `+${raw.replace(/\D/g, '').replace(/^00/, '')}`;
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  return `${dial}${digits}`;
}

export function validatePhone(dial: string, national: string): FieldError | null {
  const digits = normalizeDigits(national).replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return 'required';
  return /^\+[1-9]\d{7,14}$/.test(toE164(dial, national)) ? null : 'phone';
}

/** 0 (weak) … 4 (strong), for the sign-up strength meter. */
export function passwordStrength(value: string): number {
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;
  return Math.min(4, score);
}

/** Only same-site paths are allowed as a post-login redirect. */
export function safeRedirect(value: string | null | undefined, fallback = '/dashboard'): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : fallback;
}
