/** Login hardening: constant bcrypt work for unknown emails and bounded password length. */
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

const mockUser = User as unknown as { findOne: jest.Mock };

describe('POST /api/v1/auth/login hardening', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs a bcrypt comparison even when the email is unknown', async () => {
    mockUser.findOne.mockResolvedValue(null);
    const spy = jest.spyOn(bcrypt, 'compare');
    const res = await request(createApp()).post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'whatever123' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('gives the same 401 message for a wrong password on a real account', async () => {
    const passwordHash = await bcrypt.hash('right-password', 4);
    mockUser.findOne.mockResolvedValue({ passwordHash, save: jest.fn() });
    const res = await request(createApp()).post('/api/v1/auth/login').send({ email: 'real@example.com', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('rejects oversized and empty passwords before touching the database', async () => {
    const app = createApp();
    const big = await request(app).post('/api/v1/auth/login').send({ email: 'a@example.com', password: 'x'.repeat(129) });
    const empty = await request(app).post('/api/v1/auth/login').send({ email: 'a@example.com', password: '' });
    expect(big.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(mockUser.findOne).not.toHaveBeenCalled();
  });
});
