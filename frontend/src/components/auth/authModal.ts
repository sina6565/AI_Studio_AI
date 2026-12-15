/** Tiny event bus so any component (header, landing, a locked button) can open the sign-in modal. */
export type AuthMode = 'login' | 'signup';
export const OPEN_AUTH_EVENT = 'sina:open-auth';

export interface OpenAuthDetail { mode?: AuthMode; redirect?: string }

export function openAuthModal(detail: OpenAuthDetail = {}): void {
  window.dispatchEvent(new CustomEvent<OpenAuthDetail>(OPEN_AUTH_EVENT, { detail }));
}
