import type { AxiosError } from 'axios';

interface ApiErrorBody {
  error?: { code?: string; message?: string };
  message?: string;
}

/**
 * Extract a user-facing message from an unknown error thrown by the API client.
 */
export function extractErrorMessage(error: unknown): string {
  const axiosError = error as AxiosError<ApiErrorBody>;
  const body = axiosError?.response?.data;
  return (
    body?.error?.message ||
    body?.message ||
    axiosError?.message ||
    'Unexpected error'
  );
}

type Translate = (key: string) => string;

/**
 * Like extractErrorMessage, but maps transport-level failures (no network,
 * timeout, 5xx) to clear, translated messages instead of raw axios text.
 * Server-provided messages for 4xx responses are kept as they are.
 */
export function friendlyErrorMessage(error: unknown, t: Translate): string {
  const e = error as AxiosError<ApiErrorBody>;
  const status = e?.response?.status;
  if (!e?.response) {
    if (e?.code === 'ECONNABORTED' || /timeout/i.test(e?.message ?? '')) return t('errors.timeout');
    if (e?.code === 'ERR_NETWORK' || /network/i.test(e?.message ?? '')) return t('errors.offline');
    return extractErrorMessage(error);
  }
  if (status && status >= 500) return t('errors.server');
  return extractErrorMessage(error);
}
