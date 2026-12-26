/**
 * Multi-account and abuse guard for sign-up / sign-in (docs/ANTI_ABUSE.md).
 *
 * - beforeSignup(): per-IP and per-device sign-up rate limits, and a cap on
 *   accounts per device (MAX_ACCOUNTS_PER_DEVICE, default 2).
 * - afterSignup() / onSignIn(): remember the hashed device on the account and,
 *   when the same device is already on another account, FLAG all of them for
 *   admin review (abuseFlags). Nothing is deleted or blocked automatically.
 *
 * Counters live in the phone-OTP store (memory, or Redis with PHONE_OTP_REDIS=true).
 */
import { User } from '../../database/models';
import { AppError } from '../../types/errors';
import logger from '../../utils/logger';
import { otpStore } from '../otpStore';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DEVICES_PER_ACCOUNT = 10;

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return process.env[name] !== undefined && process.env[name] !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function antiAbuseLimits() {
  return {
    maxAccountsPerDevice: intEnv('MAX_ACCOUNTS_PER_DEVICE', 2),
    signupPerIpDaily: intEnv('SIGNUP_PER_IP_DAILY', 20),
    signupPerDeviceDaily: intEnv('SIGNUP_PER_DEVICE_DAILY', 3),
  };
}

const today = (now: number) => new Date(now).toISOString().slice(0, 10);

export interface SignupContext { ip?: string; deviceHash?: string; now?: number }

/** Throws 429 / 403 when this sign-up would break a limit. Call before creating the user. */
export async function beforeSignup(ctx: SignupContext): Promise<void> {
  const limits = antiAbuseLimits();
  const day = today(ctx.now ?? Date.now());
  const store = otpStore();
  if (ctx.ip && limits.signupPerIpDaily > 0) {
    const n = Number(await store.get(`signup:ip:${day}:${ctx.ip}`)) || 0;
    if (n >= limits.signupPerIpDaily) throw new AppError('SIGNUP_RATE_LIMITED', 'Too many new accounts from this network today. Please try again tomorrow.', 429);
  }
  if (ctx.deviceHash && limits.signupPerDeviceDaily > 0) {
    const n = Number(await store.get(`signup:dev:${day}:${ctx.deviceHash}`)) || 0;
    if (n >= limits.signupPerDeviceDaily) throw new AppError('SIGNUP_RATE_LIMITED', 'Too many new accounts from this device today.', 429);
  }
  if (ctx.deviceHash && limits.maxAccountsPerDevice > 0) {
    const existing = await User.countDocuments({ deviceHashes: ctx.deviceHash });
    if (existing >= limits.maxAccountsPerDevice) {
      throw new AppError('DEVICE_ACCOUNT_LIMIT', 'This device already has the maximum number of accounts. Please sign in to your existing account.', 403);
    }
  }
}

async function linkDevice(userId: string, deviceHash: string, reason: 'shared_device'): Promise<void> {
  // Remember the device on this account (bounded list, no duplicates).
  await User.updateOne(
    { _id: userId, deviceHashes: { $ne: deviceHash } },
    { $push: { deviceHashes: { $each: [deviceHash], $slice: -MAX_DEVICES_PER_ACCOUNT } } },
  );
  const others = await User.find({ deviceHashes: deviceHash, _id: { $ne: userId } }).select('_id').limit(20).lean();
  if (!others.length) return;
  const ids = [userId, ...others.map((o: any) => String(o._id))];
  const flag = { reason, relatedUserIds: ids, at: new Date() };
  // Flag every account on the device for review; already-flagged pairs are not duplicated.
  await User.updateMany(
    { _id: { $in: ids }, 'abuseFlags.relatedUserIds': { $not: { $all: ids } } },
    { $push: { abuseFlags: { $each: [flag], $slice: -20 } }, $set: { abuseReviewStatus: 'pending' } },
  );
  logger.warn('[AntiAbuse] Accounts share a device; flagged for review', { accounts: ids.length });
}

/** After a new account was created. Never throws (best effort). */
export async function afterSignup(userId: string, ctx: SignupContext): Promise<void> {
  const day = today(ctx.now ?? Date.now());
  try {
    if (ctx.ip) await otpStore().incr(`signup:ip:${day}:${ctx.ip}`, DAY_MS);
    if (ctx.deviceHash) {
      await otpStore().incr(`signup:dev:${day}:${ctx.deviceHash}`, DAY_MS);
      await linkDevice(userId, ctx.deviceHash, 'shared_device');
    }
  } catch (error) {
    logger.warn('[AntiAbuse] afterSignup bookkeeping failed', { message: error instanceof Error ? error.message : String(error) });
  }
}

/** On every sign-in: remember the device and flag sharing. Never blocks a sign-in. */
export async function onSignIn(userId: string, ctx: SignupContext): Promise<void> {
  if (!ctx.deviceHash) return;
  try {
    await linkDevice(userId, ctx.deviceHash, 'shared_device');
  } catch (error) {
    logger.warn('[AntiAbuse] onSignIn bookkeeping failed', { message: error instanceof Error ? error.message : String(error) });
  }
}
