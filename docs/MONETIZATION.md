# Monetization: credits, rewarded ads, SINA Plus

Status: 2026-12-10. Business model set by the owner the same day:

- **Free tier** runs on free AI resources only.
- Users **earn credits by watching ads** (Iranian and international ad networks).
- **Website builder, game builder and 3D** are the paid **Plus** subscription.

This document says what is built, what is deliberately switched off, and
exactly what the owner must do to turn each piece on.

## What is live in the code

| Piece | State | Where |
|---|---|---|
| Credits ledger (balance, append-only history, daily free grant with cap, atomic per-job spend, refund on failure/cancel) | Working, tested on in-memory store and on real MongoDB 7.0 | `backend/src/monetization/CreditLedger.ts`, `store/` |
| Charging jobs | **Off** (`CREDITS_ENFORCEMENT_ENABLED=false`) | `monetization/jobBilling.ts`, `orchestrator/Orchestrator.ts` |
| Plus gating of `website_build`, `game_build`/`game_creation`/`game_3d_*`, `asset_3d_generation` (+ `/assets3d/instant`) | **Off** (`PLUS_GATING_ENABLED=false`) so testers keep every builder | `monetization/plans.ts` |
| Rewarded-ad flow (server nonce, single use, min watch time, caps, rate limit) | Working | `monetization/ads/AdRewardService.ts`, `api/routes/credits.ts` |
| `dev-mock` ad provider | On in development only; impossible in production | `monetization/ads/providers.ts` |
| Google AdSense H5 Games Ads (web) | Adapter ready, **off** until the owner has an approved AdSense account | `providers.ts`, `frontend/src/services/h5Ads.ts` |
| Google AdMob rewarded + SSV (mobile) | Adapter ready with real ECDSA signature verification, **off**; needs the mobile app to integrate AdMob | `monetization/ads/admobSsv.ts` |
| Tapsell (Iran) S2S verification | Adapter ready, **off**; needs Tapsell to activate S2S and the Android app to show Tapsell ads | `providers.ts` |
| Yektanet (Iran) | **Stub** – Yektanet publishes no rewarded-ad format or verification API | `providers.ts` |
| Payments: Zarinpal (Iran), Stripe (intl) | **Stubs** – checkout answers `503 PAYMENTS_COMING_SOON`; no request leaves the server | `monetization/payments.ts` |
| Web pages | `/earn-credits` (balance, watch-ad, history), `/plus` and `/pricing` (Free vs Plus, "coming soon"), credit badge in the header; EN + FA | `frontend/src/pages/EarnCredits.tsx`, `Plus.tsx`, `components/CreditBadge.tsx` |

The mobile app (`/mobile`) is not touched by this change.

## API

All under `/api/v1`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/credits/balance` | user | balance, today's grant, ads watched today, whether charging is on |
| GET | `/credits/history?limit=` | user | ledger entries, newest first |
| GET | `/credits/costs` | public | credit price per job type |
| GET | `/credits/ads/providers` | user | which networks are on, their verification strength, public client config |
| POST | `/credits/ads/start` `{provider, placement?}` | user | creates a session; returns `sessionId`, one-time `nonce`, `customData` (= `sessionId.nonce`), `minWatchSeconds`, `expiresAt` |
| POST | `/credits/ads/complete` `{sessionId, nonce, payload}` | user | provider verifies; pays once. `payload`: dev-mock `{mockCompleted:true}`, AdSense H5 `{event:"adViewed"}`, Tapsell `{suggestionId}` |
| GET | `/credits/ads/sessions`, `/credits/ads/sessions/:id` | user | session status (poll after an AdMob SSV callback) |
| GET | `/credits/ads/callback/admob` | Google (signed) | AdMob SSV callback |
| GET | `/plans` | public | plans, gating state, gateway availability |
| GET | `/plans/me` | user | the caller's plan and entitlements |
| POST | `/plans/checkout` `{gateway}` | user | `503 PAYMENTS_COMING_SOON` until a gateway is implemented |

Error codes the UI handles: `INSUFFICIENT_CREDITS` (402, `details.required/balance`),
`PLUS_REQUIRED` (402), `AD_DAILY_CAP` / `AD_START_CAP` / `AD_SESSION_OPEN` / `RATE_LIMITED` (429),
`AD_TOO_EARLY` (425, `details.retryAfterSeconds`), `AD_NONCE_USED` / `AD_REPLAYED` (409),
`AD_NONCE_INVALID` (403), `AD_SESSION_EXPIRED` (410), `AD_NOT_VERIFIED` (402).

## How the ledger stays correct

- Every balance change has a unique idempotency key: `daily:<user>:<day>`,
  `spend:<jobId>`, `refund:<jobId>`, `ad:<sessionId>`. Retries never double charge or double pay.
- MongoDB: the balance only moves through one conditional `findOneAndUpdate`
  (`balance >= cost` for spends; ad-cap / balance-cap conditions for credits), so it
  cannot go negative and caps hold under concurrency. The ledger entry is then inserted;
  if it loses a race on the unique key the balance move is compensated. No multi-document
  transactions are needed (works on Atlas M0).
- `credit_transactions` is append-only: the Mongoose model refuses every update/delete.
- A job is charged when it is created (keyed by its id) and refunded once if it never gets
  queued, fails after its retries, or is cancelled.
- Known gap: jobs that `recoverStuckJobs()` marks failed after a restart are not refunded
  automatically yet. Reconciliation query for the owner/ops: find `spend:<jobId>` entries
  whose job is `failed`/`cancelled` and has no `refund:<jobId>`, then call
  `creditLedger.refundJob(jobId, 'reconcile')`.

## Rewarded-ad anti-abuse

Per-user rate limit (`ADS_RATE_LIMIT_PER_MINUTE`), starts per day (`ADS_MAX_STARTS_PER_DAY`),
open sessions (`ADS_MAX_OPEN_SESSIONS`), paid ads per day (`ADS_DAILY_CAP_PER_USER`, enforced
atomically at payout), nonce stored only as a SHA-256 hash and compared in constant time,
single-use claim (`started → verifying` atomically), session expiry (`ADS_SESSION_TTL_SECONDS`),
minimum watch time (`ADS_MIN_WATCH_SECONDS`, not burned when early), provider verification,
and provider references (AdMob `transaction_id`, Tapsell `suggestionId`) usable once across all sessions.

Verification strength differs per network and is reported by `/credits/ads/providers`:

- **server** – AdMob SSV (Google signs the callback), Tapsell S2S (Tapsell confirms the id).
- **client** – AdSense H5: the Ad Placement API only tells the page (`adViewed`); there is no
  server callback. A determined user can fake it, so keep its reward small and caps tight.
- **mock** – development only.

## What the owner must do

Nothing below is needed for testers today. Do these in order when you are ready.

### 1. Google AdSense – H5 Games Ads (web rewarded ads)
1. Create an AdSense account for the production domain and get it approved.
2. Apply for **H5 Games Ads** (Ad Placement API) for the site: https://support.google.com/adsense/answer/9959170
3. Set on the server: `ADSENSE_H5_ENABLED=true`, `ADSENSE_CLIENT_ID=ca-pub-XXXXXXXXXXXXXXXX`.
   While testing keep `ADSENSE_H5_TEST_MODE=true` (adds `data-adbreak-test="on"`).
4. Publish `ads.txt` at the site root with the line AdSense gives you.

### 2. Google AdMob (Android/iOS rewarded ads, server-verified)
1. Create an AdMob account, add the app, create a **Rewarded** ad unit.
2. In the ad unit, enable **server-side verification** with callback URL
   `https://<your-api-host>/api/v1/credits/ads/callback/admob` and press **Verify URL**
   (our endpoint answers any correctly signed request without `custom_data` with 200;
   not yet tried against Google's real test call, so check it in the AdMob console).
3. Set `ADMOB_SSV_ENABLED=true` and `ADMOB_AD_UNIT_IDS=ca-app-pub-…/…` (comma-separated).
4. Mobile app work (separate task): call `POST /credits/ads/start {provider:"admob"}`, then set
   `ServerSideVerificationOptions(userId=<our user id>, customData=<customData from start>)`
   before showing the ad, then poll `/credits/ads/sessions/:id`.

### 3. Tapsell (Iran, Android rewarded ads, server-verified)
1. Create a publisher account at https://tapsell.ir, add the Android app, create a **rewarded** zone.
2. Email **publishers@tapsell.ir** to activate **S2S verification** for the account (Tapsell docs
   require this; endpoint `POST http://api.tapsell.ir/v2/suggestions/validate-suggestion`
   with `{"suggestionId": "…"}` → `{"valid": true}`; each id validates once).
   Docs: https://developer.tapsell.ir/docs/sdk-legacy/platforms/s2s
3. Ask Tapsell whether S2S works with the current **Mediation SDK** ad id; the S2S page is in the
   legacy-SDK section. If not, the app must use the SDK version Tapsell confirms.
4. Set `TAPSELL_S2S_ENABLED=true` (and `TAPSELL_VERIFY_URL` only if Tapsell gives you another URL).
5. Mobile app work: after `onRewarded`, send the ad id as `payload.suggestionId` to `/credits/ads/complete`.

### 4. Yektanet (Iran)
- As of 2026-12-10 Yektanet's public docs (https://docs.yektanet.com/) offer web display/native ads,
  VAST pre-roll and the Adivery Android SDK (interstitial / app-open) – **no rewarded format and no
  reward verification**. Use Yektanet for ordinary display income on public pages if you want; it
  cannot pay credits safely. If Yektanet/Adivery ships rewarded ads with server verification,
  implement `YektanetProvider.verify()`.
- Owner action (optional): open a Yektanet publisher account and ask their team whether a rewarded
  product with server-side confirmation exists for partners.

### 5. Zarinpal (Iran, Plus payments)
1. Open a Zarinpal merchant account with the business documents; get the 36-character `merchant_id`
   and register the callback domain.
2. Provide `ZARINPAL_MERCHANT_ID`, `ZARINPAL_CALLBACK_URL` (e.g. `https://<site>/plus/callback`),
   keep `ZARINPAL_SANDBOX=true` for the first tests.
3. A follow-up change implements `payment/request.json` → `StartPay/{authority}` → `payment/verify.json`
   and activates the subscription only after a verified callback. Until then checkout returns 503.

### 6. Stripe (international, Plus payments)
1. Stripe only onboards businesses in supported countries; an Iran-based business needs an eligible
   legal entity abroad. Decide this before opening an account.
2. Create a **Product "SINA Plus"** with a monthly **Price**; add a webhook endpoint for
   `checkout.session.completed` and `customer.subscription.*`.
3. Provide `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PLUS_MONTHLY`,
   `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`. A follow-up change implements Checkout + the signed webhook.

### 7. Turning it on
1. When Plus can really be bought: `PLUS_GATING_ENABLED=true`.
2. When credits should be consumed: `CREDITS_ENFORCEMENT_ENABLED=true` (tune `CREDIT_COSTS_JSON`,
   `CREDITS_DAILY_FREE`, `CREDITS_FREE_BALANCE_CAP` first). Users get the daily grant automatically.
3. Put real keys only in the hosting provider's secret settings (Render dashboard), never in git.

## All environment variables

| Variable | Default | Meaning |
|---|---|---|
| `CREDITS_ENFORCEMENT_ENABLED` | `false` | charge credits when jobs are created |
| `PLUS_GATING_ENABLED` | `false` | restrict website/game/3D builders to Plus (admins bypass) |
| `CREDITS_DAILY_FREE` | `20` | free credits per day |
| `CREDITS_FREE_BALANCE_CAP` | `100` | the daily grant never lifts the balance above this |
| `CREDITS_DAY_TIMEZONE` | `Asia/Tehran` | calendar day for grants and ad caps |
| `CREDIT_COSTS_JSON` | built-in table | per-job price overrides |
| `ADS_REWARD_CREDITS` | `5` | credits per verified ad |
| `ADS_DAILY_CAP_PER_USER` | `10` | paid ads per user per day |
| `ADS_MAX_STARTS_PER_DAY` | `30` | ad sessions a user may start per day |
| `ADS_MAX_OPEN_SESSIONS` | `2` | unfinished sessions at once |
| `ADS_MIN_WATCH_SECONDS` | `15` | minimum time between start and completion |
| `ADS_SESSION_TTL_SECONDS` | `900` | session lifetime |
| `ADS_RATE_LIMIT_PER_MINUTE` | `20` | ad API calls per user per minute |
| `ADS_DEV_MOCK_ENABLED` | `true` | simulated ads; always off in production |
| `ADSENSE_H5_ENABLED`, `ADSENSE_CLIENT_ID`, `ADSENSE_H5_TEST_MODE` | off | AdSense H5 Games Ads |
| `ADMOB_SSV_ENABLED`, `ADMOB_AD_UNIT_IDS`, `ADMOB_SSV_TEST_KEYS` | off | AdMob SSV |
| `TAPSELL_S2S_ENABLED`, `TAPSELL_VERIFY_URL`, `TAPSELL_VERIFY_TIMEOUT_MS` | off | Tapsell S2S |
| `ZARINPAL_MERCHANT_ID`, `ZARINPAL_SANDBOX`, `ZARINPAL_CALLBACK_URL` | empty | Zarinpal (stub) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PLUS_MONTHLY`, `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL` | empty | Stripe (stub) |
| `CREDITS_STORE` | `mongo` | `memory` only for local API-only experiments (never production) |

## Tests

- `backend/tests/credits-ledger.test.ts` – grant/cap, concurrent spends, idempotency, refunds, append-only.
- `backend/tests/ads-reward.test.ts` – nonce single use and replay, min watch, expiry, all caps,
  AdMob SSV signatures (valid / tampered / unknown key / wrong user / wrong ad unit / transaction replay), Tapsell S2S.
- `backend/tests/monetization-api.test.ts` – HTTP flow, rate limit, gating on/off, charges, refund on
  enqueue failure and on cancel, checkout "coming soon".
- `backend/tests/credits-mongo.integration.test.ts` – the same guarantees on a real `mongod`
  (skipped unless `MONGODB_TEST_URI` is set; CI has no MongoDB service).
- `frontend/src/pages/EarnCredits.test.tsx` – EN/FA key parity, earn page flow, cap state, Plus page.
