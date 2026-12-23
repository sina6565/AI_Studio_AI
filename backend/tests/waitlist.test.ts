jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
  ContactMessage: { create: jest.fn() },
  WaitlistEntry: { updateOne: jest.fn() },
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
import { WaitlistEntry } from '../src/database/models';

let ipSeq = 10;
const post = (app: any, body: object, ip?: string) => request(app).post('/api/v1/waitlist').set('X-Forwarded-For', ip ?? `203.0.113.${ipSeq++}`).send(body);
const mockWaitlist = WaitlistEntry as unknown as { updateOne: jest.Mock };

describe('POST /api/v1/waitlist', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockWaitlist.updateOne.mockResolvedValue({ acknowledged: true });
  });

  it('stores email, locale and source once (upsert) with a hashed IP and answers 201', async () => {
    const app = createApp();
    const res = await post(app, { email: 'Neda@Example.com', locale: 'fa', source: 'hero', consent: true });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ joined: true });
    const [filter, update, opts] = mockWaitlist.updateOne.mock.calls[0];
    expect(filter).toEqual({ email: { $eq: 'neda@example.com' } });
    expect(opts).toEqual({ upsert: true });
    expect(update.$setOnInsert).toEqual(expect.objectContaining({ email: 'neda@example.com', locale: 'fa', source: 'hero', consent: expect.objectContaining({ accepted: true }) }));
    expect(update.$setOnInsert.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(update)).not.toContain('203.0.113');
  });

  it('defaults locale to en and source to other', async () => {
    const app = createApp();
    await post(app, { email: 'a@b.co', consent: true });
    expect(mockWaitlist.updateOne.mock.calls[0][1].$setOnInsert).toEqual(expect.objectContaining({ locale: 'en', source: 'other' }));
  });

  it('rejects bad emails, missing consent, unknown sources/locales and unknown fields', async () => {
    const app = createApp();
    for (const body of [
      { email: 'nope', consent: true },
      { email: 'a@b.co' },
      { email: 'a@b.co', consent: false },
      { email: 'a@b.co', consent: true, source: 'spam' },
      { email: 'a@b.co', consent: true, locale: 'de' },
      { email: 'a@b.co', consent: true, name: 'x' },
      {},
    ]) {
      const res = await post(app, body);
      expect(res.status).toBe(400);
    }
    expect(mockWaitlist.updateOne).not.toHaveBeenCalled();
  });

  it('silently drops honeypot submissions', async () => {
    const app = createApp();
    const res = await post(app, { email: 'bot@spam.example', consent: true, website: 'http://spam.example' });
    expect(res.status).toBe(201);
    expect(mockWaitlist.updateOne).not.toHaveBeenCalled();
  });

  it('rate-limits repeated submissions from one client', async () => {
    const app = createApp();
    const codes: number[] = [];
    for (let i = 0; i < 7; i += 1) codes.push((await post(app, { email: `u${i}@example.com`, consent: true }, '198.51.100.9')).status);
    expect(codes.slice(0, 5).every((c) => c === 201)).toBe(true);
    expect(codes[6]).toBe(429);
  });
});
