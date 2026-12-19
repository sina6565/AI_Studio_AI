# Cinematic redesign v3 (web + mobile)

Owner: M. Safarpour. Branch `feat/cinematic-redesign-v3`. Free resources only
(open-source libraries, original / self-generated media, no paid APIs).

## What changed

| # | Item | Web | Mobile |
|---|---|---|---|
| 1 | Sound design: 13 original sounds, mute toggle, per-section ambience (space / city / robot), docs | ✓ | ✓ kit + Home mute toggle (no ambience loops on mobile) |
| 2 | Hero: filmstrip + glossy black-chrome S (no core planet) | ✓ | – (Home keeps its painted core) |
| 3 | Smaller hero headline | ✓ | – |
| 4 | No Login in the top bar | ✓ | ✓ (welcome panel keeps Login / Sign Up) |
| 5 | No Website / Game boxes on the first page | ✓ (none on the landing) | ✓ one "Start creating" button picks the world from the idea |
| 6 | Official logo intro film with credit "Founder & Creative Director: M. Safarpour" / «بنیان‌گذار و مدیر خلاق: م. صفرپور» | ✓ once per session, muted start, skippable | ✓ every launch, skippable, never with Reduce Motion |
| 7 | Slower, deeper scroll-zoom into each planet (2.4 vh per world, 16× dive, portal through the planet disk) | ✓ | – |
| 8 | Character lower + rotating turntable | ✓ | ✓ CHARACTER world hero |
| 9 | Animated charts / panels with sound: app-wide reveal + `chart` cue | ✓ | ✓ `success` / transition cues |
| 10 | Live original game scenes (fighting, rally, arcade) | ✓ | – |
| 11 | Prompt steps with animated dotted zigzag | ✓ | – |
| 12 | 3D city: "M. SAFARPOUR" billboard, traffic, sky train, drones | ✓ | – |
| 13 | Robot tricks: floating hands grab & spin the orbit ring, ride the orbit, flip | ✓ | ✓ (Guide screen + Home bubble) |
| 14 | Sign-up: calmer panel, phone number + one-time code (backend behind `PHONE_AUTH_ENABLED`, test mode), Google, required "I have read and agree to the Privacy Policy and Terms" with links | ✓ | – (mobile keeps email sign-in) |
| 15 | Footer (Contact, Product intro, Partners, Investment, Privacy, Terms) + /privacy + /terms | ✓ (legal copy is a draft with owner placeholders) | – |

Details: `docs/SOUND_DESIGN.md`, `docs/AUTH_PHONE_OTP.md`.

## Screenshots

`docs/screenshots/cinematic-redesign-v3/` — desktop 1440 and mobile 390, EN + FA,
taken with Playwright from the production build (`sN` = journey position in
viewport heights).

## Performance (landing, production build)

`node scripts/measure-landing-lcp.mjs dist …`

| View | FCP | LCP | LCP element |
|---|---|---|---|
| Desktop 1440 EN | 0.79 s | 0.86 s | hero chrome S image |
| Mobile 390 EN, 4× CPU + 1.6 Mbps / 150 ms | 2.81 s | 2.81 s | headline text |
| Mobile 390 FA, same throttling | 2.50 s | 2.50 s | headline text |

The intro film and ambience loops never block LCP (the film is a lazy overlay;
loops load only after the first gesture).

## Known follow-ups

- Legal texts (`/privacy`, `/terms`, footer modals) are drafts with
  `[to be added by the owner]` placeholders.
- Phone sign-in stays in test mode until a free/acceptable SMS gateway is chosen;
  the OTP store is in-memory (single instance).
- Mobile: phone sign-in and the per-section ambience loops are web-only for now.
