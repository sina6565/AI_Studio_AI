/**
 * Free AI credits are tied to a verified phone number (docs/ANTI_ABUSE.md).
 *
 * Phone numbers are unique per account, so a person cannot collect the daily
 * free grant twice by opening a second email account. The requirement is:
 * - FREE_CREDITS_REQUIRE_PHONE=true  -> always on;
 * - FREE_CREDITS_REQUIRE_PHONE=false -> always off;
 * - empty (default) -> on only when phone sign-in is enabled AND live (real
 *   SMS), because in test mode anyone can "verify" any number.
 * Users without a verified phone keep their account, purchased/earned credits
 * and Plus; they only miss the daily FREE grant until they verify a number
 * (POST /api/v1/auth/phone/link/start + /verify).
 */
import { isPhoneAuthEnabled, phoneAuthMode } from '../phone';

export function freeCreditsRequirePhone(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = String(env.FREE_CREDITS_REQUIRE_PHONE || '').trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return isPhoneAuthEnabled() && phoneAuthMode() === 'live';
}

type Checker = (userId: string) => Promise<boolean>;

const defaultChecker: Checker = async (userId) => {
  // Lazy import keeps the credits module free of a hard Mongo dependency.
  const { User } = await import('../../database/models');
  const user: any = await User.findById(userId).select('isPhoneVerified phone').lean();
  return Boolean(user?.isPhoneVerified && user?.phone);
};
let checker: Checker = defaultChecker;

/** Tests / alternative stores. null restores the Mongo checker. */
export function setPhoneVerifiedChecker(next: Checker | null): void { checker = next || defaultChecker; }

/** True when this user may receive free credits now. Fails closed only when the requirement is on. */
export async function freeGrantAllowed(userId: string): Promise<boolean> {
  if (!freeCreditsRequirePhone()) return true;
  try {
    return await checker(userId);
  } catch {
    return false;
  }
}
