/**
 * Middleware: Error handling
 */

import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../types';
import logger from '../../utils/logger';

/** Mongoose CastError (bad ObjectId etc.), detected structurally so it works across mongoose copies. */
export function isCastError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'CastError';
}

/** The message a 500 may show: the real one outside production, a fixed one in production. */
export function publicMessage(error: unknown, env: NodeJS.ProcessEnv = process.env): string {
  if (env.NODE_ENV === 'production') return 'Internal server error';
  return error instanceof Error ? error.message : 'Unknown error';
}

export function errorHandler(
  error: Error | AppError,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  logger.error('Request error', error);

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
      timestamp: new Date(),
      requestId: (res as any).locals?.requestId,
    });
    return;
  }

  // A malformed object id (Mongoose CastError) is a client mistake, not a server fault, and its
  // message names internal models and paths: answer 400 with a fixed message.
  if (isCastError(error)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid identifier' },
      timestamp: new Date(),
      requestId: (res as any).locals?.requestId,
    });
    return;
  }

  // Generic error: never leak internal messages (stack/model/path details) in production.
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: publicMessage(error),
    },
    timestamp: new Date(),
    requestId: (res as any).locals?.requestId,
  });
}
