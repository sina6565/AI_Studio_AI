# Rewards (watch ads → credits) and SINA Plus

Status: 2026-12-16. Extends [MONETIZATION.md](MONETIZATION.md) (credits ledger, ad sessions,
AdMob SSV, Tapsell S2S, AdSense H5, payment stubs), which stays the reference for the parts
built on 2026-12-10. This document covers what was added on top and, above all,
**what Sina has to provide or decide before anything goes live**.

> Nothing here is live. Every real ad network and every payment gateway is **off by default**.
> Real ads and real payments need Sina's own publisher / merchant accounts. All prices are
> **placeholders — needs Sina's decision**.

## 1. What is built

### Backend (`backend/src/monetization/`)

| Piece | What it does | Default |
|---|---|---|
| Ad provider registry (`ads/AdRewardService.ts`) | One adapter per network: `dev-mock`, `adsense-h5` (web), `admob` (app, SSV), `tapsell` (Iran, S2S), **`adivery` (Iran, new)**, `yektanet` (stub) | only `dev-mock`, and only outside production |
| **Adivery reward callback** (`ads/adiverySsv.ts`, `GET /api/v1/credits/ads/callback/adivery`) | Adivery's server calls us with `uid`, `pid`, `eid` ([docs](https://docs.adivery.com/server)). `uid` must be our one-time `sessionId.nonce`; `eid` pays once ever; `pid` must be one of our placements; a long shared secret in the URL is required because Adivery does not sign the call | off (`ADIVERY_S2S_ENABLED=false`) |
| **Per-network limits** | Each network gets its own reward and daily cap, never above the global ones. Client-attested AdSense H5 defaults to **2 credits, 3 ads/day** | on |
| **Kill switch** | `ADS_REWARDS_PAUSED=true` stops new sessions and payouts at once (credits already earned are untouched) | off |
| **Plus catalog** (`plusCatalog.ts`) | Credit price per build for the three Plus features — **game**, **website**, **3D character** — and the game price **per genre** (all 11 genres, `slide_puzzle` included). Subscription price (IRT / USD) | placeholders |
| Genre-aware charging | When `CREDITS_ENFORCEMENT_ENABLED=true`, a game build is charged by its genre, computed on the server from the job input (the client never sends a price) | charging off |
| 3D character entitlement | New Plus feature `character_3d` (job type `character_generation`) | gate off |
| **Mock payment gateway** (`payments.ts` `MockGateway`) | Development-only fake checkout so the Plus flow can be tested end to end: server-issued, single-use, 10-minute reference bound to the user | off; **impossible in production** |
| Zarinpal / Stripe | Still stubs (`503 PAYMENTS_COMING_SOON`) | — |

New / changed endpoints (all under `/api/v1`):

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/credits/ads/callback/adivery?key=…&uid=…&pid=…&eid=…` | Adivery + shared secret | reward callback; replays answer 200 `{duplicate:true}` |
| GET | `/credits/ads/providers` | user | now also returns each network's `limits` and `paused` |
| GET | `/plans/catalog` | public | Plus features with credit prices, per-genre game prices, subscription price, `needsOwnerDecision` |
| GET | `/plans/quote?feature=game&genre=slide_puzzle` | user | what one build costs this user now, balance, affordable, entitled |
| POST | `/plans/checkout {gateway:"mock"}` | user | dev only (`PAYMENTS_MOCK_ENABLED`) |
| POST | `/plans/checkout/mock/confirm {reference}` | user | dev only; activates Plus for 30 days |

### Web (`frontend/src/pages/rewards/`, `frontend/src/pages/plus/`)

- `/earn-credits` — painted-universe Rewards page: golden core with today's-ads ring and the balance,
  watch-an-ad button (AdSense H5 when enabled, otherwise the dev practice ad), the four networks
  (Tapsell, Adivery, AdMob, Google web) with live/waiting status, fair-play note, credit history.
- `/plus` and `/pricing` — Plus page: game / website / 3D-character planets with credits per build,
  price per game genre, Free vs Plus, ways to pay ("coming soon"), placeholder-price notice.
- Copy lives in its own i18n namespace (`rewards.en.json`, `rewards.fa.json`), FA + EN, RTL.
- `pages/EarnCredits.tsx` and `pages/Plus.tsx` are now one-line re-exports, so `App.tsx` did not change.

### Mobile (`mobile/src/rewards/`)

- `RewardsScreen`, `PlusScreen` (same art and copy as the web), and a `RewardsEntry` card on the
  Dashboard. Two stack routes (`Rewards`, `Plus`) for signed-in users.
- `adBridge.ts`: Tapsell / Adivery / AdMob bridges that look for a native module
  (`NativeModules.SinaTapsell`, `SinaAdivery`, `SinaAdMob`). **No native ad SDK is in this build**,
  so they report "unavailable" and the app only offers the development practice ad.

## 2. Security model (why a client can't mint credits)

- Every credit change happens on the server and has an idempotency key (`ad:<session>`, `spend:<job>`, …).
- Ad sessions: server nonce (stored only as a SHA-256 hash, compared in constant time), single-use claim,
  expiry, minimum watch time, open-session cap, per-day start cap, global daily cap (atomic at payout),
  per-network daily cap, per-user rate limit, kill switch.
- Server-confirmed networks (AdMob SSV signature, Tapsell S2S, Adivery callback + secret) can't be completed
  from the app (`AD_SERVER_CALLBACK_ONLY`); each network's view id (`transaction_id`, `suggestionId`, `eid`)
  pays once across all sessions and users.
- The reward amount and the build price are always the server's numbers; anything the client sends is ignored.
- All credit / plan endpoints require a signed-in user except the network callbacks (each authenticated by
  its own signature or secret) and the public price lists.
- Tests: `backend/tests/rewards-plus.test.ts` (forged / unauthenticated callbacks, wrong nonce, replay across
  sessions, parameter pollution, cross-user, client-chosen amounts, caps, pause, production guards, mock gateway
  abuse), plus the existing `ads-reward`, `credits-ledger`, `monetization-api` suites;
  `frontend/src/pages/rewards/RewardsPage.test.tsx`; `mobile/src/__tests__/rewards.test.tsx`.

Known limits (honest list):
- AdSense H5 on the web is **client-attested** (Google gives no server callback). Keep its reward small.
- Multi-account farming from one device/IP is limited only by per-user caps; no device fingerprinting yet.
- The mock gateway keeps pending checkouts in memory (dev only).
- Game builds with `genre: "auto"` are charged the base game price (the genre is decided later in the pipeline).

## 3. What Sina must provide or decide

Nothing below is needed for testers today. Real ads and payments stay off until these are done.

### A. Ad publisher accounts (one per network)

| Network | Sina provides | Where it goes |
|---|---|---|
| **Tapsell** (Iran, Android) | Publisher account, app registered, rewarded zone id; ask publishers@tapsell.ir to **activate S2S verification** and confirm it works with the Mediation SDK | `TAPSELL_S2S_ENABLED=true`; zone id in the Android build |
| **Adivery** (Iran, Android) | Publisher account, app id, **rewarded placement id(s)**; in the placement settings set the reward URL to `https://<api-host>/api/v1/credits/ads/callback/adivery?key=<SECRET>` | `ADIVERY_S2S_ENABLED=true`, `ADIVERY_CALLBACK_SECRET=<64 random chars>`, `ADIVERY_REWARDED_PLACEMENT_IDS=<ids>` |
| **Google AdMob** (Android/iOS, international) | AdMob account, app, **Rewarded** ad unit, SSV callback URL `…/api/v1/credits/ads/callback/admob` (press *Verify URL*) | `ADMOB_SSV_ENABLED=true`, `ADMOB_AD_UNIT_IDS=…` |
| **Google AdSense H5 Games Ads** (web) | Approved AdSense account for the production domain + H5 Games Ads approval; `ads.txt` line | `ADSENSE_H5_ENABLED=true`, `ADSENSE_CLIENT_ID=ca-pub-…` |
| Yektanet | Optional: ask whether a rewarded product with server confirmation exists (public docs show none) | — |

Note on sanctions: Google AdMob/AdSense do not pay out to accounts in Iran; using them needs an
eligible account/entity outside Iran. Decide which networks serve which audience before signing up.

After the accounts exist, a follow-up change adds the native SDKs to the Android app (Expo config plugin /
dev build): Tapsell and Adivery SDKs, Google Mobile Ads SDK. The app must:
- AdMob: set `ServerSideVerificationOptions{userId, customData}` from `POST /credits/ads/start`, then poll the session.
- Adivery: call `Adivery.setUserId(customData)` right before showing the ad, then poll the session.
- Tapsell: after `onRewarded`, send the ad id as `payload.suggestionId` to `/credits/ads/complete`.

### B. Secrets

Generate locally and put them **only** in the hosting provider's secret settings (Render dashboard), never in git:
`ADIVERY_CALLBACK_SECRET` (e.g. `openssl rand -base64 48`), Zarinpal merchant id, Stripe keys.

### C. Pricing decision (all placeholders today)

| Item | Placeholder | Sina decides | Env |
|---|---|---|---|
| Game build | 10 credits | ? | `PLUS_FEATURE_COSTS_JSON` `game` |
| — per genre | quiz 6, slide_puzzle 6, match3 8, arena3d 10, runner3d 10, others 10 | ? | `…"genres":{…}` |
| Website build | 10 credits | ? | `website` |
| 3D character | 8 credits | ? | `character_3d` |
| Credits per ad | 5 (AdSense web: 2) | ? | `ADS_REWARD_CREDITS`, `ADS_PROVIDER_LIMITS_JSON` |
| Ads per day | 10 (AdSense web: 3) | ? | `ADS_DAILY_CAP_PER_USER` |
| Free credits per day | 20, cap 100 | ? | `CREDITS_DAILY_FREE`, `CREDITS_FREE_BALANCE_CAP` |
| Plus monthly price | not set | toman and/or USD | `PLUS_PRICE_MONTHLY_IRT`, `PLUS_PRICE_MONTHLY_USD` |
| Do Plus members still pay credits per build? | yes (same price) | ? | follow-up change if "no" or "discount" |

When decided, set `PLUS_PRICING_DECIDED=true` (removes the "placeholder" notice).

### D. Payment gateway choice

| Channel | Rule | Option |
|---|---|---|
| Website, Iranian users | Gateway approved by the Central Bank (Shaparak); merchant documents; e-Namad usually required | **Zarinpal** (adapter stub exists) or Bazaar Pay |
| Android app on **Cafe Bazaar** | Bazaar's published rules: fixed-price digital goods (subscription, coins, pro version) sold inside the app must use **Bazaar in-app billing (Poolakey)**; Zarinpal inside the app is not accepted ([Bazaar studio help](https://studio.cafebazaar.ir/help/payments), [IAB docs](https://developers.cafebazaar.ir/en/guidelines/in-app-billing/intro)) | Poolakey (not built yet) |
| Android app on **Google Play** / iOS | Digital goods must use Google Play Billing / Apple IAP | not built |
| International web | Stripe needs a legal entity in a supported country | Stripe (stub) |

Sina decides which channels to support; each real gateway is a separate, reviewed change with signed
callbacks/webhooks and its own tests. Until then checkout answers "coming soon".

### E. Privacy and consent text (needs Sina's approval; a lawyer's review is recommended)

- Privacy policy section: which ad networks run, what they collect (advertising id, device info, IP),
  that rewarded views are logged with the user id to pay credits, retention (ad sessions are deleted
  30 days after expiry).
- Consent: Google's UMP consent form is required for users in the EEA/UK/Switzerland before personalised
  AdMob/AdSense ads; offer non-personalised ads otherwise.
- Children: if the product targets or attracts under-13s, mark requests child-directed and follow
  Google Families / COPPA rules (no personalised ads).
- In-app wording next to the button: "Watching is optional. Credits are added once the ad network confirms the view."

### F. Iranian advertising rules (to confirm with each network)

- Ads shown must follow the laws and content rules of the Islamic Republic of Iran; Tapsell and Adivery vet
  advertisers, but the publisher is still responsible for placement and for children's content.
- Rewards must not look like gambling: credits only unlock SINA features, are not sold for cash, not
  transferable, and have no cash-out. Keep it that way.
- An e-Namad (نماد اعتماد الکترونیکی) is expected for selling online and is checked by Bazaar for apps that sell.
- Ad placement must be clear and user-initiated (no auto-play rewarded ads, no misleading buttons) —
  this matches both Bazaar's and Google's policies.

## 4. Turning it on (order)

1. Decide prices (C) and set the env values. 2. Add one ad network's account + SDK (A) on a test build,
with `ADS_*` caps tight. 3. Publish privacy/consent text (E). 4. `CREDITS_ENFORCEMENT_ENABLED=true` when
credits should be spent. 5. A real gateway (D), then `PLUS_GATING_ENABLED=true`.
If anything looks wrong in production: `ADS_REWARDS_PAUSED=true`.

## خلاصه برای سینا (فارسی)

- چیزی زنده نیست؛ همه‌ی شبکه‌های تبلیغاتی و درگاه‌ها به‌طور پیش‌فرض خاموش‌اند و فقط «تبلیغ تمرینی» در حالت توسعه کار می‌کند.
- ساخته شد: بازگشت جایزه‌ی ادیوری با کلید محرمانه، سقف جداگانه برای هر شبکه، کلید توقف اضطراری، کاتالوگ پلاس (بازی، وب‌سایت، شخصیت سه‌بعدی) با قیمت هر سبک بازی (شامل پازل لغزنده)، درگاه آزمایشی فقط برای توسعه، صفحه‌های وب و اپ با طراحی کهکشان نقاشی‌شده.
- از تو لازم است: حساب ناشر تپسل/ادیوری/ادموب/ادسنس، شناسه‌ی جایگاه‌ها، کلید محرمانه‌ی ادیوری، تصمیم قیمت‌ها، انتخاب درگاه (زرین‌پال برای وب، پرداخت درون‌برنامه‌ای بازار برای اپ در کافه‌بازار)، متن حریم خصوصی و رضایت، و اینماد.
