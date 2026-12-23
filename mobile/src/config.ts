/**
 * Runtime configuration for the mobile app.
 *
 * The backend base URL comes from EXPO_PUBLIC_API_URL, which Expo inlines into
 * the JS bundle at build time (local `.env`, or the CI workflow input). Point
 * it at the Render staging service, e.g. https://<service>.onrender.com/api .
 */

/** Android emulator reaches the host machine through 10.0.2.2. */
export const DEFAULT_DEV_API_URL = 'http://10.0.2.2:3000/api';

/**
 * Normalise a configured API URL: trim whitespace and trailing slashes, and
 * fall back to the emulator default when it is empty.
 */
export function resolveApiUrl(configured: string | null | undefined): string {
  const value = (configured ?? '').trim().replace(/\/+$/, '');
  return value || DEFAULT_DEV_API_URL;
}

export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL);

/** Public web app (Plus purchase page). Set EXPO_PUBLIC_WEB_URL for your deployment. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || '').replace(/\/+$/, '');
