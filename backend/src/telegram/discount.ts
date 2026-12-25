/**
 * Telegram channel discount: account linking + membership check.
 *
 * 1. Signed-in user asks for a link: POST /api/v1/telegram/link -> a one-time
 *    code (stored only as a SHA-256 hash, TELEGRAM_LINK_CODE_TTL_SECONDS) and
 *    the deep link https://t.me/<bot>?start=<code>.
 * 2. The user presses Start in the bot. The bot receives "/start <code>"
 *    (webhook, or getUpdates when the user presses "Check" in SINA: polling
 *    works even while the free container sleeps).
 * 3. The code is consumed once; the sender's Telegram id is stored on the SINA
 *    account. One Telegram account -> one SINA account (unique index on
 *    users.telegramId) and one SINA account -> one Telegram account. A second
 *    SINA account that tries to reuse the same Telegram account is refused
 *    and flagged for admin review (anti-abuse, docs/ANTI_ABUSE.md).
 * 4. Membership is read with getChatMember (member / administrator / creator,
 *    or restricted + is_member). It is checked AGAIN at checkout: a user who
 *    left the channel pays the normal price.
 */
import crypto from 'crypto';
import { User } from '../database/models';
import { AppError } from '../types/errors';
import logger from '../utils/logger';
import { otpStore } from '../auth/otpStore';
import { getTelegramConfig } from './config';
import { TelegramUpdate, isChannelMember, telegram } from './TelegramClient';

const CODE_PREFIX = 'tg:link:';
const OFFSET_KEY = 'tg:updates:offset';
const MEMBER_PREFIX = 'tg:member:';
const BOT_NAME_KEY = 'tg:bot:username';

const hashCode = (code: string) => crypto.createHash('sha256').update(code).digest('hex');

export class TelegramDisabledError extends AppError {
  constructor() {
    super('TELEGRAM_DISABLED', 'The Telegram discount is not available on this server.', 503);
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

function assertEnabled() {
  const cfg = getTelegramConfig();
  if (!cfg.enabled) throw new TelegramDisabledError();
  return cfg;
}

async function botUsername(): Promise<string> {
  const cfg = getTelegramConfig();
  if (cfg.botUsername) return cfg.botUsername;
  const cached = await otpStore().get(BOT_NAME_KEY);
  if (cached) return cached;
  const me = await telegram.getMe();
  const name = String(me.username || '');
  if (name) await otpStore().set(BOT_NAME_KEY, name, 24 * 3600_000);
  return name;
}

/** A fresh one-time deep link for this user. Any earlier unused code for the user keeps working until it expires. */
export async function createLinkCode(userId: string): Promise<{ code: string; deepLink: string; expiresInSeconds: number }> {
  const cfg = assertEnabled();
  // Deep-link payloads allow A-Z a-z 0-9 _ - and at most 64 characters.
  const code = `s${crypto.randomBytes(24).toString('base64url')}`;
  await otpStore().set(CODE_PREFIX + hashCode(code), userId, cfg.linkCodeTtlSeconds * 1000);
  const name = await botUsername().catch(() => '');
  if (!name) throw new AppError('TELEGRAM_UNAVAILABLE', 'Telegram is not reachable right now. Please try again later.', 503);
  return { code, deepLink: `https://t.me/${name}?start=${code}`, expiresInSeconds: cfg.linkCodeTtlSeconds };
}

export type LinkOutcome =
  | 'linked'
  | 'already_linked'
  | 'telegram_in_use'
  | 'account_has_other_telegram'
  | 'bad_code'
  | 'no_code'
  | 'ignored';

const REPLIES: Record<Exclude<LinkOutcome, 'ignored'>, string> = {
  linked: 'حساب تلگرام شما به SINA AI STUDIO وصل شد. ✅\nYour Telegram account is now linked to SINA AI STUDIO.',
  already_linked: 'این حساب تلگرام از قبل به حساب SINA شما وصل است.\nThis Telegram account is already linked to your SINA account.',
  telegram_in_use: 'این حساب تلگرام به حساب SINA دیگری وصل است. هر حساب تلگرام فقط برای یک حساب SINA.\nThis Telegram account is already linked to another SINA account (one Telegram account per SINA account).',
  account_has_other_telegram: 'حساب SINA شما به حساب تلگرام دیگری وصل است.\nYour SINA account is already linked to a different Telegram account.',
  bad_code: 'این لینک نامعتبر یا منقضی است. از صفحه Plus در SINA یک لینک تازه بگیرید.\nThis link is invalid or expired. Get a new one from the Plus page in SINA.',
  no_code: 'برای تخفیف Plus، از صفحه Plus در SINA AI STUDIO دکمه «اتصال تلگرام» را بزنید.\nFor the Plus discount, press "Link Telegram" on the Plus page in SINA AI STUDIO.',
};

async function flagTelegramReuse(userId: string, ownerId: string): Promise<void> {
  try {
    const ids = [userId, ownerId];
    await User.updateMany(
      { _id: { $in: ids } },
      { $push: { abuseFlags: { $each: [{ reason: 'shared_telegram', relatedUserIds: ids, at: new Date() }], $slice: -20 } }, $set: { abuseReviewStatus: 'pending' } },
    );
  } catch (error) {
    logger.warn('[Telegram] could not flag Telegram reuse', { error: (error as Error).message });
  }
}

/** Handle one bot update. Only private "/start <code>" messages do anything. */
export async function processUpdate(update: TelegramUpdate): Promise<LinkOutcome> {
  const msg = update?.message;
  const text = typeof msg?.text === 'string' ? msg.text.trim() : '';
  if (!msg || !msg.from || msg.from.is_bot || msg.chat?.type !== 'private' || !/^\/start(@\w+)?(\s|$)/.test(text)) return 'ignored';
  const outcome = await linkFromStart(text.split(/\s+/)[1] || '', String(msg.from.id), msg.from.username);
  if (outcome !== 'ignored') {
    let reply = REPLIES[outcome];
    if (outcome === 'linked' || outcome === 'already_linked') {
      const member = await isMemberNow(String(msg.from.id)).catch(() => false);
      const cfg = getTelegramConfig();
      reply += member
        ? `\nعضو کانال هستید؛ تخفیف ${cfg.discountPercent}٪ Plus برای شما فعال است.\nYou are a channel member: ${cfg.discountPercent}% off Plus is on.`
        : `\nبرای فعال شدن تخفیف، عضو کانال شوید: ${cfg.channelUrl || cfg.channelId}\nJoin the channel to turn the discount on: ${cfg.channelUrl || cfg.channelId}`;
    }
    await telegram.sendMessage(msg.chat.id, reply).catch(() => undefined);
  }
  return outcome;
}

async function linkFromStart(code: string, telegramId: string, username?: string): Promise<LinkOutcome> {
  if (!code) return 'no_code';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) return 'bad_code';
  const key = CODE_PREFIX + hashCode(code);
  const userId = await otpStore().get(key);
  if (!userId) return 'bad_code';
  await otpStore().del(key); // single use

  const owner: any = await User.findOne({ telegramId }).select('_id').lean();
  if (owner && String(owner._id) !== userId) {
    await flagTelegramReuse(userId, String(owner._id));
    return 'telegram_in_use';
  }
  if (owner) return 'already_linked';
  const user: any = await User.findById(userId).select('_id telegramId').lean();
  if (!user) return 'bad_code';
  if (user.telegramId && user.telegramId !== telegramId) return 'account_has_other_telegram';
  try {
    const res: any = await User.updateOne(
      { _id: userId, $or: [{ telegramId: { $exists: false } }, { telegramId: null }] },
      { $set: { telegramId, telegramUsername: username ? String(username).slice(0, 64) : undefined, telegramLinkedAt: new Date() } },
    );
    if (res && res.matchedCount === 0) return 'account_has_other_telegram';
  } catch (error) {
    // Unique index: another account claimed this Telegram id at the same moment.
    if ((error as { code?: number }).code === 11000) return 'telegram_in_use';
    throw error;
  }
  logger.info('[Telegram] account linked', { userId });
  return 'linked';
}

let syncing: Promise<number> | null = null;

/** Poll mode: read and handle pending bot messages. Returns how many updates were read. Single-flight per process. */
export async function syncUpdates(): Promise<number> {
  const cfg = getTelegramConfig();
  if (!cfg.enabled || cfg.updatesMode !== 'poll') return 0;
  if (syncing) return syncing;
  syncing = (async () => {
    const store = otpStore();
    const offset = Number(await store.get(OFFSET_KEY)) || undefined;
    const updates = await telegram.getUpdates(offset);
    let next = offset || 0;
    for (const update of updates) {
      next = Math.max(next, update.update_id + 1);
      try {
        await processUpdate(update);
      } catch (error) {
        logger.warn('[Telegram] update failed', { error: (error as Error).message });
      }
      // Move the offset after each update so a crash never replays handled ones.
      await store.set(OFFSET_KEY, String(next), 30 * 24 * 3600_000);
    }
    return updates.length;
  })().finally(() => { syncing = null; });
  return syncing;
}

/** Live membership check (no cache). Throws on Telegram errors other than "user not found". */
export async function isMemberNow(telegramId: string): Promise<boolean> {
  const cfg = getTelegramConfig();
  try {
    const member = await telegram.getChatMember(cfg.channelId, telegramId);
    const ok = isChannelMember(member);
    if (cfg.memberCacheSeconds > 0) await otpStore().set(MEMBER_PREFIX + telegramId, ok ? '1' : '0', cfg.memberCacheSeconds * 1000);
    return ok;
  } catch (error) {
    const desc = String((error as { description?: string }).description || '').toLowerCase();
    // Never joined / unknown user: Telegram answers 400 "user not found" / "participant_id_invalid".
    if ((error as { errorCode?: number }).errorCode === 400 && /user not found|participant_id_invalid|member not found/.test(desc)) return false;
    throw error;
  }
}

async function isMemberCached(telegramId: string): Promise<boolean> {
  const cached = await otpStore().get(MEMBER_PREFIX + telegramId);
  if (cached === '1' || cached === '0') return cached === '1';
  return isMemberNow(telegramId);
}

export interface TelegramStatus {
  enabled: boolean;
  linked: boolean;
  member: boolean;
  eligible: boolean;
  discountPercent: number;
  channelUrl: string;
  telegramUsername?: string;
  /** Set when Telegram could not be reached; membership is then reported false. */
  error?: 'telegram_unavailable';
}

/**
 * Discount eligibility. `fresh` (used at checkout) always asks Telegram;
 * otherwise a short cache is fine for display. Fails closed: if Telegram cannot
 * be reached the user is not treated as a member.
 */
export async function telegramStatus(userId: string, opts: { fresh?: boolean } = {}): Promise<TelegramStatus> {
  const cfg = getTelegramConfig();
  const base = { enabled: cfg.enabled, linked: false, member: false, eligible: false, discountPercent: cfg.enabled ? cfg.discountPercent : 0, channelUrl: cfg.channelUrl };
  if (!cfg.enabled) return base;
  const user: any = await User.findById(userId).select('telegramId telegramUsername abuseReviewStatus').lean();
  if (!user?.telegramId) return base;
  let member = false;
  let error: TelegramStatus['error'];
  try {
    member = opts.fresh ? await isMemberNow(user.telegramId) : await isMemberCached(user.telegramId);
  } catch {
    error = 'telegram_unavailable';
  }
  // Accounts an admin confirmed as abusive (docs/ANTI_ABUSE.md) get no discount.
  const eligible = member && user.abuseReviewStatus !== 'confirmed';
  return { ...base, linked: true, member, eligible, telegramUsername: user.telegramUsername, ...(error ? { error } : {}) };
}

/** Percent off Plus for this user right now (0 when not eligible). Checked live at purchase time. */
export async function telegramDiscountPercent(userId: string): Promise<number> {
  const cfg = getTelegramConfig();
  if (!cfg.enabled) return 0;
  const status = await telegramStatus(userId, { fresh: true });
  return status.eligible ? cfg.discountPercent : 0;
}

/** Webhook mode: constant-time check of X-Telegram-Bot-Api-Secret-Token. */
export function checkWebhookSecret(header: string | undefined): boolean {
  const cfg = getTelegramConfig();
  if (!cfg.enabled || cfg.updatesMode !== 'webhook') return false;
  const want = Buffer.from(cfg.webhookSecret);
  const got = Buffer.from(String(header || ''));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
