/** Tiny event bus so any component (header, landing, a locked button) can open the sign-in modal. */
import { CAMPAIGN_MODE } from '../../launch/campaign';
import { openGuestGate } from '../../explore/guest';

export type AuthMode = 'login' | 'signup';
export const OPEN_AUTH_EVENT = 'sina:open-auth';

export interface OpenAuthDetail { mode?: AuthMode; redirect?: string }

/** During the launch campaign there is no sign-up: the early-access modal opens instead. */
export function openAuthModal(detail: OpenAuthDetail = {}): void {
  if (CAMPAIGN_MODE) {
    openGuestGate({ redirect: detail.redirect });
    return;
  }
  window.dispatchEvent(new CustomEvent<OpenAuthDetail>(OPEN_AUTH_EVENT, { detail }));
}
