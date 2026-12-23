# Phone sign-up / sign-in (one-time code)

Free only: no SMS gateway has been chosen, so phone sign-in is **off** by
default and, when switched on, runs in **test mode**.

| Env | Default | Meaning |
|---|---|---|
| `PHONE_AUTH_ENABLED` | `false` | `true` turns the phone method on (`/auth/providers` → `phone: { mode }`) |
| `PHONE_AUTH_MODE` | `test` | `test`: no SMS is sent; the code is logged and returned to the client as `devCode`. `live`: needs a gateway registered with `setSmsSender()` (none yet → 503) |

## API

- `POST /api/v1/auth/phone/start` `{ phone, acceptTerms: true }` →
  `{ phone (E.164), expiresInSeconds: 300, mode, devCode? }`
- `POST /api/v1/auth/phone/verify` `{ phone, code, acceptTerms: true }` →
  `{ user, token, created }` (201 when the account is created).

Numbers are normalised to E.164 (`09123456789`, `۰۹۱۲…`, `+98 …`, `0098…`
all work). Codes: 6 digits, stored only as a salted hash, valid 5 minutes,
5 wrong tries then locked, one new code per number every 30 s. Errors:
400 invalid number / no code, 401 wrong code, 410 expired, 429 too soon or
locked, 503 not enabled. The whole `/auth` router is also rate-limited
(20 requests / 15 min / IP).

Phone accounts get a non-deliverable placeholder email
(`phone-<digits>@phone.sina-ai.invalid`) because the user schema requires one;
`phone`, `isPhoneVerified` and `termsAcceptedAt` are stored on the user.

The code store is in-memory (one instance). Move it to Redis/Mongo before
running more than one backend instance.

## Agreement

The sign-up form (and phone sign-in, which can create an account) requires the
checkbox "I have read and agree to the Privacy Policy and Terms & Conditions";
both links open `/privacy` and `/terms` in a new tab. The server rejects phone
requests without `acceptTerms: true` and records `termsAcceptedAt` (also for
email sign-up and Google sign-up when the box was ticked).

## Choosing a gateway later

Implement `SmsSender.send(phone, text)` for the chosen provider, call
`setSmsSender()` at start-up, set `PHONE_AUTH_MODE=live`. Never return
`devCode` in live mode (the code path already doesn't).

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
