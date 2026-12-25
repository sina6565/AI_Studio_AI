# Telegram channel discount for SINA Plus

Owner decision (2026-12-25): users who **sign up** and **join the project's Telegram
channel** get **50% off SINA Plus**. Built only on the free Telegram Bot API; no paid
service, no third-party code.

Status: implemented, **off** until the owner sets `TELEGRAM_BOT_TOKEN` and
`TELEGRAM_CHANNEL_ID` on the server. Channel: **@Sina_studio_AI**.

## How it works

1. The signed-in user opens **Plus** (`/plus`) on the web and presses **Link Telegram**.
   The server makes a one-time code (stored only as a SHA-256 hash, valid 15 minutes)
   and opens `https://t.me/<bot>?start=<code>`.
2. In Telegram the user presses **Start**. The bot receives `/start <code>`, links that
   Telegram account to the SINA account and answers (Persian + English) whether the
   discount is on or the user still has to join the channel.
3. The user joins **@Sina_studio_AI** (button on the Plus page) and presses
   **I've joined, check**. The server asks Telegram `getChatMember`; statuses
   `member`, `administrator`, `creator` (or `restricted` with `is_member`) count.
4. At **checkout** the server asks Telegram **again** (no cache). Member → the plan price
   is 50% lower; left the channel → normal price. The amount is computed on the server and
   HMAC-signed into the payment callback, so the browser cannot change it.

Rules
- **One Telegram account ↔ one SINA account** (unique index on `users.telegramId`). A second
  SINA account that tries the same Telegram account is refused and **both accounts are
  flagged** for admin review (`abuseFlags.reason = "shared_telegram"`, see `docs/ANTI_ABUSE.md`).
  A SINA account cannot switch to another Telegram account.
- Accounts an admin marked `abuseReviewStatus: "confirmed"` get no discount.
- If Telegram cannot be reached the user pays the normal price (fails closed).
- **Promo stacking:** by default the larger discount applies (New Year 50% and Telegram 50%
  → 50%, not 75%). `TELEGRAM_DISCOUNT_STACKS_WITH_PROMO=true` multiplies them. Owner to confirm.
- Only private chats and only `/start <code>` messages do anything; other messages are ignored.

### Why polling by default
The api container on SnapDeploy's free tier sleeps; a Telegram webhook would hit the "waking up"
page. In **poll** mode (default) the server reads pending bot messages with `getUpdates` when the
user presses **check** (or reloads the Plus page) — that request wakes the container itself.
`TELEGRAM_UPDATES_MODE=webhook` is available for an always-on host.

## Owner setup (once)

### 1. Create the bot with @BotFather
1. In Telegram open **@BotFather** (blue check mark) and send `/newbot`.
2. Name: e.g. `SINA AI STUDIO`. Username: must end in `bot`, e.g. `SinaStudioAIBot`.
3. BotFather replies with the **token** (`123456789:AA…`). Treat it like a password:
   never in git, never in chat, only in the hosting provider's secret settings.
4. Optional, in BotFather: `/setdescription`, `/setuserpic` (SINA logo),
   `/setabouttext`. Leave **privacy mode** on (the bot only needs `/start` in private chats).

### 2. Make the bot an admin of the channel
1. Open **@Sina_studio_AI** → channel info → **Administrators** → **Add Admin** → search the bot's
   username → add it.
2. It needs **no** rights: switch every permission off (post, edit, delete, invite…) and save.
   Being an administrator is what lets `getChatMember` read members of a channel.

### 3. Set the server environment (SnapDeploy → api container → Environment)
| Name | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | the token from BotFather (secret) |
| `TELEGRAM_CHANNEL_ID` | `@Sina_studio_AI` |
| `TELEGRAM_BOT_USERNAME` | the bot username without `@` (optional; read with `getMe` when empty) |

Redeploy (or restart) the container. `GET /api/v1/telegram/config` must answer
`{"enabled":true,"discountPercent":50,"channelUrl":"https://t.me/Sina_studio_AI"}`.

### 4. Test
1. Sign in on the site, open `/plus`, press **Link Telegram**, press **Start** in the bot.
2. The bot answers "linked" and asks you to join. Join the channel, press **check** on the site:
   "Discount active: 50% off Plus at checkout".
3. Leave the channel, press check: the discount disappears. A checkout started now is full price.

Do **not** use the same bot token in two places in poll mode (two servers calling `getUpdates`
would steal each other's messages).

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/v1/telegram/config` | public | `{enabled, discountPercent, channelUrl}` |
| POST | `/api/v1/telegram/link` | user | `{deepLink, expiresInSeconds}` (one-time code) |
| GET | `/api/v1/telegram/status` | user | reads pending bot messages (poll mode), then `{linked, member, eligible, discountPercent, channelUrl, prices[]}` |
| POST | `/api/v1/telegram/webhook` | Telegram (`X-Telegram-Bot-Api-Secret-Token`) | webhook mode only; 404 otherwise |

Errors: `503 TELEGRAM_DISABLED` (not configured), `503 TELEGRAM_UNAVAILABLE` (Telegram unreachable
while making a link), `429 RATE_LIMITED`.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | empty | BotFather token; empty = feature off |
| `TELEGRAM_CHANNEL_ID` | empty (example `@Sina_studio_AI`) | channel the user must join; empty = feature off |
| `TELEGRAM_DISCOUNT_ENABLED` | `true` | kill switch (`false` turns it off with keys set) |
| `TELEGRAM_BOT_USERNAME` | empty | bot username for the deep link (else `getMe`) |
| `TELEGRAM_CHANNEL_URL` | from `@username` | public channel link (set it for a numeric `-100…` channel id) |
| `TELEGRAM_DISCOUNT_PERCENT` | `50` | 1–90 |
| `TELEGRAM_DISCOUNT_STACKS_WITH_PROMO` | `false` | multiply with the New Year promo instead of taking the larger |
| `TELEGRAM_UPDATES_MODE` | `poll` | `webhook` needs `TELEGRAM_WEBHOOK_SECRET` (16+ chars), else falls back to poll |
| `TELEGRAM_WEBHOOK_SECRET` | empty | `secret_token` given to `setWebhook` |
| `TELEGRAM_LINK_CODE_TTL_SECONDS` | `900` | link code lifetime |
| `TELEGRAM_MEMBER_CACHE_SECONDS` | `300` | display-only cache; checkout always asks Telegram |
| `TELEGRAM_API_BASE`, `TELEGRAM_TIMEOUT_MS`, `TELEGRAM_RATE_LIMIT_PER_MINUTE` | Bot API, `8000`, `10` | advanced |

Webhook mode (optional, always-on host only):
`https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<api-host>/api/v1/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>&allowed_updates=["message"]`
(run it from your own browser; never paste the token anywhere else).

## Storage and privacy
- On the user: `telegramId`, `telegramUsername`, `telegramLinkedAt`.
- Link codes, the `getUpdates` offset and the short membership cache live in the phone-OTP store
  (memory, or Redis with `PHONE_OTP_REDIS=true`).
- Owner follow-up: the Privacy Policy does not mention the Telegram id/username yet; add it
  (and bump the legal version) before turning the discount on.

## Code and tests
- `backend/src/telegram/config.ts`, `TelegramClient.ts`, `discount.ts`; `backend/src/api/routes/telegram.ts`
- price: `backend/src/monetization/pricing.ts` (`priceFor(..., memberDiscountPercent)`), checkout:
  `backend/src/api/routes/plans.ts`, `monetization/payments.ts`
- web: `frontend/src/components/plus/TelegramDiscount.tsx` on `/plus`
- tests (Telegram API mocked): `backend/tests/telegram-discount.test.ts`,
  `frontend/src/components/plus/TelegramDiscount.test.tsx`
