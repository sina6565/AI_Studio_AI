import { describe, expect, it } from 'vitest';
import {
  normalizeDigits, passwordStrength, safeRedirect, toE164, validateEmail, validatePassword, validatePhone, validateUsername,
} from './validation';
import { COUNTRIES, defaultCountry, flagEmoji } from './countries';

describe('auth validation', () => {
  it('checks emails', () => {
    expect(validateEmail('')).toBe('required');
    expect(validateEmail('a@b')).toBe('email');
    expect(validateEmail(' sina@example.com ')).toBeNull();
  });

  it('checks usernames like the backend (3-50, safe characters)', () => {
    expect(validateUsername('ab')).toBe('username');
    expect(validateUsername('sina_creator.1')).toBeNull();
    expect(validateUsername('سینا')).toBe('username');
  });

  it('only enforces password rules on sign-up', () => {
    expect(validatePassword('', false)).toBe('required');
    expect(validatePassword('x', false)).toBeNull();
    expect(validatePassword('short1', true)).toBe('passwordShort');
    expect(validatePassword('longpassword', true)).toBe('passwordWeak');
    expect(validatePassword('longpass99', true)).toBeNull();
  });

  it('normalises Persian digits and builds E.164 numbers', () => {
    expect(normalizeDigits('۰۹۱۲۳۴۵۶۷۸۹')).toBe('09123456789');
    expect(toE164('+98', '0912 345 6789')).toBe('+989123456789');
    expect(validatePhone('+98', '۰۹۱۲۳۴۵۶۷۸۹')).toBeNull();
    expect(validatePhone('+98', '12')).toBe('phone');
    expect(validatePhone('+1', '')).toBe('required');
  });

  it('scores password strength 0-4', () => {
    expect(passwordStrength('abc')).toBe(0);
    expect(passwordStrength('Abcdefgh1!xyz')).toBe(4);
  });

  it('allows only same-site redirects', () => {
    expect(safeRedirect('/website-builder?x=1')).toBe('/website-builder?x=1');
    expect(safeRedirect('//evil.test')).toBe('/dashboard');
    expect(safeRedirect('https://evil.test')).toBe('/dashboard');
    expect(safeRedirect(null, '/x')).toBe('/x');
  });

  it('defaults the phone country from the UI language', () => {
    expect(defaultCountry('fa').iso).toBe('IR');
    expect(defaultCountry('en').iso).toBe('US');
    expect(flagEmoji('IR')).toBe('🇮🇷');
    expect(new Set(COUNTRIES.map((c) => c.iso + c.dial)).size).toBe(COUNTRIES.length);
  });

  it('keeps a full international number typed by hand', () => {
    expect(toE164('+1', '+98 912 345 6789')).toBe('+989123456789');
    expect(toE164('+1', '00989123456789')).toBe('+989123456789');
    expect(toE164('+98', '۰۹۱۲۳۴۵۶۷۸۹')).toBe('+989123456789');
    expect(validatePhone('+1', '+989123456789')).toBeNull();
  });
});
