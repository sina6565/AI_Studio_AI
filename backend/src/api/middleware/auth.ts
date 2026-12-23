/**
 * Middleware: Authentication
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import config from '../../config';
import { AuthenticationError } from '../../types/errors';

const JWT_ALGORITHM = 'HS256' as const;

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    email: string;
    role: string;
  };
}

/**
 * Authenticate JWT token
 */
export function authenticateToken(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    throw new AuthenticationError('Authorization token required');
  }

  try {
    // Pin the algorithm (never trust the token header) and accept only session tokens: scoped tokens
    // (artifact / preview links carry an audience) and tokens without a user id are not sessions.
    const decoded = jwt.verify(token, config.jwt.secret, { algorithms: [JWT_ALGORITHM] }) as any;
    if (decoded.aud !== undefined || typeof decoded.userId !== 'string' || decoded.userId.length === 0) {
      throw new Error('Not a session token');
    }
    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    };
    next();
  } catch (error) {
    throw new AuthenticationError('Invalid or expired token');
  }
}

/**
 * Generate JWT token
 */
export function generateToken(userId: string, email: string, role: string): string {
  return jwt.sign(
    { userId, email, role },
    config.jwt.secret,
    { algorithm: JWT_ALGORITHM, expiresIn: config.jwt.expiry as jwt.SignOptions['expiresIn'] },
  );
}
