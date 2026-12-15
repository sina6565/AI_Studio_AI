import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object'
      ? keys(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe('locales', () => {
  it('English and Persian define the same keys', () => {
    expect(keys(fa).sort()).toEqual(keys(en).sort());
  });
});
