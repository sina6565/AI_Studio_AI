# Website Builder — pro design system (2026-12-19)

What every generated site now gets, deterministically (no extra model calls):

| Area | What it does | Where |
|---|---|---|
| Themes | 13 themes (6 existing + `glass`, `editorial`, `startup`, `luxury`, `persian-minimal`, `pastel`, `noir`). Each has a palette **and** an alternate colour mode, heading/body faces, radius, type-scale ratio, card style (elevated / outline / glass / flat), default hero variant and caps style. | `backend/src/website/v2/themes.ts` |
| Contrast | WCAG AA by construction: body text ≥ 7:1, muted/links/accent text ≥ 4.5:1 on page and card colours, button labels ≥ 4.5:1. Model-invented palettes are repaired the same way (mid-tone backgrounds are nudged). Checked by tests for every theme × mode and 200 random palettes, and on the generated CSS variables. | `color.ts`, `tests/website-design-pro.test.ts` |
| Typography | Fluid modular scale `--step-n2 … --step-6` (1.2 on mobile → theme ratio on desktop), fluid spacing `--space-3xs … --space-3xl`, balanced headings, Persian line-height 1.85. | `design.ts` |
| Fonts | Self-hosted variable fonts copied into `dist/assets/fonts` with `fonts.css` and `LICENSES.txt`; only latin (+ arabic for Persian) subsets. Persian sites always use Vazirmatn. Nothing loads from Google or a CDN, so the preview CSP stays `font-src 'self'`. | `fonts.ts`, `SandboxBuilder.ts` |
| Icons | `<Icon name="…" />` with 51 Lucide icons inlined as SVG data; arrows flip in RTL. | `icons.ts`, `design.ts` (`renderIconTsx`) |
| Layout | Sticky glass header, skip link, light/dark toggle (follows `prefers-color-scheme` for light themes), mobile menu, per-route `document.title`, scroll-to-top on navigation, 3-column footer. | `renderLayoutTsx` |
| Sections | Recipes for hero (split / centered / full image), features, bento, logos, about, services, gallery, pricing, testimonials, team, FAQ, steps, stats, CTA, contact (+ map), map, blog list, menu, content. The theme's hero variant is used for plain `hero`. | `SECTION_TEMPLATES` |
| Motion | CSS-only: staggered hero entrance, scroll-driven reveal via `animation-timeline: view()` inside `@supports` (content is never hidden where unsupported), all off under `prefers-reduced-motion: reduce`. | `design.ts` |
| Map | `<MapEmbed />` embeds openstreetmap.org's own embed page **only** with coordinates the user gave (an OpenStreetMap link or "lat, lon" pasted in the builder); otherwise a drawn map + "Open in OpenStreetMap" search link. "© OpenStreetMap contributors" is always shown. No geocoding: the public Nominatim policy forbids building it into site builders. Preview CSP allows `frame-src https://www.openstreetmap.org` only. | `renderMapEmbedTsx`, `artifacts.ts` (`previewCspFor`) |

## Licences of bundled assets and services

| Asset / service | Licence / terms | Checked on |
|---|---|---|
| Lucide icons (lucide-static 1.94.0, 51 icons) | ISC; some icons derive from Feather (MIT). Text in `backend/src/website/v2/licenses/LUCIDE-LICENSE.txt`. | npm package LICENSE |
| Inter, Manrope, Space Grotesk, Fraunces, Playfair Display, Nunito, JetBrains Mono, Vazirmatn (Fontsource `@fontsource-variable/*` 5.3.x, pinned in `backend/website-template/package-lock.json`) | SIL Open Font License 1.1 (fonts), MIT (Fontsource packaging). Each site ships `assets/fonts/LICENSES.txt`. | npm `license` field + package LICENSE |
| OpenStreetMap embed | Data © OpenStreetMap contributors (ODbL); attribution shown on every map. Embed is viewed by a human in the browser; no tiles are fetched by the server, and the E2E stubs OSM instead of loading it from CI. | https://operations.osmfoundation.org/policies/tiles/ |
| Nominatim | **Not used**: its policy forbids building the public API into no-code / vibe-coding platforms. | https://operations.osmfoundation.org/policies/nominatim/ |

## Tests

- `backend/tests/website-design-pro.test.ts`: theme count and alt modes, contrast (themes, CSS variables, random palettes), per-theme token snapshot, per-theme CSS structure (full class vocabulary, no physical left/right, no `url(`, motion and reduced-motion, alt mode), per-section recipe → CSS class coverage, Persian/RTL details, icon licence, map + CSP, and two real sandbox builds (EN `startup`, FA `persian-minimal`) checking fonts and licences in `dist`.
- CI job **Website builder E2E (Chromium, mock provider)**: `tools/website-showcase/build.js` builds 3 showcase sites (EN startup, EN luxury, FA persian-minimal) through the real pipeline with a mock text provider; `tools/website-showcase/e2e.mjs` serves them with the preview CSP and checks in Chromium: h1, nav, `dir`, no mobile overflow, fonts loaded (Vazirmatn for FA), colour-mode toggle, contact route, no page/console errors; screenshots are uploaded as the `website-showcase` artifact.
