# CREAO teardown — what makes it feel calm and premium (2026-12-23)

**Why:** owner (2026-12-23 23:18): the ads/promo feel of the SINA home doesn't look good; take inspiration from CREAO (creao.ai) and upgrade the website — the website is the main product.

**Method:** real Chromium (Playwright) on 2026-12-23, desktop 1440×900 + phone 390×844: `/`, `/pricing`, `/solutions`, `/ai-agent-builder`. `/features-v2` and `/video` now answer "Page not Found" (CREAO has restructured since those URLs were shared), so the Video Studio is read from its card on `/solutions`. Computed styles were read from the DOM (font sizes, line heights, section padding, button shapes). Screenshots are kept outside the repo (`/workspace/work/vision/creao-ref/`).

**Rule:** inspiration only. No CREAO text, images, illustrations, logos or code are used in SINA. What follows describes patterns in our own words.

## What CREAO does

| Area | Observation | Why it reads premium |
|---|---|---|
| Rhythm | Every section has ~148 px top padding, alternating white / warm off-white bands, separated by a single hairline. Content column ~1160 px. | Lots of air; one idea per screen; the eye never has to fight. |
| Typography | Editorial serif for every heading (H1 ≈ 121 px / 0.96 line-height, tight negative tracking; H2 50–60 px; H3 20–22 px), a plain sans for body (15–17 px, 1.55–1.6). Body in a muted warm brown, headings darker. | A serif display + quiet sans is instantly "considered"; the scale has only ~5 sizes. |
| Colour | Near-monochrome warm palette, one accent (orange) used for a hand-drawn underline, a few dots and one chart bar. | Restraint: the accent means something wherever it appears. |
| Nav | Wordmark, 2 menus (Features ▾, Pricing), then Sign in + one dark pill "Sign up". Sticky, no glass effects. | Few choices; the primary action is always in the same corner. |
| Hero | One promise in two lines, one sub-line, one pill CTA ("Get started free"), then a large product video frame. No countdown, no badges, no second CTA. `/solutions` and `/ai-agent-builder` heroes add a tiny "Free to start · No credit card · …" line under the CTAs. | The promise and the next step are unmissable; trust comes from the product frame, not from copy. |
| Product proof | Real product UI frames (reports, video studio, workflow logs with status chips like "Running"/"Done"), small status badges on cards. | Shows the thing working instead of claiming it. |
| Model section | A grid of model providers (initial + name + vendor), followed by an honest quality/cost comparison chart. | Choice of models is a feature; numbers make it credible. |
| Creative tools | Two large cards (slides, video studio) with a screenshot on top and a dark caption block below, each with one text link. | Bento cards with one action each. |
| Use cases / governance | 2×2 hairline grid of short statements (title + 1–2 lines). | Scannable, no icons needed. |
| Social proof | Stats band (counts) on `/solutions`; comparisons in the footer ("Compare: ChatGPT, Manus…"). | Proof in one strip. |
| Pricing | "Start free with your team." 4 cards (Free / Pro / Pro Plus *recommended* dark / Max), monthly–yearly toggle, price large, "No credit card required" under the free CTA, "Everything in X, plus:" lists. | Clear ladder, one highlighted plan, one toggle. |
| Footer | Giant wordmark, then 3–4 link columns, socials, legal. | Confident brand close without noise. |
| Motion | Almost none: a muted hero video, subtle hover. | Calm = premium. |

## What SINA takes from it (implemented in PR "calm studio home")

1. **Calm system** (`frontend/src/studio/studio.css`): deep ink background (our deep-space brand, not CREAO's paper), warm off-white text, **one gold accent**, hairline dividers, 88–148 px section rhythm, 1180 px column, serif display (Instrument Serif, OFL) + Space Grotesk / Vazirmatn body, five-step type scale, pill buttons, AA contrast documented in the file.
2. **Hero** = one promise ("Describe it. SINA builds the website, game, video, music or 3D."), one prompt box with world chips, **one CTA** (campaign: opens the early-access email dialog), a "Free to start · No card needed · English & فارسی" line, and a quiet link to the orbit universe. The gold core planet stays as a faint visual with a slow orbit ring (static under reduced motion).
3. **Studio at work**: six real SINA outputs (Godot rally, 3D arena, two Website Builder sites EN/FA-RTL, a Video-world storyboard frame, Persian Piper narration) with honest status chips (Play-tested, Built, Built · RTL, Storyboarded, Voiced, In engine). Footage is poster-first and only loads/plays near the viewport.
4. **Six worlds grid**, **models section** (providers we actually route to, initials only — no third-party logos — plus the fallback chain and an honest note about free-tier limits), **how it works** (Plan → Build → Check → Publish using our real design-direction cards and QA-report checks), **use cases**, **pricing teaser** (Free vs Plus with Iran/International switch), **FAQ**, **early-access** band, footer.
5. **Demoted, not deleted:** launch countdown/promo hero, "Daily drops" and promo-film-first sections stay on `/launch`; the previous glass orbit home moves to `/glass`; the cinematic universe stays at `/universe`.
6. Inner pages (site pages via `SiteLayout`, `/plus`, world pages) use the same nav, type, cards and buttons (`frontend/src/studio/pages.css`).

## Not taken

- CREAO's light paper palette (SINA keeps its deep-space identity), its illustrations, its comparison-to-competitors footer column (owner rule: never send users to competitors), invented counts (we show only true facts).
