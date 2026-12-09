import { DEFAULT_DEV_API_URL, resolveApiUrl } from '../config';

describe('resolveApiUrl', () => {
  it('falls back to the Android emulator default when unset', () => {
    expect(resolveApiUrl(undefined)).toBe(DEFAULT_DEV_API_URL);
    expect(resolveApiUrl(null)).toBe(DEFAULT_DEV_API_URL);
    expect(resolveApiUrl('   ')).toBe(DEFAULT_DEV_API_URL);
  });

  it('trims whitespace and trailing slashes', () => {
    expect(resolveApiUrl(' https://sina-staging.onrender.com/api/// ')).toBe(
      'https://sina-staging.onrender.com/api',
    );
  });
});
