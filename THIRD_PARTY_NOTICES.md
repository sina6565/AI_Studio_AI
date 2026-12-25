# Third-party notices

Third-party data and code shipped in this repository, with their licenses.
(Per-component notices may also live in `docs/third_party/`.)

## disposable-email-domains (blocklist data)

- File: `backend/src/auth/antiAbuse/disposableDomains.json` (12,731 domains, converted to JSON)
- Source: https://github.com/disposable-email-domains/disposable-email-domains
  (`disposable_email_blocklist.conf`, commit `a7b03dbc9bcd8ea7ce5ad892507096a4493fe56a`, fetched 2026-12-25)
- License: **CC0 1.0 Universal** (public domain dedication). Attribution is not
  required; it is given here as a courtesy.
- Used for: blocking temporary inboxes at sign-up (docs/ANTI_ABUSE.md).
