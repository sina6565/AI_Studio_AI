/**
 * Explore / campaign lock (owner, 2026-12-21). During the launch campaign
 * (CAMPAIGN_MODE) nobody can run a feature: visitors browse every page and
 * world, and every action opens "Coming soon — register your email for early
 * access". The API clients refuse those calls locally, so no request leaves the
 * browser; the only call allowed is the email registration (plus contact
 * forms). Outside the campaign the same lock applies to signed-out visitors
 * only, and the modal offers a free account instead.
 */
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { CAMPAIGN_MODE } from '../launch/campaign';

export const OPEN_GUEST_GATE_EVENT = 'sina:open-guest-gate';
export const GUEST_BLOCKED = 'GUEST_EXPLORE';

export interface GuestGateDetail { redirect?: string }

export function openGuestGate(detail: GuestGateDetail = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<GuestGateDetail>(OPEN_GUEST_GATE_EVENT, { detail }));
}

/** Rejected promise value for a call the client refused to send. */
export class GuestBlockedError extends Error {
  readonly code = GUEST_BLOCKED;
  constructor(readonly url: string) {
    super(GUEST_BLOCKED);
    this.name = 'GuestBlockedError';
  }
}

export const isGuestBlocked = (e: unknown): boolean => (e as { code?: string } | null)?.code === GUEST_BLOCKED;

type Rule = [method: string, pattern: RegExp];
/** Always allowed: health, email registration, contact forms. */
const ALWAYS: Rule[] = [
  ['*', /^\/v1\/health$/],
  ['post', /^\/v1\/waitlist$/],
  ['post', /^\/v1\/contact$/],
];
/** Also allowed for signed-out visitors outside the campaign: sign-in/up, guide, public plans. */
const GUEST: Rule[] = [
  ['post', /^\/v1\/auth\/(login|register|google|phone\/start|phone\/verify)$/],
  ['get', /^\/v1\/auth\/providers$/],
  ['post', /^\/v1\/guide\/ask$/],
  ['get', /^\/v1\/plans(\/pricing)?$/],
  ['get', /^\/v1\/credits\/ads\/providers$/],
];

export function isPublicCall(method: string | undefined, url: string | undefined, campaign: boolean = CAMPAIGN_MODE): boolean {
  const m = (method || 'get').toLowerCase();
  const path = String(url || '').split('?')[0].replace(/^https?:\/\/[^/]+/, '').replace(/^\/api(?=\/v1\/)/, '');
  const rules = campaign ? ALWAYS : [...ALWAYS, ...GUEST];
  return rules.some(([pm, re]) => (pm === '*' || pm === m) && re.test(path));
}

/** True when actions are locked for this visitor (campaign: everyone; otherwise signed-out only). */
export function actionsLocked(token: string | null, campaign: boolean = CAMPAIGN_MODE): boolean {
  return campaign || !token;
}

/**
 * Refuse every locked call. Reads (GET) fail quietly so a page can show its
 * empty state; writes also open the modal.
 */
export function installGuestGuard(instance: AxiosInstance, getToken: () => string | null, campaign: boolean = CAMPAIGN_MODE): void {
  instance.interceptors.request.use((request: InternalAxiosRequestConfig) => {
    if (!actionsLocked(getToken(), campaign) || isPublicCall(request.method, request.url, campaign)) return request;
    if ((request.method || 'get').toLowerCase() !== 'get') openGuestGate();
    return Promise.reject(new GuestBlockedError(String(request.url || '')));
  });
}
