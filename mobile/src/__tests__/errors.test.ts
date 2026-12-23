import { friendlyErrorMessage } from '../utils/errors';

const t = (k: string) => `T:${k}`;

describe('friendlyErrorMessage', () => {
  it('maps a missing response to offline', () => {
    expect(friendlyErrorMessage({ code: 'ERR_NETWORK', message: 'Network Error' }, t)).toBe('T:errors.offline');
  });
  it('maps timeouts', () => {
    expect(friendlyErrorMessage({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' }, t)).toBe('T:errors.timeout');
  });
  it('maps 5xx to a server message', () => {
    expect(friendlyErrorMessage({ response: { status: 503, data: {} }, message: 'x' }, t)).toBe('T:errors.server');
  });
  it('keeps server messages for 4xx', () => {
    expect(friendlyErrorMessage({ response: { status: 400, data: { error: { message: 'Bad name' } } } }, t)).toBe('Bad name');
  });
});
