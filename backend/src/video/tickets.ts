/**
 * SINA Video Router - generation tickets.
 *
 * Monetization (owner rule 2026-12-23): every video needs a fresh,
 * server-verified rewarded-ad view. The router keeps that rule by consuming
 * the existing one-time ad-gate token (monetization/ads/adGate.ts) on the
 * server BEFORE any engine is called, and handing back a short-lived ticket:
 *
 *   POST /video/ticket {adGateToken}  -> consume the ad view -> ticket
 *   browser generates with the ticket's engine plan (visitor's own HF quota)
 *   POST /video/complete {ticket}     -> ticket spent (browser path)
 *   POST /video/route {ticket, ...}   -> server fallback, spends the ticket on success
 *
 * A ticket is HMAC-signed (JWT secret, separate purpose label), bound to the
 * user, valid for VIDEO_TICKET_TTL_SECONDS (default 15 min) and unlocks ONE
 * video. Spent tickets are remembered in memory until they expire (one API
 * instance; with several instances a replay inside the TTL is possible, which
 * docs/VIDEO_ROUTER.md records).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import config from '../config';

export interface TicketClaims { jti: string; uid: string; exp: number; gate: boolean }

const spent = new Map<string, number>();

const ttlSeconds = (env: NodeJS.ProcessEnv = process.env): number => {
  const n = Number(env.VIDEO_TICKET_TTL_SECONDS);
  return Number.isFinite(n) && n >= 30 ? Math.min(n, 3600) : 15 * 60;
};

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = (body: string) => createHmac('sha256', `${config.jwt.secret}:sina-video-ticket:v1`).update(body).digest('base64url');

function prune(nowSec: number): void {
  for (const [jti, exp] of spent) if (exp < nowSec) spent.delete(jti);
}

/** A new ticket for one video. `gate` records whether an ad view was consumed for it. */
export function issueTicket(userId: string, gate: boolean, now = Date.now(), env: NodeJS.ProcessEnv = process.env): { ticket: string; expiresAt: string; claims: TicketClaims } {
  const claims: TicketClaims = { jti: randomBytes(16).toString('base64url'), uid: userId, exp: Math.floor(now / 1000) + ttlSeconds(env), gate };
  const body = b64u(JSON.stringify(claims));
  return { ticket: `${body}.${sign(body)}`, expiresAt: new Date(claims.exp * 1000).toISOString(), claims };
}

export type TicketProblem = 'VIDEO_TICKET_INVALID' | 'VIDEO_TICKET_EXPIRED' | 'VIDEO_TICKET_USED';

/** The ticket's claims, or why it cannot be used by this user now. */
export function checkTicket(ticket: unknown, userId: string, now = Date.now()): { ok: true; claims: TicketClaims } | { ok: false; problem: TicketProblem } {
  if (typeof ticket !== 'string' || ticket.length > 600) return { ok: false, problem: 'VIDEO_TICKET_INVALID' };
  const [body, mac, extra] = ticket.split('.');
  if (!body || !mac || extra !== undefined) return { ok: false, problem: 'VIDEO_TICKET_INVALID' };
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, problem: 'VIDEO_TICKET_INVALID' };
  let claims: TicketClaims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, problem: 'VIDEO_TICKET_INVALID' };
  }
  if (!claims || claims.uid !== userId || typeof claims.jti !== 'string') return { ok: false, problem: 'VIDEO_TICKET_INVALID' };
  const nowSec = Math.floor(now / 1000);
  if (!(claims.exp > nowSec)) return { ok: false, problem: 'VIDEO_TICKET_EXPIRED' };
  prune(nowSec);
  if (spent.has(claims.jti)) return { ok: false, problem: 'VIDEO_TICKET_USED' };
  return { ok: true, claims };
}

/** Spend a checked ticket. Returns false when it was already spent (a race). */
export function spendTicket(claims: TicketClaims): boolean {
  if (spent.has(claims.jti)) return false;
  spent.set(claims.jti, claims.exp);
  return true;
}

/** Tests only. */
export const resetTicketsForTest = (): void => spent.clear();
