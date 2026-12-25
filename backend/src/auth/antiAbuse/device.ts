/**
 * Install / device id (docs/ANTI_ABUSE.md).
 *
 * The apps send a random per-install id in the `X-Device-Id` header (mobile:
 * UUID kept in the OS keystore via expo-secure-store; web: UUID in
 * localStorage). It identifies an install, not a person, and is never stored
 * raw: the server keeps only HMAC-SHA256(id) with a server-side pepper
 * (DEVICE_ID_PEPPER, falling back to JWT_SECRET), so a database leak does not
 * reveal the ids and they cannot be matched against other services.
 */
import crypto from 'crypto';
import config from '../../config';

export const DEVICE_HEADER = 'x-device-id';

export function isValidDeviceId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(raw);
}

export function hashDeviceId(raw: string): string {
  const pepper = process.env.DEVICE_ID_PEPPER || config.jwt.secret || 'sina-device';
  return crypto.createHmac('sha256', pepper).update(`device:${raw}`).digest('hex');
}

/** Hashed device id from the request, or undefined when absent / malformed. */
export function requestDeviceHash(req: { header(name: string): string | undefined }): string | undefined {
  const raw = req.header(DEVICE_HEADER);
  return isValidDeviceId(raw) ? hashDeviceId(raw) : undefined;
}
