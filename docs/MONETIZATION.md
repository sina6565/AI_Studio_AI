# Monetization: credits, rewarded ads, SINA Plus

Status: updated 2026-12-17 (credit passes, Adivery, live Zarinpal checkout, mobile
reward hall). Business model set by the owner on 2026-12-10:

- **Free tier** runs on free AI resources only.
- Users **earn credits by watching ads** (Iranian and international ad networks).
- **Website builder, game builder and 3D** are the paid **Plus** subscription.
- Free users can open one Plus world for a while with a **credit pass** bought with
  credits they earned from ads (2026-12-17).

> 2026-12-20: the SINA Plus **plans** (Monthly / Quarterly / Yearly prices, monthly quotas, the New Year
> promo, Plus-only features), per-network ad limits, the pause switch, per-genre credit prices and the
> dev-only mock gateway are described in [REWARDS_AND_PLUS.md](REWARDS_AND_PLUS.md), together with
> everything the owner must still provide. Plan prices now come from `backend/src/monetization/pricing.ts`.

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
| Tapsell (Iran, primary) S2S verification | Adapter ready, **off**; needs Tapsell to activate S2S and the Android app to show Tapsell ads | `providers.ts` |
| Adivery (Iran, fallback for Tapsell) | Adapter ready, **off**; client-verified (`payload.event = "rewarded"`), Android only | `providers.ts` (`AdiveryProvider`) |
| Yektanet (Iran) | **Stub** – Yektanet publishes no rewarded-ad format or verification API | `providers.ts` |
| Credit passes (one Plus world for N hours, paid in credits) | **On** by default (`FEATURE_PASS_ENABLED=true`, 30 credits, 24 h); a pass is a ledger debit with `meta.pass` + `meta.expiresAt` | `monetization/featurePass.ts`, `POST /plans/pass` |
| Payments: Zarinpal (Iran) | **Implemented** (REST v4 request → StartPay → verify, HMAC-signed callback); live only once merchant id, callback URL and price are set | `monetization/payments.ts`, `GET /plans/callback/zarinpal` |
| Payments: Stripe (intl) | **Stub** – checkout answers `503 PAYMENTS_COMING_SOON` | `monetization/payments.ts` |
| Web pages | `/earn-credits` (Reward Hall: balance, watch-ad, passes, history), `/plus` and `/pricing` (The Vault: Free vs Plus, buy with Zarinpal when configured, `?payment=success` / failure notices), `PlusGate` lock card on Plus routes, credit badge in the header; EN + FA | `frontend/src/pages/EarnCredits.tsx`, `Plus.tsx`, `components/plus/PlusGate.tsx`, `components/shell/CreditsPill.tsx` |
| Mobile (Expo) | Reward hall screen (`Earn`), Plus lock card on the GAME / WEB / 3D worlds, rewarded-ad adapters for Tapsell → Adivery → AdMob → dev-mock picked at runtime by which native SDK is present | `mobile/src/screens/EarnScreen.tsx`, `components/PlusLockCard.tsx`, `monetization.ts` |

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
| POST | `/plans/checkout` `{gateway}` | user | Zarinpal: returns `{redirectUrl}` to StartPay when configured; otherwise (and for Stripe) `503 PAYMENTS_COMING_SOON` |
| GET | `/plans/callback/zarinpal?Authority=&Status=&u=` | Zarinpal (browser return) | verifies the payment server-side, activates the chosen plan (`p`, 1/3/12 months; plan and amount are HMAC-signed), redirects to `ZARINPAL_RETURN_URL?payment=success` (or `payment=<reason>`) |
| POST | `/plans/pass` `{feature}` | user | buys a credit pass for `website_build`, `game_build` or `asset_3d`; returns the running pass without charging again if one is active |

Error codes the UI handles: `INSUFFICIENT_CREDITS` (402, `details.required/balance`), `PASS_DISABLED` (403),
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

### 3b. Adivery (Iran, Android rewarded ads, fallback for Tapsell)
1. Create a publisher account in the Adivery panel (https://adivery.com), add the Android app and a
   **rewarded** placement.
2. Set `ADIVERY_ENABLED=true`, `ADIVERY_APP_ID=<app id>`, `ADIVERY_REWARDED_PLACEMENT_ID=<placement id>`.
   `/credits/ads/providers` then hands the app these ids as `clientConfig`.
3. Adivery reports the reward to the app only (`onRewardedAdClosed(isRewarded)`), so verification is
   **client** strength: the app sends `payload: {event: "rewarded"}` to `/credits/ads/complete`.
   Keep `ADS_REWARD_CREDITS` small and the daily caps tight while Adivery is the active network.
4. Mobile app work: add the Adivery Android SDK in a development/store build (Expo managed builds have
   no native module, so the app falls back to the next network automatically).

### 4. Yektanet (Iran)
- As of 2026-12-10 Yektanet's public docs (https://docs.yektanet.com/) offer web display/native ads,
  VAST pre-roll and the Adivery Android SDK (interstitial / app-open) – **no rewarded format and no
  reward verification**. Use Yektanet for ordinary display income on public pages if you want; it
  cannot pay credits safely. If Yektanet/Adivery ships rewarded ads with server verification,
  implement `YektanetProvider.verify()`.
- Owner action (optional): open a Yektanet publisher account and ask their team whether a rewarded
  product with server-side confirmation exists for partners.

### 5. Zarinpal (Iran, Plus payments) — live configuration
The gateway is implemented; it switches on by configuration alone.
1. Open a Zarinpal merchant account with the business documents; get the 36-character `merchant_id`
   and register the **API host** as the callback domain.
2. Set on the server (Render → Environment, never in git):
   - `ZARINPAL_MERCHANT_ID=<36-char id>`
   - `ZARINPAL_CALLBACK_URL=https://<api-host>/api/v1/plans/callback/zarinpal` (the API route, not a web page)
   - the amount is the chosen plan's price from `pricing.ts` at checkout time (New Year promo included),
     sent in Rial (Toman × 10); `PLUS_PRICE_IRR` / `PLUS_PERIOD_DAYS` are no longer used
   - `ZARINPAL_RETURN_URL=https://<web-host>/plus` (where the browser lands with `?payment=…`)
   - `PAYMENT_CALLBACK_SECRET=<long random string>` (signs the user id in the callback; falls back to `JWT_SECRET`)
   - `ZARINPAL_SANDBOX=true` for the first tests on sandbox.zarinpal.com, then `false`.
3. Flow: `POST /plans/checkout {gateway:"zarinpal"}` → `payment/request.json` → browser goes to
   `StartPay/{authority}` → Zarinpal returns to the callback → server calls `payment/verify.json`
   (codes 100/101 accepted) → the plan is activated for 1 / 3 / 12 months → redirect to `/plus?payment=success`.
   The plan is never taken from the URL; only a verified payment activates it.
4. Test with the sandbox merchant first, buy once, check `/plans/me` shows `plus`, then switch
   `ZARINPAL_SANDBOX=false`.

### 6. Stripe (international, Plus payments)
1. Stripe only onboards businesses in supported countries; an Iran-based business needs an eligible
   legal entity abroad. Decide this before opening an account.
2. Create a **Product "SINA Plus"** with a monthly **Price**; add a webhook endpoint for
   `checkout.session.completed` and `customer.subscription.*`.
3. Provide `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PLUS_MONTHLY`,
   `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`. A follow-up change implements Checkout + the signed webhook.

### 7. Credit passes
On by default. Tune with `FEATURE_PASS_ENABLED` (`true`), `FEATURE_PASS_COST_CREDITS` (`30`) and
`FEATURE_PASS_HOURS` (`24`). With the default ad reward (5 credits) a pass costs six ads, under the
daily cap of ten. Passes only matter when `PLUS_GATING_ENABLED=true`.

### 8. Mobile app
- The reward hall (`Earn` screen) lists networks from `/credits/ads/providers` and uses the first one
  that is enabled on the server **and** has its native SDK in the build, in the order
  Tapsell → Adivery → AdMob → dev-mock (`mobile/src/monetization.ts`).
- Expo managed builds have none of the native SDKs, so only the development test ad runs there.
  For production, make a development/store build (`expo prebuild`) with the chosen SDK
  (Tapsell Plus, Adivery or Google Mobile Ads) and its app id from the network's panel.
- GAME, WEB and 3D worlds show the Plus lock card when gating is on; it offers a credit pass, the
  reward hall, or Plus (Plus purchase opens the web `/plus` page, which handles Zarinpal).

### 9. Turning it on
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
| `TAPSELL_S2S_ENABLED`, `TAPSELL_VERIFY_URL`, `TAPSELL_VERIFY_TIMEOUT_MS`, `TAPSELL_APP_KEY`, `TAPSELL_REWARDED_ZONE_ID` | off | Tapsell S2S (+ app ids handed to the mobile SDK) |
| `ADIVERY_ENABLED`, `ADIVERY_APP_ID`, `ADIVERY_REWARDED_PLACEMENT_ID` | off | Adivery (client-verified) |
| `FEATURE_PASS_ENABLED`, `FEATURE_PASS_COST_CREDITS`, `FEATURE_PASS_HOURS` | `true`, `30`, `24` | credit passes |
| `ZARINPAL_MERCHANT_ID`, `ZARINPAL_CALLBACK_URL` | empty, empty | Zarinpal; both set = live checkout (price from `pricing.ts`) |
| `ZARINPAL_SANDBOX`, `ZARINPAL_RETURN_URL`, `ZARINPAL_TIMEOUT_MS` | `true`, `/plus`, `10000` | Zarinpal options |
| `PLUS_PLANS_JSON`, `PLUS_PROMO_ENABLED`, `PLUS_PROMO_PERCENT`, `PLUS_PROMO_START`, `PLUS_PROMO_END` | empty, `true`, `50`, 2026-12-20 00:00 +03:30, 2027-04-03 00:00 +03:30 | plan overrides and the New Year promo window |
| `PAYMENT_CALLBACK_SECRET` | falls back to `JWT_SECRET` | HMAC key for the signed callback user id |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PLUS_MONTHLY`, `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL` | empty | Stripe (stub) |
| `CREDITS_STORE` | `mongo` | `memory` only for local API-only experiments (never production) |

## Tests

- `backend/tests/credits-ledger.test.ts` – grant/cap, concurrent spends, idempotency, refunds, append-only.
- `backend/tests/ads-reward.test.ts` – nonce single use and replay, min watch, expiry, all caps,
  AdMob SSV signatures (valid / tampered / unknown key / wrong user / wrong ad unit / transaction replay), Tapsell S2S.
- `backend/tests/monetization-api.test.ts` – HTTP flow, rate limit, gating on/off, charges, refund on
  enqueue failure and on cancel, checkout "coming soon".
- `backend/tests/monetization-passes-payments.test.ts` – credit passes and the Zarinpal request / callback / verify flow.
- `backend/tests/credits-mongo.integration.test.ts` – the same guarantees on a real `mongod`
  (skipped unless `MONGODB_TEST_URI` is set; CI has no MongoDB service).
- `frontend/src/pages/EarnCredits.test.tsx` – EN/FA key parity, earn page flow, cap state, Plus page.
- `frontend/src/components/plus/PlusGate.test.tsx` – lock card, pass purchase, open when gating is off.
- `mobile/src/__tests__/monetization.test.tsx` – network order and native-SDK detection, Plus lock card.

## Mobile ad SDK adapters (`mobile/src/adSdks.ts`)
A development/store build that ships a native ad SDK passes it to `registerAdSdks({ admob: { sdk, unitId }, tapsell: bridge, adivery: bridge })`.
Tapsell sends `{suggestionId}`, Adivery `{event:"rewarded"}`, AdMob `{event:"earned"}` (the reward itself is confirmed by Google's signed SSV callback). No keys live in the repo; ad-unit ids come from the build's own config.
