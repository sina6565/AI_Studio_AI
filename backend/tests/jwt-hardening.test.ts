/**
 * Authentication hardening: session tokens are HS256 only, scoped (audience) tokens are not sessions,
 * and forged / expired / alg=none tokens are rejected by authenticateToken.
 */
import jwt from 'jsonwebtoken';
import config from '../src/config';
import { authenticateToken, generateToken } from '../src/api/middleware/auth';

const run = (token?: string) => {
  const req: any = { headers: token ? { authorization: `Bearer ${token}` } : {} };
  let nextCalled = false;
  let error: unknown;
  try {
    authenticateToken(req, {} as any, () => { nextCalled = true; });
  } catch (e) {
    error = e;
  }
  return { req, nextCalled, error };
};

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('session token verification', () => {
  it('accepts a freshly generated HS256 session token', () => {
    const { req, nextCalled, error } = run(generateToken('u1', 'a@b.co', 'user'));
    expect(error).toBeUndefined();
    expect(nextCalled).toBe(true);
    expect(req.user).toEqual({ userId: 'u1', email: 'a@b.co', role: 'user' });
    expect(jwt.decode(generateToken('u1', 'a@b.co', 'user'), { complete: true })?.header.alg).toBe('HS256');
  });

  it('rejects a missing token', () => {
    expect(run().error).toBeDefined();
  });

  it('rejects alg=none tokens', () => {
    const forged = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ userId: 'admin', email: 'x@y.z', role: 'admin' })}.`;
    const r = run(forged);
    expect(r.nextCalled).toBe(false);
    expect(r.error).toBeDefined();
  });

  it('rejects a token signed with another secret', () => {
    const t = jwt.sign({ userId: 'u1', email: 'a@b.co', role: 'admin' }, 'some-other-secret-value-123456', { algorithm: 'HS256' });
    expect(run(t).nextCalled).toBe(false);
  });

  it('rejects a tampered payload', () => {
    const [h, , s] = generateToken('u1', 'a@b.co', 'user').split('.');
    const t = `${h}.${b64({ userId: 'u1', email: 'a@b.co', role: 'admin' })}.${s}`;
    expect(run(t).nextCalled).toBe(false);
  });

  it('rejects an expired token', () => {
    const t = jwt.sign({ userId: 'u1', email: 'a@b.co', role: 'user' }, config.jwt.secret, { algorithm: 'HS256', expiresIn: -10 });
    expect(run(t).nextCalled).toBe(false);
  });

  it('rejects a non-HS256 algorithm even when the secret is right', () => {
    const t = jwt.sign({ userId: 'u1', email: 'a@b.co', role: 'user' }, config.jwt.secret, { algorithm: 'HS512' });
    expect(run(t).nextCalled).toBe(false);
  });

  it('rejects scoped artifact/preview tokens (audience) and tokens without a user id', () => {
    const scoped = jwt.sign({ jobId: 'j1', sub: 'u1' }, config.jwt.secret, { algorithm: 'HS256', audience: 'sina-artifact', expiresIn: 60 });
    expect(run(scoped).nextCalled).toBe(false);
    const aud = jwt.sign({ userId: 'u1', email: 'a@b.co', role: 'user' }, config.jwt.secret, { algorithm: 'HS256', audience: 'x' });
    expect(run(aud).nextCalled).toBe(false);
    const noUser = jwt.sign({ email: 'a@b.co', role: 'user' }, config.jwt.secret, { algorithm: 'HS256' });
    expect(run(noUser).nextCalled).toBe(false);
  });
});
