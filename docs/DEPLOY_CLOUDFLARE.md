# Public site on Cloudflare Pages (launch campaign)

What goes live:

- **Static site** — the normal web app (`frontend/`, `npm run build` → `frontend/dist`) in **campaign mode**: visitors browse every page and world; every action button opens *“Coming soon — register your email for early access”*. No account sign-up, no feature runs, no other backend calls.
- **One Pages Function** — `POST /api/waitlist` (also `/api/v1/waitlist`, which the app calls), in `deploy/cloudflare/functions/`. It validates the email, requires the consent checkbox, ignores bots (honeypot), rate-limits per IP (5 per 15 min; the IP is stored only as an HMAC hash), dedupes by email, stores `email + locale + source + consent` in your **MongoDB Atlas** cluster (database `sina`, collection `waitlist`), then sends **one welcome email** (Persian or English, by the visitor's language) to new emails only.
- Deploys from GitHub Actions: `.github/workflows/cloudflare-pages.yml`. Pull requests only test and build; `main` deploys. Without the secrets below the deploy step is **skipped, not failed**.

The site is first deployed by hand from the sandbox (2026-12-21) to the Pages project `sina-ai-studio`; CI deploys take over once `CLOUDFLARE_API_TOKEN` is a GitHub secret.

Free tiers used: Cloudflare Pages + Functions (100k requests/day), MongoDB Atlas M0, Brevo (300 emails/day) or Resend (3,000/month, 100/day).

---

## Owner steps (once)

### 1. Cloudflare API token
1. https://dash.cloudflare.com/profile/api-tokens → **Create Token** → **Create Custom Token**.
2. Permissions: **Account → Cloudflare Pages → Edit** (the existing Workers AI token does not have this).
3. Account resources: your account (ID `8d54045f42f75a0e12c644f85444bfb8`).
4. Create, copy the token.

### 2. MongoDB Atlas connection
1. Atlas → your free cluster → **Database Access** → *Add New Database User* (e.g. `sina-waitlist`, password auth, role **readWrite** on database `sina`).
2. **Network Access** → *Add IP Address* → **0.0.0.0/0** (Cloudflare Functions have no fixed IP; the user/password protects the cluster).
3. **Connect → Drivers → Node.js** → copy the `mongodb+srv://…` string, put the password in, and add the database name: `…mongodb.net/sina?retryWrites=true&w=majority`.
   - If the live check later shows `503` from `/api/waitlist`, use the **standard (non-SRV)** string instead (Atlas: Connect → Drivers → choose an older driver version to see `mongodb://host1,host2,host3/?ssl=true&replicaSet=…&authSource=admin`).

### 3. Welcome email (optional — without it sign-ups are stored, no email is sent)
Pick one:
- **Brevo** (free 300/day): brevo.com → sign up → *Senders, Domains & Dedicated IPs* → add and verify the sender email → *SMTP & API* → **API Keys** → generate.
- **Resend** (free 100/day): resend.com → sign up → *Domains* → add and verify your domain (DNS records) → *API Keys* → create (sending access).

### 4. GitHub repository secrets and variables
github.com/sina6565/AI_Studio_AI → **Settings → Secrets and variables → Actions**.

**Secrets** (tab *Secrets* → *New repository secret*):

| Name | Value | Needed |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | token from step 1 | **yes** (no deploy without it) |
| `MONGODB_URI` | string from step 2 | **yes** — until it is set, the form shows a friendly “sign-up opens very soon, try again later” (503 `NOT_OPEN_YET`) and nothing is stored |
| `WAITLIST_IP_SALT` | any long random text (e.g. 40 random characters) | recommended |
| `WELCOME_EMAIL_API_KEY` | Brevo or Resend API key | for the welcome email |
| `CLOUDFLARE_ACCOUNT_ID` | `8d54045f42f75a0e12c644f85444bfb8` | optional (the workflow already defaults to it) |

**Variables** (tab *Variables* → *New repository variable*):

| Name | Value |
|---|---|
| `WELCOME_EMAIL_PROVIDER` | `brevo` or `resend` |
| `WELCOME_EMAIL_FROM` | the verified sender address, e.g. `hello@yourdomain.com` |
| `WELCOME_EMAIL_FROM_NAME` | optional, default `SINA AI STUDIO` |
| `SITE_URL` | optional, default `https://sina-ai-studio.pages.dev` (used in the email link) |
| `API_URL` | optional absolute API base, e.g. `https://ai-studio-ai-4b548.containers.snapdeploy.app/api` → `VITE_API_URL`. Leave empty to keep the waitlist on the Pages Function (see `docs/DEPLOY_SNAPDEPLOY.md`) |
| `LAUNCH_DATE` | optional, e.g. `2027-01-03T10:00:00+03:30` (default; countdown + “day N of 14”) |
| `CLOUDFLARE_PAGES_PROJECT` | optional, default `sina-ai-studio` |

### 5. Deploy
- **Actions → Public site (Cloudflare Pages) → Run workflow** (branch `main`), or push any change under `frontend/`.
- The first run creates the Pages project `sina-ai-studio`, copies the function secrets into it, deploys, and smoke-tests `https://sina-ai-studio.pages.dev/`, `/launch` and `POST /api/waitlist`.
- Live URL: **https://sina-ai-studio.pages.dev** (custom domain: Cloudflare → Workers & Pages → `sina-ai-studio` → *Custom domains*).

### 6. Check
- Open the site, register a test email (tick the consent box) → “You're on the list”.
- Atlas → *Browse Collections* → `sina.waitlist` shows the row (`email`, `locale`, `source`, `consent`, `welcome.sent`).
- The welcome email arrives (check spam the first time).

---

## Notes

- Changing a secret: update it in GitHub, then re-run the workflow (it syncs the secrets into the Pages project on every deploy). You can also set them directly in Cloudflare → `sina-ai-studio` → *Settings → Variables and Secrets*.
- Turning the campaign off later: build with `VITE_CAMPAIGN_MODE=false` (the full app then needs its real backend; see `docs/DEPLOY_RENDER_FREE.md`).
- Exporting the list: Atlas → `sina.waitlist` → *Export Collection* (CSV/JSON).
- The function was tested locally in `wrangler pages dev` (workerd, `nodejs_compat`) against a real `mongod` (insert, dedupe, rate-limit counter). It has not yet run against Atlas `mongodb+srv` (needs your URI) — the smoke test in the workflow and step 6 confirm it.
- Code: `deploy/cloudflare/lib/waitlist.js` (rules), `lib/mongoStore.js` (Atlas), `lib/welcomeEmail.js` (Brevo/Resend + FA/EN templates), tests in `deploy/cloudflare/test/`.
