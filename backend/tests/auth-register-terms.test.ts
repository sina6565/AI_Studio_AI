jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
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

import request from 'supertest';
import { createApp } from '../src/app';
import { User } from '../src/database/models';
import { CURRENT_TERMS_VERSION } from '../src/legal/terms';

const mockUser = User as unknown as { exists: jest.Mock; create: jest.Mock };
const form = { email: 'new@example.com', username: 'newuser', password: 'Str0ngPassw0rd!' };

describe('POST /api/v1/auth/register — Terms of Use and Privacy Policy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.BCRYPT_ROUNDS = '4';
    mockUser.exists.mockResolvedValue(null);
    mockUser.create.mockImplementation(async (doc: any) => ({ ...doc, _id: { toString: () => 'u1' }, role: 'user' }));
  });

  it('refuses sign-up without the accepted box', async () => {
    const app = createApp();
    for (const extra of [{}, { acceptTerms: false }, { acceptTerms: 'true' }]) {
      const res = await request(app).post('/api/v1/auth/register').send({ ...form, ...extra });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TERMS_REQUIRED');
    }
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it('creates the account and records the accepted version and time', async () => {
    const app = createApp();
    const before = Date.now();
    const res = await request(app).post('/api/v1/auth/register').send({ ...form, acceptTerms: true });
    expect(res.status).toBe(201);
    const doc = mockUser.create.mock.calls[0][0];
    expect(doc.acceptedTermsVersion).toBe(CURRENT_TERMS_VERSION);
    expect(doc.termsAcceptedAt).toBeInstanceOf(Date);
    expect(doc.termsAcceptedAt.getTime()).toBeGreaterThanOrEqual(before);
  });
});
