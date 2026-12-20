/** Per-account failed-login throttle (release gate item 7: authentication review). */
jest.mock('../src/database/models', () => ({
  Job: {},
  Project: {},
  User: { findOne: jest.fn(), exists: jest.fn(), create: jest.fn() },
}));
jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { User } from '../src/database/models';
import { LoginThrottle, loginThrottle } from '../src/auth/loginThrottle';

const mockUser = User as unknown as { findOne: jest.Mock };

describe('LoginThrottle', () => {
  it('locks after maxFailures, reports retry-after, and expires with the window', () => {
    let t = 1000;
    const th = new LoginThrottle({ maxFailures: 3, windowMs: 60_000, maxTracked: 10, now: () => t });
    expect(th.retryAfterSeconds('a')).toBe(0);
    th.recordFailure('a'); th.recordFailure('a');
    expect(th.retryAfterSeconds('a')).toBe(0);
    th.recordFailure('a');
    expect(th.retryAfterSeconds('a')).toBe(60);
    t += 30_000;
    expect(th.retryAfterSeconds('a')).toBe(30);
    t += 30_000;
    expect(th.retryAfterSeconds('a')).toBe(0);
  });

  it('is per account and cleared by a success', () => {
    const th = new LoginThrottle({ maxFailures: 2, windowMs: 60_000, maxTracked: 10, now: () => 0 });
    th.recordFailure('a'); th.recordFailure('a'); th.recordFailure('b');
    expect(th.retryAfterSeconds('a')).toBeGreaterThan(0);
    expect(th.retryAfterSeconds('b')).toBe(0);
    th.recordSuccess('a');
    expect(th.retryAfterSeconds('a')).toBe(0);
  });

  it('keeps memory bounded by evicting the oldest tracked account', () => {
    const th = new LoginThrottle({ maxFailures: 1, windowMs: 60_000, maxTracked: 2, now: () => 0 });
    th.recordFailure('a'); th.recordFailure('b'); th.recordFailure('c');
    expect(th.retryAfterSeconds('a')).toBe(0);
    expect(th.retryAfterSeconds('b')).toBeGreaterThan(0);
    expect(th.retryAfterSeconds('c')).toBeGreaterThan(0);
  });
});

describe('POST /api/v1/auth/login per-account throttle', () => {
  beforeEach(() => { jest.clearAllMocks(); loginThrottle.reset(); });

  it('answers 429 after repeated failures, even with the right password, and for unknown emails too', async () => {
    const passwordHash = await bcrypt.hash('right-password', 4);
    mockUser.findOne.mockResolvedValue({ passwordHash, save: jest.fn(), _id: { toString: () => 'u1' }, email: 'real@example.com', role: 'user' });
    const app = createApp();
    for (let i = 0; i < 5; i++) {
      const r = await request(app).post('/api/v1/auth/login').send({ email: 'Real@Example.com', password: 'wrong-password' });
      expect(r.status).toBe(401);
    }
    const locked = await request(app).post('/api/v1/auth/login').send({ email: 'real@example.com', password: 'right-password' });
    expect(locked.status).toBe(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    expect(mockUser.findOne).toHaveBeenCalledTimes(5);

    mockUser.findOne.mockResolvedValue(null);
    for (let i = 0; i < 5; i++) await request(app).post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'whatever123' });
    const ghost = await request(app).post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'whatever123' });
    expect(ghost.status).toBe(429);
  });

  it('a successful login resets the counter', async () => {
    const passwordHash = await bcrypt.hash('right-password', 4);
    mockUser.findOne.mockResolvedValue({ passwordHash, save: jest.fn(), _id: { toString: () => 'u1' }, email: 'ok@example.com', role: 'user' });
    const app = createApp();
    for (let i = 0; i < 4; i++) await request(app).post('/api/v1/auth/login').send({ email: 'ok@example.com', password: 'wrong-password' });
    const ok = await request(app).post('/api/v1/auth/login').send({ email: 'ok@example.com', password: 'right-password' });
    expect(ok.status).toBe(200);
    for (let i = 0; i < 4; i++) {
      const r = await request(app).post('/api/v1/auth/login').send({ email: 'ok@example.com', password: 'wrong-password' });
      expect(r.status).toBe(401);
    }
  });
});
