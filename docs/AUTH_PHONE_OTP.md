# Phone sign-up / sign-in (one-time code)

Phone sign-in is **off** by default. When switched on it sends real SMS
through **OTPy** (free tier) if the owner has set `OTPY_API_KEY`; without the
key it runs in **test mode** (no SMS, the code is returned as `devCode`).

| Env | Default | Meaning |
|---|---|---|
| `PHONE_AUTH_ENABLED` | `false` | `true` turns the phone method on (`/auth/providers` → `phone: { mode }`) |
| `PHONE_AUTH_MODE` | *(empty)* | Empty: `live` when a gateway is configured (`OTPY_API_KEY`), else `test`. `test` forces the console gateway (code logged + returned as `devCode`). `live` with no gateway → 503 |
| `OTPY_API_KEY` | *(empty)* | OTPy project API key (`otpy_…`). **Secret, server side only.** Missing → test/console gateway |
| `OTPY_BASE_URL` | `https://api.otpy.ir` | OTPy API origin |
| `OTPY_TIMEOUT_MS` | `10000` | Per-request timeout to OTPy |
| `PHONE_OTP_DAILY_CAP` | `10` | Real SMS per day (Tehran calendar day). Default = OTPy's free daily quota, so the project never pays |
| `PHONE_OTP_PER_PHONE_HOURLY` / `_DAILY` | `3` / `5` | Codes per number (0 = off) |
| `PHONE_OTP_PER_IP_HOURLY` / `_DAILY` | `5` / `10` | Codes per client IP (0 = off) |
| `PHONE_OTP_REDIS` | `false` | `true` keeps codes and limits in Redis (`REDIS_URL`/`REDIS_PASSWORD`); falls back to memory if Redis is unreachable |

## SMS gateway: OTPy (free tier)

Checked on 2026-12-25 against https://otpy.ir, https://otpy.ir/docs,
`GET https://api.otpy.ir/v1/plans` and https://otpy.ir/llms.txt:

- **Free quota:** the default PAYG plan ("رایگان", 0 toman/month) includes
  **10 free OTP SMS per day**, no card, no dedicated line, no contract. The day
  resets at **midnight Tehran time**. The PAYG plan allows up to 100 sends/day,
  but every send above the free 10 is **billed from the OTPy wallet**
  (317 toman each on 2026-12-25); with an empty wallet OTPy answers
  `402 insufficient_balance`. The homepage also mentions a 36-SMS sign-up gift;
  the plans API showed `signup_bonus_toman: 0`, so do not count on it.
- **Coverage:** Iranian mobile numbers only (`09xxxxxxxxx` / `+989xxxxxxxxx`).
  The live API answers `bad_phone` for other countries, so SINA rejects
  non-+98 numbers with `UNSUPPORTED_PHONE` before calling OTPy. +98 numbers
  are OTPy's main use case ("Iranian OTP delivery over SMS", sent through
  licensed Iranian SMS providers per its blog).
- **API:** `POST /v1/otp/send {phone}` → `{request_id, ttl_seconds, free}`,
  `POST /v1/otp/verify {phone, code}` → `{verified: true|false}`, Bearer key.
  OTPy generates and checks the code itself; SINA stores no code for OTPy
  sends, only expiry / attempt / rate-limit bookkeeping.
- **Terms:** no public terms-of-service page was found on otpy.ir (`/terms`,
  `/tos`, `/rules`, `/privacy` all 404 on 2026-12-25). Documented obligations:
  keep the API key server side and out of source control; do not store or log
  OTP codes. The owner should read whatever terms the dashboard shows at
  sign-up before going live.

### What the owner sets up (once)

1. Sign up at https://dash.otpy.ir (free, Iranian mobile number) and create a project.
2. Copy the project **API key** (`otpy_…`). Optional but recommended: in the
   dashboard's API-keys section set this key's **daily count cap to 10** and
   keep the wallet empty, so OTPy itself refuses anything beyond the free quota.
3. On the server set `PHONE_AUTH_ENABLED=true` and `OTPY_API_KEY=<key>` (as a
   secret; never in the repo or the frontend). Leave `PHONE_AUTH_MODE` empty.
4. Running more than one backend instance? Also set `PHONE_OTP_REDIS=true`.

No account was created by the developers; only the owner can create it.

### Guard rails in code

- Daily cap (`PHONE_OTP_DAILY_CAP`, default 10) counted per Tehran day before
  each real send. If OTPy answers 402 / `daily_limit` / `key_limit`, or a send
  comes back with `free: false` (billed), SINA stops sending for the rest of
  that day and answers `429 DAILY_LIMIT` ("try again tomorrow or sign in with
  email"). It never retries to get around a limit.
- OTPy `429 rate_limited` → `429 RATE_LIMITED` with `retryAfterMs` when given.
- An OTPy outage on verify is answered `503 SMS_UNAVAILABLE` and is not counted
  as a wrong try.

Code: `backend/src/auth/sms/` (`SmsGateway` interface, `OtpyProvider`,
`ConsoleSmsGateway`), `backend/src/auth/phone.ts`, `backend/src/auth/otpStore.ts`.
Tests: `backend/tests/auth-phone-otpy.test.ts` (HTTP mocked).

## API

- `POST /api/v1/auth/phone/start` `{ phone, acceptTerms: true }` →
  `{ phone (E.164), expiresInSeconds: 300, mode, devCode? }`
- `POST /api/v1/auth/phone/verify` `{ phone, code, acceptTerms: true }` →
  `{ user, token, created }` (201 when the account is created).
- Signed in (Bearer): `POST /api/v1/auth/phone/link/start` `{ phone }` and
  `POST /api/v1/auth/phone/link/verify` `{ phone, code }` add a verified number
  to an email/Google account (409 `PHONE_IN_USE` if another account has it).
  One account per number; see docs/ANTI_ABUSE.md.

Numbers are normalised to E.164 (`09123456789`, `۰۹۱۲…`, `+98 …`, `0098…`
all work). Codes: 6 digits; test-mode codes are stored only as a salted hash
(OTPy keeps its own); valid 5 minutes (or OTPy's `ttl_seconds`), 5 wrong tries
then locked, one new code per number every 30 s, plus the per-number, per-IP
and daily limits above. Errors: 400 invalid / unsupported number or no code,
401 wrong code, 410 expired, 429 too soon / rate limited / daily limit /
locked, 503 not enabled or SMS service down. The whole `/auth` router is also
rate-limited (20 requests / 15 min / IP).

Phone accounts get a non-deliverable placeholder email
(`phone-<digits>@phone.sina-ai.invalid`) because the user schema requires one;
`phone`, `isPhoneVerified` and `termsAcceptedAt` are stored on the user.

Codes and limits are in memory by default (one instance); set
`PHONE_OTP_REDIS=true` to keep them in the backend's Redis.

## Agreement

The sign-up form (and phone sign-in, which can create an account) requires the
checkbox "I have read and agree to the Privacy Policy and Terms & Conditions";
both links open `/privacy` and `/terms` in a new tab. The server rejects phone
requests without `acceptTerms: true` and records `termsAcceptedAt` (also for
email sign-up and Google sign-up when the box was ticked).

## Adding another gateway

Implement `SmsGateway` (`backend/src/auth/sms/SmsGateway.ts`): `kind: 'local'`
if SINA should make the code and the gateway only delivers text, `'managed'`
(with `verify`) if the gateway checks codes itself. Register it with
`setSmsGateway()` at start-up (the older `setSmsSender()` still works). Never
return `devCode` in live mode (the code path already doesn't).

## Mobile app

The Expo app reads `GET /v1/auth/providers` on the sign-in screen and shows an
Email / Phone switch only when the server offers phone sign-in. Phone flow:
number → "Send code" → 6-digit code (Persian digits accepted) → "Verify and
sign in". In test mode the code returned as `devCode` is shown on screen.
Email sign-up and phone sign-in both require the Privacy Policy + Terms
checkbox; the links open `${EXPO_PUBLIC_WEB_URL}/privacy` and `/terms`.

## Account deletion

`DELETE /api/v1/auth/account` (Bearer token) removes the user and their jobs, projects and content.
Body: `{"confirm":"DELETE"}`; email/password accounts must also send `"password"`. Phone and Google
accounts confirm with the word alone. Required by store data-deletion policies; the mobile UI entry is a follow-up.
