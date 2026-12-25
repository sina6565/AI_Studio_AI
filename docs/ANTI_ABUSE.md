# Anti multi-account and abuse protection

Goal: one person should not be able to collect free quotas or trials twice by
opening several accounts. Each layer below closes one shortcut. None of them is
perfect on its own, so they are stacked. Suspicious cases are **flagged for
review, never deleted automatically**.

| # | Layer | What it does | Limits |
|---|---|---|---|
| 1 | **One account per phone** | `User.phone` is unique (E.164; `09…`, `+98…`, `0098…` and Persian/Arabic digits all normalise to one key). Phone sign-in finds the existing account instead of making a new one. `POST /auth/phone/link/*` refuses a number already on another account (`409 PHONE_IN_USE`), and a duplicate-key race also returns 409. | Someone with several SIM cards can still open several accounts. Every number costs them a real SIM. |
| 2 | **Normalised unique email** | `emailCanonical` (unique): lower case; Gmail/Googlemail dots and `+tag` removed; `+tag` removed for Outlook/Hotmail/Live, iCloud, Proton and Fastmail. Checked on email sign-up and Google sign-up. | Accounts created before this change have no `emailCanonical` until a backfill runs; the `email` field is still checked. Custom domains are not normalised, because they may be separate inboxes. |
| 3 | **Disposable email block** | Sign-up with a domain (or subdomain) on the CC0 disposable-email-domains list (12,731 domains) is refused with `400 DISPOSABLE_EMAIL`. Turn it off with `BLOCK_DISPOSABLE_EMAIL=false`. | The list is a snapshot (see THIRD_PARTY_NOTICES.md) and new throwaway domains appear all the time. Refresh it from upstream periodically. |
| 4 | **Free credits tied to a verified phone** | When the rule is on, the daily free credit grant (`CreditLedger.applyDailyGrant`) is only given to accounts with a verified phone. `GET /credits/balance` reports `dailyGrant.requiresVerifiedPhone` and `eligible`. Accounts without a verified phone keep everything else (purchases, ad rewards, Plus). Email and Google users can add a number through `POST /api/v1/auth/phone/link/start` and `/verify`. | The rule is **on by default only when phone sign-in is live** (`PHONE_AUTH_ENABLED=true` and OTPy configured), because in test mode anyone can "verify" any number. Force it with `FREE_CREDITS_REQUIRE_PHONE=true|false`. The web and app screens that prompt "add your phone to get free credits" are a follow-up; the API and client methods (`phoneLinkStart` / `phoneLinkVerify` on web) are in place. Deleting an account and signing up again with the same phone gives at most one extra daily grant, which the balance cap still limits. |
| 5 | **Rate limits** | OTP: one code every 30 s per number, plus per-number (3/h, 5/day), per-IP (5/h, 10/day) and per-device (5/day) limits, and a daily cap on real SMS. Sign-up: per IP (`SIGNUP_PER_IP_DAILY`, default 20) and per device (`SIGNUP_PER_DEVICE_DAILY`, default 3). The `/auth` router also allows 20 requests per 15 min per IP. | Iranian mobile carriers put many users behind shared IPs (CGNAT), so the per-IP limits are kept loose on purpose and the device and phone limits do the real work. Counters are in memory unless `PHONE_OTP_REDIS=true`. |
| 6 | **Accounts per device** | The web and mobile apps send `X-Device-Id`: a random per-install ID. On mobile it is kept in the OS keystore (expo-secure-store); on the web it is kept in localStorage. The server stores only `HMAC-SHA256(id)` with a server pepper (`DEVICE_ID_PEPPER`, falling back to `JWT_SECRET`), in `User.deviceHashes` (at most 10 per account). A new account on a device that already has `MAX_ACCOUNTS_PER_DEVICE` accounts (default 2) is refused with `403 DEVICE_ACCOUNT_LIMIT`. | It identifies an **install**, not hardware. Reinstalling the app or clearing site data creates a new ID, and a modified client can send any ID. It raises the effort needed; it is not proof of identity. No hardware identifiers (IMEI, Android ID, advertising ID) are collected. |
| 7 | **Flag and link for review** | When a sign-up or sign-in uses a device already used by another account, every account involved gets an `abuseFlags` entry (`reason: shared_device`, the related user IDs, and the time) and `abuseReviewStatus: pending`. Admins and moderators see them at `GET /api/v1/users/admin/abuse-flags?status=pending` and set `cleared` or `confirmed` with `PATCH /api/v1/users/admin/abuse-flags/:userId`. | Families sharing a phone or tablet will be flagged. That is why it is review-only. A confirmed status does not block anything yet; enforcement is a policy decision for the owner. |

## Privacy

- Raw device IDs are never stored or logged; only a keyed hash is kept. The
  hash, flags and `emailCanonical` are excluded from `GET /users/me`. The admin
  list does not show device hashes.
- Phone numbers are stored only for sign-in and the one-account rule. OTP codes
  are not stored for OTPy sends, and test-mode codes are stored only as salted hashes.
- Deleting an account (`DELETE /auth/account`) removes these fields along with the user.

## Env

| Env | Default |
|---|---|
| `MAX_ACCOUNTS_PER_DEVICE` | `2` (0 = off) |
| `SIGNUP_PER_IP_DAILY` | `20` (0 = off) |
| `SIGNUP_PER_DEVICE_DAILY` | `3` (0 = off) |
| `PHONE_OTP_PER_DEVICE_DAILY` | `5` (0 = off) |
| `FREE_CREDITS_REQUIRE_PHONE` | empty = on when phone sign-in is live |
| `BLOCK_DISPOSABLE_EMAIL` | on (`false` = off) |
| `DEVICE_ID_PEPPER` | empty = `JWT_SECRET`. Set a separate random secret in production; changing it later resets the device links |

Code: `backend/src/auth/antiAbuse/` (`email.ts`, `device.ts`, `signupGuard.ts`,
`freeCredits.ts`), `backend/src/api/routes/auth.ts`, `backend/src/api/routes/users.ts`,
`backend/src/monetization/CreditLedger.ts`; clients: `frontend/src/services/deviceId.ts`,
`mobile/src/services/deviceId.ts`. Tests: `backend/tests/anti-abuse.test.ts`.
