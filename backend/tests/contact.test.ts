jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
  ContactMessage: { create: jest.fn() },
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
import { ContactMessage } from '../src/database/models';

let ipSeq = 10;
const post = (app: any, body: object, ip?: string) => request(app).post('/api/v1/contact').set('X-Forwarded-For', ip ?? `203.0.113.${ipSeq++}`).send(body);
const mockContact = ContactMessage as unknown as { create: jest.Mock };
const valid = {
  topic: 'investment',
  name: 'Sara',
  email: 'Sara@Example.com',
  message: 'We would like to learn about investment opportunities.',
  organization: 'Example Ventures',
};

describe('POST /api/v1/contact', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockContact.create.mockImplementation(async (doc: any) => ({ ...doc, _id: 'c1' }));
  });

  it('stores a valid message with its topic and answers 201 (no email is sent)', async () => {
    const app = createApp();
    const res = await post(app, valid);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ received: true, id: 'c1' });
    expect(mockContact.create).toHaveBeenCalledWith(expect.objectContaining({
      topic: 'investment', name: 'Sara', email: 'sara@example.com', organization: 'Example Ventures', language: 'en',
    }));
    const stored = mockContact.create.mock.calls[0][0];
    expect(stored.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain('127.0.0.1');
  });

  it('detects Persian messages', async () => {
    const app = createApp();
    await post(app, { ...valid, topic: 'support', message: 'سلام، برای ساخت بازی کمک می‌خواهم.' });
    expect(mockContact.create).toHaveBeenCalledWith(expect.objectContaining({ topic: 'support', language: 'fa' }));
  });

  it('rejects unknown topics, bad emails, short messages and unknown fields', async () => {
    const app = createApp();
    for (const body of [
      { ...valid, topic: 'jobs' },
      { ...valid, email: 'not-an-email' },
      { ...valid, message: 'hi' },
      { ...valid, extra: 'x' },
      { topic: 'contact' },
    ]) {
      const res = await post(app, body);
      expect(res.status).toBe(400);
    }
    expect(mockContact.create).not.toHaveBeenCalled();
  });

  it('silently drops honeypot submissions', async () => {
    const app = createApp();
    const res = await post(app, { ...valid, website: 'http://spam.example' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ received: true });
    expect(mockContact.create).not.toHaveBeenCalled();
  });

  it('rate-limits repeated submissions from one client', async () => {
    const app = createApp();
    const codes: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      codes.push((await post(app, valid, '198.51.100.7')).status);
    }
    expect(codes.slice(0, 5).every((c) => c === 201)).toBe(true);
    expect(codes[6]).toBe(429);
  });
});
