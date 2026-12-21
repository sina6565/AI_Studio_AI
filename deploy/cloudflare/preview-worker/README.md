# Preview Worker (`sina-ai-studio-preview`)

Interim public preview of the campaign site while the Cloudflare Pages project
(`sina-ai-studio`, see `docs/DEPLOY_CLOUDFLARE.md`) waits for its GitHub secrets.

- Serves the built, browse-only site committed to branch `site-preview`, pinned by
  `SHA` in `worker.js`, from jsDelivr (raw GitHub as fallback), with SPA fallback to
  `index.html`.
- `POST /api/waitlist` answers `503 NOT_OPEN_YET` ("opens very soon"); nothing is stored.
- URL: https://sina-ai-studio-preview.sinasaket35.workers.dev/

## Redeploy
1. `cd frontend && VITE_CAMPAIGN_MODE=true npm run build`, then delete `dist/**/*.map`
   and the `//# sourceMappingURL` comments (the preview ships no source maps).
2. Commit the contents of `frontend/dist` to the root of branch `site-preview`.
3. Put that commit's full SHA in `worker.js` and run `npx wrangler deploy` here.

Retire this Worker once the Pages deploy is live.
