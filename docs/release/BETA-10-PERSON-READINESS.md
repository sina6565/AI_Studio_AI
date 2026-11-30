# SINA AI STUDIO — Beta readiness: up to 10 invited testers

**Current release decision: NO-GO until the owner completes the external deployment and device checks.** This gate covers the complete agreed product tour: six cinematic worlds and their inside-world capabilities, website and game builder entry points, web and mobile UX, and only the AI/media flows that are truly configured and verified.

## Product acceptance
- [ ] Web homepage uses the cinematic six-world entry as the main entry. Selecting a planet zooms toward it and opens its own capability panel; the home view itself does not show the inside-world option cards.
- [ ] The interior panel lists the world's real capabilities, states provider/deployment dependencies honestly, and routes working actions to the correct Studio flow.
- [ ] The same six-world selection and inside-world panel are available in the mobile welcome experience, with touch-friendly controls and Persian RTL/English LTR.
- [ ] Intro/logo/planet motion, panel transition, close/back, browser back, keyboard Escape, reduced motion, narrow viewport and low-performance fallback all pass manual review.
- [ ] Website flow: create the supported HTML draft, preview in isolated sandbox, edit/download, refresh and verify result retrieval.
- [ ] Game flow wording clearly distinguishes current 2D browser prototype, scene viewer/manifest, and optional UE5 worker. Never present a scene viewer or source project as a verified playable UE5 game.
- [ ] Text/image/audio/video generation entry points report real job/provider outcomes and handle unsupported/unconfigured routes as clear blockers, not fake successes.

## Access, data and operations
- [ ] Separate beta deployment and beta database; exact commit SHA, HTTPS URL and deployment ID recorded.
- [ ] Owner-enforced invite/access restriction and maximum of 10 participants verified. Current public `/auth/register` must not be left open for an invitation-only cohort.
- [ ] Unique tester accounts; cross-user project/job/artifact read and cancellation tests deny access.
- [ ] Production JWT secret, MongoDB, exact CORS allowlist, secure logging and storage/queue settings configured. `/health/ready` returns 200 with database ready.
- [ ] Outputs remain usable after refresh/restart as promised; in-memory/local/`data:` URL limitations documented. Queue loss/recovery behavior tested.
- [ ] Provider keys only in backend runtime secrets. No provider key in web/mobile bundles. Free terms/quota/data-use verified for the test window; paid fallback disabled.
- [ ] Privacy/data-retention notice, support contact, incident procedure, tester instructions and rollback owner prepared.

## Evidence required on candidate
- [ ] GitHub CI passes on exact candidate SHA: backend build/tests, frontend build/tests, worker contracts, mobile type-check/lint.
- [ ] `node tools/release-smoke.mjs https://<beta-host>` passes; readiness is separately checked.
- [ ] Real web and mobile browser/device smoke tests for the six-world experience; install/build native app only if native distribution is in agreed scope.
- [ ] End-to-end evidence recorded separately for each promised text/image/audio/video/site/game capability and each client. One successful provider test does not imply the others work.
- [ ] Open PRs are reviewed against main; branch work is integrated intentionally and a clean release candidate is tested after merge.

## Go/no-go record
- Candidate SHA / deployment / URL:
- Invite control and maximum-account evidence:
- Web browser/device evidence:
- Mobile device/build evidence:
- Six-world click/zoom/interior/back evidence:
- Capability × client matrix evidence:
- Provider/model, free-term/quota review date:
- Database/storage/queue restart evidence:
- Privacy notice / contact / rollback:
- CI and deployment smoke result:
- Open S0/S1/S2 findings:
- Owner decision and date:

**Do not invite the cohort until the critical access, isolation, secret, persistence and advertised-flow checks pass or the owner narrows the promised scope explicitly.**
