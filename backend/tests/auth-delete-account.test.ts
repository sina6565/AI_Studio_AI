/** DELETE /auth/account: confirmation, password check for password accounts, data purge. */
jest.mock('../src/database/models', () => ({
  Job: { deleteMany: jest.fn(async () => ({})) },
  Project: { deleteMany: jest.fn(async () => ({})) },
  Content: { deleteMany: jest.fn(async () => ({})) },
  User: { findById: jest.fn(), deleteOne: jest.fn(async () => ({})), findOne: jest.fn(), exists: jest.fn(), create: jest.fn() },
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
import { Content, Job, Project, User } from '../src/database/models';
import { generateToken } from '../src/api/middleware/auth';

const mUser = User as unknown as { findById: jest.Mock; deleteOne: jest.Mock };
const token = generateToken('u1', 'a@example.com', 'user' as any);
const del = (body: object) => request(createApp()).delete('/api/v1/auth/account').set('Authorization', `Bearer ${token}`).send(body);

describe('DELETE /api/v1/auth/account', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires a token', async () => {
    const res = await request(createApp()).delete('/api/v1/auth/account').send({ confirm: 'DELETE' });
    expect(res.status).toBe(401);
  });

  it('requires the DELETE confirmation word', async () => {
    const res = await del({});
    expect(res.status).toBe(400);
    expect(mUser.deleteOne).not.toHaveBeenCalled();
  });

  it('rejects a wrong password for a password account', async () => {
    mUser.findById.mockResolvedValue({ _id: { toString: () => 'u1' }, passwordHash: await bcrypt.hash('right-password', 4) });
    const res = await del({ confirm: 'DELETE', password: 'nope-nope' });
    expect(res.status).toBe(401);
    expect(mUser.deleteOne).not.toHaveBeenCalled();
  });

  it('deletes the user and their data with the right password', async () => {
    mUser.findById.mockResolvedValue({ _id: { toString: () => 'u1' }, passwordHash: await bcrypt.hash('right-password', 4) });
    const res = await del({ confirm: 'DELETE', password: 'right-password' });
    expect(res.status).toBe(200);
    expect(res.body.data.deleted).toBe(true);
    expect((Job as any).deleteMany).toHaveBeenCalledWith({ userId: 'u1' });
    expect((Project as any).deleteMany).toHaveBeenCalled();
    expect((Content as any).deleteMany).toHaveBeenCalled();
    expect(mUser.deleteOne).toHaveBeenCalled();
  });

  it('lets phone accounts delete with the confirmation word alone', async () => {
    mUser.findById.mockResolvedValue({ _id: { toString: () => 'u1' }, phone: '+989120000000', passwordHash: 'random' });
    const res = await del({ confirm: 'DELETE' });
    expect(res.status).toBe(200);
  });
});
