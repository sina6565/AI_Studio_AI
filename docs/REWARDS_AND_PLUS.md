# Rewards (watch ads → credits) and SINA Plus plans

Status: 2026-12-20. Extends [MONETIZATION.md](MONETIZATION.md) (credits ledger, ad sessions, AdMob SSV,
Tapsell S2S, AdSense H5, Adivery, feature passes, Zarinpal adapter), which stays the reference for those parts.
This document covers the **SINA Plus plans** (prices, quotas, New Year promo, Plus-only features) and
**what Sina still has to provide before anything goes live**.

> Nothing here is live. Every real ad network and every payment gateway is **off by default**; no keys are in
> the repo. The purchase buttons say «به‌زودی پرداخت فعال می‌شود» / "Payments open soon" unless the
> development-only mock gateway is on. Quotas and the Plus gate are enforced only when `PLUS_GATING_ENABLED=true`.

## 1. Plans and prices

Decided by the owner's family (Niloufar for Sina, 2026-12-20). Single source of truth:
`backend/src/monetization/pricing.ts` (`DEFAULT_PLANS`, `DEFAULT_PROMO`). Prices are integers in minor units:
USD in cents, Iranian prices in **toman** (a gateway that wants rial gets toman × 10). Persian users see toman,
everyone else USD by default (`GET /api/v1/plans/pricing?locale=fa|en`, or `Accept-Language`). Every visitor can switch region (owner, 2026-12-23): **Iran** = toman via Zarinpal, **International** = USD via card (Stripe) — `?region=iran|international` (or `?currency=IRT|USD`) wins over the locale; the web remembers the choice in `localStorage` (`sina-pricing-region`). Checkout currency follows the gateway (Zarinpal → toman, Stripe → USD). USD prices updated by the owner on 2026-12-23 ($10/$25/$50 during the promo); toman unchanged.

| Plan | List price | New Year price (50% off) | Billed |
|---|---|---|---|
| Plus Monthly | $20 · ۱٬۵۰۰٬۰۰۰ تومان | **$10 · ۷۵۰٬۰۰۰ تومان** | every month |
| Plus Quarterly | $50 · ۳٬۵۰۰٬۰۰۰ تومان | **$25 · ۱٬۷۵۰٬۰۰۰ تومان** | every 3 months |
| Plus Yearly | $100 · ۷٬۰۰۰٬۰۰۰ تومان | **$50 · ۳٬۵۰۰٬۰۰۰ تومان** | once a year |

**New Year promo** — label «تخفیف ۵۰٪ سال نو» / "New Year 50% off", shown as struck-through list price + discounted
price. Window (configurable): `PLUS_PROMO_START=2026-12-20T00:00:00+03:30` (inclusive) to
`PLUS_PROMO_END=2027-04-03T00:00:00+03:30` (exclusive, so all of 2 April 2027 Tehran time is included — covers
1 January and Nowruz). `PLUS_PROMO_ENABLED=false` turns it off, `PLUS_PROMO_PERCENT` changes the size. The server
always prices from its own clock; the client never sends an amount.

## 2. Monthly quotas (per billing month, every plan resets every month)

| Each month | Monthly | Quarterly | Yearly | Source |
|---|---|---|---|---|
| Websites **(Plus-only)** | 2 | 5 | 10 | owner |
| Games | 1 | 3 | 5 | owner |
| Website exports | 1 | 2 | 5 | owner |
| Game exports | 1 | 2 | 5 | owner |
| Android (APK) exports **(Plus-only)** | 1 | 2 | 5 | owner |
| 3D characters **(Plus-only)** | 1 | 3 | 5 | owner |
| Images | 100 | 300 | 1000 | *Hark's proposal, editable* |
| Music & sound effects | 30 | 90 | 300 | *Hark's proposal, editable* |
| Text-to-speech (minutes) | 60 | 180 | 600 | *Hark's proposal, editable* |
| 3D assets | 10 | 30 | 100 | *Hark's proposal, editable* |
| Video storyboards | 5 | 15 | 50 | *Hark's proposal, editable* |
| Real video rendering | — | — | — | needs a GPU server; not in any plan |

Change any number without a code change: `PLUS_PLANS_JSON='{"plus_monthly":{"quotas":{"images":120}}}'`.

How it is enforced (`backend/src/monetization/quota.ts`):
- A billing month starts on the subscription's `periodStart` day (clamped to month end, e.g. 31 Jan → 28 Feb) and
  resets monthly for every plan. Counters live in `plan_usage` (one row per user/month/metric, atomic conditional
  `$inc`), with `plan_usage_events` so a failed or cancelled job gives its unit back exactly once.
- Jobs: website → `websites`; game build/creation/3D build → `games` (game *edits* are free); character →
  `characters_3d`; 3D asset → `assets_3d`; image → `images`; audio → `music`; TTS → `tts_minutes`
  (≈900 characters per minute); video → `storyboards`. Exports: `GET /website/:id/source.zip` →
  `website_exports`, `GET /game/:id/project.zip` → `game_exports` (one count per project), Android export → `apk_exports`.
  Direct routes `POST /tts/synthesize` and `POST /assets3d/instant` count too.
- Plus subscribers' quota-counted jobs cost **no credits**. Free users are not quota-limited; they keep paying per
  build with credits / feature passes as before. Admins are never limited.
- Refusals carry Persian and English text in `error.details.messages.{fa,en}`:
  - over quota → **403 `QUOTA_EXCEEDED`** `{metric, limit, used, resetsAt, planId}`
  - Plus-only feature without a plan → **402 `PLUS_REQUIRED`** `{feature, upgradeUrl:"/plus"}`

## 3. Plus-only features (gold "Plus" badge in web + app)

| Feature | Entitlement | Where the badge shows |
|---|---|---|
| Website builder | `website_build` | WEB world (web + app), Plus page, pricing table |
| Android (APK) export | `apk_export` (new) | Jobs page next to "Play" on Godot games (web), GAME world note (app), pricing table |
| 3D character | `character_3d` | CHARACTER world (web + app), Plus page, pricing table |

Game building stays on credits for free users and counts against the plan's game quota for Plus users.
`apk_export` cannot be bought as a credit pass. **APK export itself is not built yet**:
`POST /api/v1/game/:jobId/export/android` checks the Plus gate and the APK quota, then answers
`501 APK_EXPORT_UNAVAILABLE` until the build server has Godot's Android export templates and a signing keystore.

Note: main's gate still lists `game_build` and `asset_3d` as Plus features when `PLUS_GATING_ENABLED=true` (free
users open them with a credit pass). The badges follow the owner's list above; whether the game and 3D-asset gates
should stay is a question for Sina.

## 4. API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/v1/plans/pricing?locale=fa` | public | plans, promo-applied price in the locale's currency (plus both currencies), quotas, Plus-only list |
| GET | `/api/v1/plans/usage` | user | this billing month's use vs limits |
| GET | `/api/v1/plans/me` | user | plan, `planId`, `currentPeriodEnd`, entitlements, passes |
| POST | `/api/v1/plans/checkout {gateway, planId}` | user | server-priced checkout; `503 PAYMENTS_COMING_SOON` until a gateway is configured |
| POST | `/api/v1/plans/checkout/mock/confirm {reference}` | user | dev only (`PAYMENTS_MOCK_ENABLED`, impossible in production); activates the plan for its full period |
| GET | `/api/v1/plans/callback/zarinpal` | signed | Zarinpal return; HMAC binds user, time, **plan and amount** |
| POST | `/api/v1/game/:jobId/export/android` | user | Plus + quota check, then 501 (see above) |

Zarinpal (adapter from main) now charges the chosen plan's promo-applied price in rial (toman × 10) and sets
`planId`, `periodStart` and a period of 1 / 3 / 12 months. It stays off until `ZARINPAL_MERCHANT_ID` and
`ZARINPAL_CALLBACK_URL` are set (`PLUS_PRICE_IRR` is no longer used).

## 5. UI

- Web `/plus`: Free vs Plus comparison (Plus-only rows badged) and the new pricing table
  (`frontend/src/components/plus/PricingTable.tsx`): three plan cards with struck-through list price, promo
  label, monthly highlights and buy button, then a comparison table (price, build & export, media, video render).
  FA RTL + EN, 360 → 1440 px.
- App: new `Plus` screen (`mobile/src/screens/PlusScreen.tsx`) with the same cards and table, reachable from
  Home ("SINA Plus · plans and New Year offer") and the Reward hall. With the dev mock gateway the app runs checkout
  + confirm in place; with a real gateway it opens the gateway URL.
- Rewarded ads, credit passes and the ad-network list are unchanged from main (`EarnCredits`, `EarnScreen`).

## 6. Tests

- `backend/tests/plus-pricing.test.ts`: plan prices and quotas, overrides, promo on (1 Jan, Nowruz), window start
  inclusive / end exclusive, promo off and moved, `/plans/pricing` per locale, every metric of every plan stops at
  its limit with FA/EN 403, monthly reset (incl. quarterly, month-end clamp), refund releases a unit, job counted
  instead of credits, admin / free / gate-off not limited, ended subscription, `/plans/usage`, APK 402 with FA/EN,
  no APK pass, mock checkout per plan. **All dates come from an injected clock** (`monetization/clock.ts`
  `setClock`) or explicit env windows, so no test expires.
- `backend/tests/monetization-passes-payments.test.ts`: Zarinpal amount is server-priced (15,000,000 rial for
  Monthly with the promo off) and the signature rejects another plan or a cheaper amount.
- `frontend/src/components/plus/PricingTable.test.tsx`, `mobile/src/__tests__/plusPricing.test.tsx`: USD/toman,
  promo label and strike-through, coming-soon vs mock-enabled buy, badges, FA/EN key parity.

## 7. What Sina still has to provide

### A. Payment gateways (each is a separate, reviewed change with signed callbacks and tests)

| Channel | What Sina provides | Status |
|---|---|---|
| Website, Iranian users — **Zarinpal** | Merchant account (Shaparak-approved), merchant id, e-Namad, production callback URL `https://<api>/api/v1/plans/callback/zarinpal` | adapter built, off |
| Android on Cafe Bazaar — **Bazaar in-app billing (Poolakey)** | Bazaar developer account, app's RSA key, subscription SKUs for the three plans. Bazaar requires its own billing for digital goods inside the app | not built |
| Android on Google Play — **Play Billing** | Play Console, subscription products + base plans, service account for server verification (RTDN) | not built |
| International web (optional) | Stripe needs an eligible legal entity abroad | stub |

### B. Ad publisher accounts (rewarded ads stay off until these exist)

Tapsell (Iran, S2S activation), Adivery (Iran, app id + rewarded placement), Google AdMob (rewarded unit + SSV URL),
Google AdSense H5 Games Ads (web). Google networks do not pay accounts in Iran. Details and env names:
[MONETIZATION.md](MONETIZATION.md).

### C. Still open decisions

- Credits per build for **free** users (game per genre, website, 3D character) are still placeholders
  (`PLUS_FEATURE_COSTS_JSON`, `plusCatalog.ts`), as are credits per ad and daily caps.
- Confirm or change the **media quotas** Hark proposed (table above).
- Whether game building and 3D assets stay behind the Plus gate for free users (see §3).
- APK export: Godot Android export templates + release keystore on the build server.
- Privacy / consent text for ads, Iranian advertising rules and e-Namad (unchanged from MONETIZATION.md).

## 8. Turning it on (order)

1. Payment gateway account(s) and keys in the host's secret settings (never in git). 2. Test with
`ZARINPAL_SANDBOX=true`. 3. `PLUS_GATING_ENABLED=true` (turns on the Plus gate **and** the quotas).
4. Ad network accounts → native SDKs → `ADS_*` caps. Kill switch for ads: `ADS_REWARDS_PAUSED=true`.

## خلاصه برای سینا (فارسی)

- قیمت‌ها نهایی شد: ماهانه ۱٬۵۰۰٬۰۰۰ تومان (۱۰ دلار)، سه‌ماهه ۳٬۵۰۰٬۰۰۰ تومان (۲۵ دلار)، سالانه ۷٬۰۰۰٬۰۰۰ تومان (۱۰۰ دلار). تا ۱۳ فروردین ۱۴۰۶ (۲ آوریل ۲۰۲۷) «تخفیف ۵۰٪ سال نو» روی هر سه پلن فعال است.
- سهمیه‌ها ماهانه‌اند و در همهٔ پلن‌ها هر ماه از نو پر می‌شوند؛ سهمیه‌های رسانه (تصویر، موسیقی، گفتار، دارایی سه‌بعدی، استوری‌بورد) پیشنهاد Hark است و با یک متغیر محیطی قابل تغییر است.
- ساخت وب‌سایت، خروجی اندروید (APK) و کاراکتر سه‌بعدی مخصوص پلاس‌اند و نشان طلایی Plus دارند. خروجی APK هنوز به قالب خروجی اندروید Godot و کلید امضا نیاز دارد.
- پرداخت و تبلیغات واقعی خاموش است. از تو لازم است: حساب پذیرندهٔ زرین‌پال و اینماد برای وب، پرداخت درون‌برنامه‌ای بازار (Poolakey) برای اپ کافه‌بازار، Google Play Billing اگر اپ در گوگل‌پلی منتشر شود، و حساب‌های ناشر تپسل/ادیوری/ادموب/ادسنس.
