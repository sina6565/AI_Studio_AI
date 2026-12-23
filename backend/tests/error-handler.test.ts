/**
 * Release-gate evidence (auth/authz review): the error handler must not turn a
 * malformed id into a 500 or leak internal messages in production.
 */
import { errorHandler, isCastError, publicMessage } from '../src/api/middleware/errorHandler';
import { AppError } from '../src/types';

function run(error: Error): { status: number; body: any } {
  let status = 0;
  let body: any;
  const res: any = {
    locals: {},
    status(code: number) { status = code; return this; },
    json(b: unknown) { body = b; return this; },
  };
  errorHandler(error, {} as any, res, () => undefined);
  return { status, body };
}

describe('errorHandler', () => {
  it('keeps AppError status and code', () => {
    const r = run(new AppError('NOT_FOUND', 'Project not found', 404));
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
  });

  it('answers a Mongoose CastError with 400 and a fixed message', () => {
    const e = new Error('Cast to ObjectId failed for value "x" (type string) at path "_id" for model "Project"');
    e.name = 'CastError';
    const r = run(e);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('INVALID_ID');
    expect(JSON.stringify(r.body)).not.toMatch(/Project|ObjectId/);
  });

  it('detects CastError structurally and ignores other errors', () => {
    expect(isCastError({ name: 'CastError' })).toBe(true);
    expect(isCastError(new Error('x'))).toBe(false);
    expect(isCastError(null)).toBe(false);
  });

  it('hides the internal message of a 500 in production only', () => {
    const e = new Error('connect ECONNREFUSED 10.0.0.5:27017');
    expect(publicMessage(e, { NODE_ENV: 'production' } as any)).toBe('Internal server error');
    expect(publicMessage(e, { NODE_ENV: 'development' } as any)).toBe(e.message);
    expect(publicMessage('weird', { NODE_ENV: 'test' } as any)).toBe('Unknown error');
  });

  it('returns 500 INTERNAL_SERVER_ERROR for an unknown error', () => {
    const r = run(new Error('boom'));
    expect(r.status).toBe(500);
    expect(r.body.error.code).toBe('INTERNAL_SERVER_ERROR');
  });
});
