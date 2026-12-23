/**
 * Preview tokens and paths for Godot web builds. A game is served under
 *   /api/v1/game/preview/:jobId/:token/
 * with the token in the path so the page (and its iframe) needs no header.
 */
import jwt from 'jsonwebtoken';
import config from '../../config';

const AUDIENCE = 'game-preview';
export const GAME_PREVIEW_TTL_SECONDS = 3600;

export function gamePreviewBasePath(jobId: string): string {
  return `${config.apiPrefix}/${config.apiVersion}/game/preview/${jobId}`;
}

export function signGamePreviewToken(jobId: string, userId: string, ttlSeconds = GAME_PREVIEW_TTL_SECONDS): string {
  return jwt.sign({ jobId, sub: userId }, config.jwt.secret, { audience: AUDIENCE, expiresIn: ttlSeconds });
}

export function verifyGamePreviewToken(token: string, jobId: string): boolean {
  try {
    const decoded = jwt.verify(token, config.jwt.secret, { audience: AUDIENCE, algorithms: ['HS256'] }) as jwt.JwtPayload;
    return decoded.jobId === jobId;
  } catch {
    return false;
  }
}
