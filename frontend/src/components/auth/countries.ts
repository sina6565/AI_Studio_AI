/** Country dial codes for the phone field (flag emoji + ISO code; names come from Intl.DisplayNames). */
export interface Country { iso: string; dial: string }

export const COUNTRIES: Country[] = [
  { iso: 'IR', dial: '+98' }, { iso: 'US', dial: '+1' }, { iso: 'GB', dial: '+44' }, { iso: 'CA', dial: '+1' },
  { iso: 'DE', dial: '+49' }, { iso: 'FR', dial: '+33' }, { iso: 'TR', dial: '+90' }, { iso: 'AE', dial: '+971' },
  { iso: 'SE', dial: '+46' }, { iso: 'NL', dial: '+31' }, { iso: 'IT', dial: '+39' }, { iso: 'ES', dial: '+34' },
  { iso: 'AU', dial: '+61' }, { iso: 'AF', dial: '+93' }, { iso: 'TJ', dial: '+992' }, { iso: 'IQ', dial: '+964' },
  { iso: 'OM', dial: '+968' }, { iso: 'QA', dial: '+974' }, { iso: 'SA', dial: '+966' }, { iso: 'IN', dial: '+91' },
];

export function flagEmoji(iso: string): string {
  return iso.toUpperCase().replace(/./g, (c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65));
}

export function countryName(iso: string, language: string): string {
  try {
    const names = new Intl.DisplayNames([language], { type: 'region' });
    return names.of(iso) || iso;
  } catch {
    return iso;
  }
}

/** Default country from the UI language: Persian → Iran, otherwise United States. */
export function defaultCountry(language: string): Country {
  return language.startsWith('fa') ? COUNTRIES[0] : COUNTRIES[1];
}
