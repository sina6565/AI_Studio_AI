import { AppError } from '../types/errors';

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

/**
 * Returns `value` as a plain 24-hex MongoDB ObjectId string, or throws.
 *
 * Request bodies are parsed JSON, so an id field could arrive as an object
 * such as `{ "$ne": null }`. Routes pass ids through this helper and then
 * compare with `$eq`, so a request value is always matched literally and can
 * never become a query operator.
 */
export function toObjectIdString(value: unknown, field = 'id'): string {
  if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
    throw new AppError('INVALID_ID', `Invalid ${field}`, 400);
  }
  return value;
}

/** Literal-equality filter for a user's own document by id. */
export function ownedByIdFilter(id: unknown, userId: string, field = 'id'): { _id: { $eq: string }; userId: { $eq: string } } {
  if (typeof userId !== 'string' || userId.length === 0) {
    throw new AppError('UNAUTHORIZED', 'Authentication required', 401);
  }
  return { _id: { $eq: toObjectIdString(id, field) }, userId: { $eq: userId } };
}
