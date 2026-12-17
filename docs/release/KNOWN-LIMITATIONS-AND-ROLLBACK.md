# Known limitations and rollback procedure — initial release

Closes gate item 8 of `INITIAL-RELEASE-GATE.md`. This file records what is *not*
verified or not enabled today. It is not a production-readiness claim; the other
seven blockers stay open.

## Known limitations

### Verification gaps (gate items still open)
- No APK has been installed on a physical Android device; mobile checks are CI
  TypeScript/Expo validation only.
- The deployed website has not been smoke-tested at desktop and mobile viewports
  against a live production URL; screenshots so far come from local builds.
- Production frontend/API URL, CORS and environment variables are not verified in a
  target deployment.
- MongoDB/Redis restart and recovery are covered by unit tests and the startup
  recovery routine, not by a live deployment test.
- No real end-to-end generation against an explicitly configured provider has been
  run and recorded.
- The authentication/authorization review of project and job routes is not done.

### Disabled by default
- Paid providers (OpenAI, Stability AI, Replicate, BytePlus and similar) and any
  billing, ads or rewards integration are off. They need explicit owner approval and
  the owner's own accounts and pricing.
- GPU-dependent features (image-to-3D, high-quality image generation) use adapters
  that are off by default; the built-in CPU/procedural paths are the supported ones.
- Hugging Face ZeroGPU Spaces are not published; adapters are tested against mocks
  and local CPU runs only.

### Runtime constraints (free-tier hosting, see `DEPLOY_RENDER_FREE.md`)
- The service sleeps after 15 minutes idle; the first request can take about a minute.
- No durable disk: generated files and website previews/ZIPs are lost on deploy,
  restart or sleep. Users, projects and job records live in MongoDB.
- A free Key Value store is in-memory: queued jobs are lost on restart. Jobs left in
  `processing` for over 30 minutes are marked `failed` (`INTERRUPTED`) on startup;
  users retry. If the queue is unreachable, `QUEUE_MODE=auto` runs jobs in-process.
- Without MongoDB, `/health` stays green but `/health/ready` returns `503` and
  anything that saves data fails. Always gate traffic on `/health/ready`.
- 512 MB RAM: website builds run one at a time.
- Cloudflare free quota is limited; images then fall back to a slower provider.

### Product scope
- Generated games, media and 3D output are produced with free, CPU-based code paths
  and have not been through a human acceptance round
  (`HUMAN_ACCEPTANCE_TESTING.md`).
- Dependabot reports moderate dependency advisories; open dependency PRs are
  reviewed individually and are not part of this release gate.

## Rollback procedure

Principle: roll back by redeploying a known-good build or by a reviewed revert. Never
force-push `main`.

1. **Detect:** `/health/ready` returns `503`, `/api/v1/health/detailed` shows the
   database or queue down, or smoke tests (`DEPLOYMENT.md`, steps 4–8) fail.
2. **Stop the bleed (fastest):** in the hosting platform's deployment history
   (SnapDeploy for `ai_studio_ai`, or Render), redeploy the previous known-good
   deployment. Re-run the health checks above.
3. **Fix the source:** open a pull request that reverts the offending merge commit
   (`git revert -m 1 <merge-sha>`) from the latest `main`. Merge it only with all
   checks green, as with any change.
4. **Data:** schema changes are additive Mongoose changes; no destructive migration
   exists in this release. If a deployment is rolled back, jobs created by the newer
   build remain readable; failed or interrupted jobs are retried by the user.
5. **Static demo (GitHub Pages):** re-run the `pages.yml` workflow on the previous
   good commit, or disable the Pages source in repository settings.
6. **Mobile:** do not publish an APK until the physical-device gate item is closed;
   there is therefore nothing to roll back in stores. If a build is distributed
   later, keep the previous APK available and withdraw the new link.
7. **Record:** note the incident, the reverted sha and the cause in the revert PR.
