// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { installGuestGuard, isGuestBlocked, isPublicCall, OPEN_GUEST_GATE_EVENT, actionsLocked } from './guest';

describe('explore / campaign lock', () => {
  afterEach(() => vi.restoreAllMocks());

  it('during the campaign allows only health, the waitlist and contact forms', () => {
    expect(isPublicCall('post', '/v1/waitlist', true)).toBe(true);
    expect(isPublicCall('post', '/api/v1/contact', true)).toBe(true);
    expect(isPublicCall('get', '/v1/health', true)).toBe(true);
    for (const [m, u] of [['post', '/v1/auth/register'], ['post', '/v1/auth/login'], ['post', '/v1/jobs'], ['get', '/v1/jobs'], ['post', '/v1/generate/image'], ['get', '/v1/plans']]) {
      expect(isPublicCall(m, u, true), `${m} ${u}`).toBe(false);
    }
  });

  it('outside the campaign lets guests sign in but not run anything', () => {
    expect(isPublicCall('post', '/v1/auth/register', false)).toBe(true);
    expect(isPublicCall('get', '/v1/plans', false)).toBe(true);
    expect(isPublicCall('post', '/v1/jobs', false)).toBe(false);
    expect(isPublicCall('get', '/v1/jobs', false)).toBe(false);
  });

  it('locks everyone in the campaign, only guests otherwise', () => {
    expect(actionsLocked('token', true)).toBe(true);
    expect(actionsLocked(null, false)).toBe(true);
    expect(actionsLocked('token', false)).toBe(false);
  });

  it('refuses locked calls before any request is sent; writes open the modal', async () => {
    const sent: string[] = [];
    const http = axios.create({ adapter: async (config) => { sent.push(`${config.method} ${config.url}`); return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config }; } });
    let token: string | null = 'signed-in';
    installGuestGuard(http, () => token, true);
    const opened = vi.fn();
    window.addEventListener(OPEN_GUEST_GATE_EVENT, opened);

    await expect(http.post('/v1/jobs', {})).rejects.toSatisfy(isGuestBlocked);
    expect(opened).toHaveBeenCalledTimes(1);
    await expect(http.get('/v1/jobs')).rejects.toSatisfy(isGuestBlocked);
    expect(opened).toHaveBeenCalledTimes(1);
    await http.post('/v1/waitlist', { email: 'a@b.co' });
    expect(sent).toEqual(['post /v1/waitlist']);

    const http2 = axios.create({ adapter: async (config) => { sent.push(`${config.method} ${config.url}`); return { data: {}, status: 200, statusText: 'OK', headers: {}, config }; } });
    installGuestGuard(http2, () => token, false);
    await http2.post('/v1/jobs', {});
    token = null;
    await expect(http2.post('/v1/jobs', {})).rejects.toSatisfy(isGuestBlocked);
    expect(sent).toEqual(['post /v1/waitlist', 'post /v1/jobs']);
    window.removeEventListener(OPEN_GUEST_GATE_EVENT, opened);
  });
});
