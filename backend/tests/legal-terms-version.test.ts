import { CURRENT_TERMS_VERSION, SERVICE_OPERATOR, termsAcceptance } from '../src/legal/terms';

describe('legal terms version', () => {
  it('is the final public-beta version, not a draft', () => {
    expect(CURRENT_TERMS_VERSION).toBe('2026-12-25-beta');
    expect(CURRENT_TERMS_VERSION).not.toMatch(/draft/i);
  });

  it('names the owner/operator', () => {
    expect(SERVICE_OPERATOR).toBe('Mahdi Safarpour (M. Safarpour)');
  });

  it('records the current version on acceptance', () => {
    const now = new Date('2026-12-25T00:00:00Z');
    expect(termsAcceptance(now)).toEqual({ termsAcceptedAt: now, acceptedTermsVersion: '2026-12-25-beta' });
  });
});
