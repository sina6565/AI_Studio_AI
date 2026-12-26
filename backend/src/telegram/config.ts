/**
 * Telegram channel discount (owner decision 2026-12-25): a signed-up user who
 * links their Telegram account and is a member of the project's channel gets
 * TELEGRAM_DISCOUNT_PERCENT (default 50) off SINA Plus. Uses only the free
 * Telegram Bot API. OFF unless TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID are
 * both set. Setup: docs/TELEGRAM_DISCOUNT.md.
 */

export type TelegramUpdatesMode = 'poll' | 'webhook';

export interface TelegramConfig {
  enabled: boolean;
  botToken: string;
  /** "@Sina_studio_AI" or a numeric "-100…" id. The bot must be an admin of this channel. */
  channelId: string;
  /** Public link shown to users; derived from an @username channel id when not set. */
  channelUrl: string;
  /** Bot username without "@" (for the t.me deep link); read with getMe when empty. */
  botUsername: string;
  discountPercent: number;
  /** true = the Telegram discount multiplies with an active promo; false (default) = the larger one applies. */
  stacksWithPromo: boolean;
  /** poll (default): the server reads pending /start messages with getUpdates when the user checks. webhook: Telegram pushes them. */
  updatesMode: TelegramUpdatesMode;
  webhookSecret: string;
  apiBase: string;
  timeoutMs: number;
  linkCodeTtlSeconds: number;
  memberCacheSeconds: number;
}

const bool = (v: string | undefined, fallback: boolean): boolean => {
  if (v === undefined || v.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
};
const int = (v: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

export function channelUrlFor(channelId: string): string {
  const id = channelId.trim();
  return /^@[A-Za-z0-9_]{4,64}$/.test(id) ? `https://t.me/${id.slice(1)}` : '';
}

export function getTelegramConfig(env: NodeJS.ProcessEnv = process.env): TelegramConfig {
  const botToken = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const channelId = (env.TELEGRAM_CHANNEL_ID || '').trim();
  const webhookSecret = (env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const wantsWebhook = (env.TELEGRAM_UPDATES_MODE || '').trim().toLowerCase() === 'webhook';
  return {
    enabled: Boolean(botToken && channelId) && bool(env.TELEGRAM_DISCOUNT_ENABLED, true),
    botToken,
    channelId,
    channelUrl: (env.TELEGRAM_CHANNEL_URL || '').trim() || channelUrlFor(channelId),
    botUsername: (env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, ''),
    discountPercent: int(env.TELEGRAM_DISCOUNT_PERCENT, 50, 1, 90),
    stacksWithPromo: bool(env.TELEGRAM_DISCOUNT_STACKS_WITH_PROMO, false),
    // A webhook without its secret would accept forged updates: fall back to polling.
    updatesMode: wantsWebhook && webhookSecret.length >= 16 ? 'webhook' : 'poll',
    webhookSecret,
    apiBase: (env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, ''),
    timeoutMs: int(env.TELEGRAM_TIMEOUT_MS, 8000, 500, 60000),
    linkCodeTtlSeconds: int(env.TELEGRAM_LINK_CODE_TTL_SECONDS, 15 * 60, 60, 24 * 3600),
    memberCacheSeconds: int(env.TELEGRAM_MEMBER_CACHE_SECONDS, 300, 0, 24 * 3600),
  };
}
