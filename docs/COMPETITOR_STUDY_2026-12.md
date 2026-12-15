# SINA AI STUDIO — Competitor Study (December 2026)

> Purpose: learn **how** the leading AI creation products got where they are (product decisions, first-run experience, growth loops, community, pricing/credits, quality and speed tricks, trust) and turn that into **our own** decisions for SINA AI STUDIO.
> This is a study, not a copy plan. No proprietary code, text, UI or assets from these products are used or should be used. Every lesson below is restated as a generic pattern and adapted to SINA's constraints (free tier on free resources, "Plus" paid tier, ads-for-credits, web + Android, cinematic universe landing).
>
> Research date: 2026-12-09. Sources are listed per product and at the end. Revenue / user numbers are **company-reported or analyst estimates**, not audited; treat them as direction, not fact. Where a fact comes only from a search excerpt of an official page (not a full page fetch), it is marked *(excerpt)*.

---

## خلاصهٔ فارسی (برای مالک پروژه)

- بزرگ‌ترین درس همهٔ این شرکت‌ها: **«لحظهٔ واو» اول، پول بعد.** لاوبل، سونو، رزباد و روبلاکس همه کاربر را در چند دقیقهٔ اول به یک خروجی واقعی و قابل بازی/شنیدن می‌رسانند.
- **اعتبار رایگان روزانه (نه یک‌باره)** بهترین مدل برای منابع رایگان ماست: کم ولی هر روز، با سقف ماهانه؛ این هم عادت می‌سازد و هم هزینه را کنترل می‌کند.
- **صفحهٔ اشتراک‌گذاری هر ساخته** (بدون نیاز به ورود، با دکمهٔ «تو هم بساز / ریمیکس») موتور اصلی رشد سونو و رزباد است.
- **قبل از ساخت چند سؤال کوتاه بپرس و برنامه نشان بده** (رزباد و روبلاکس) تا منابع رایگان هدر نرود.
- **برای خطای خود سیستم از کاربر اعتبار کم نکن** و قبل از کار پرهزینه تخمین نشان بده (درس تلخ رپلیت).
- **تبلیغ فقط با رضایت کاربر (تماشا = اعتبار)**؛ تبلیغ وسط ساخت/گفتگو مثل Character.AI خشم کاربران را به دنبال دارد.
- از تبلیغات پولی پنهان (هیگزفیلد) و بندهای مالکیت مبهم در قوانین دوری کن.

---

## Part 1 — The leaders, one by one

Each entry: **what it does best · how it grew · onboarding pattern · free tier / credits · one lesson for SINA.**

### A. Website / app builders

#### 1. Lovable (lovable.dev)
- **Best at:** prompt → full-stack web app with hosting, auth, DB, now also images/video/decks. Plan / Build / Chat modes; asks about the desired "impression" before designing when the prompt doesn't say.
- **How it grew:** two failed launches as GPT Engineer, third launch Nov 2024 hit #1 on Product Hunt; company-reported $400M ARR Feb 2026 and $600M+ Sep 2026, 70M projects, 1.2M new projects/week (TechCrunch, Lovable blog, Cognitive Revolution, Nov 2026). Growth lead Elena Verna treats the free product as **acquisition spend with a ~3-month payback**, and the "oh-shit" first generation as the activation event (Radar/ZURB, Sep 2026). Named "free days" (e.g. 24h free events) with in-person hackathons.
- **Onboarding:** one prompt box → working app on screen; templates gallery browsable without login; remix any template.
- **Free tier:** 5 build credits/day (10 on day one), capped at 30/month, refresh daily *on purpose* to create a return habit; daily chat allowance; 10 free "Try to fix" error fixes that regenerate every 24h; referral gives the invitee 10 credits and the referrer credits only when the invitee pays (Lovable FAQ, fetched Dec 2026; Radar Sep 2026). Free sites carry an "Edit with Lovable" badge; hosting free on all plans.
- **Lesson for SINA:** *Design the free tier around the first wow, then a daily return.* A small daily grant with a day-one bonus and a monthly cap is the cheapest habit loop that fits a free-resource budget.

#### 2. Bolt.new (StackBlitz)
- **Best at:** in-browser dev environment (WebContainers) + AI, so the generated app runs instantly in the tab.
- **How it grew:** seven years of a dev-tool company near shutdown; launched by one founder tweet Oct 2024; ~$4M ARR in 30 days, ~$40M in ~5 months (company/press, via Business Insider, Lenny's Podcast). The moat was existing tech (runtime in the browser) that suddenly became valuable when models got good enough.
- **Onboarding:** prompt → live running preview in seconds; "Made in Bolt" badge on free sites.
- **Free tier:** 1M tokens/month with a 300K/day cap; when the daily cap hits, direct code edits stay free (bolt.new/pricing & support docs *(excerpt)*, Nov 2026).
- **Lesson for SINA:** *Show the thing running immediately, and let users keep editing manually when credits run out* — running out should slow you down, not lock you out.

#### 3. v0 (Vercel)
- **Best at:** UI/front-end generation with Design Mode (visual tweaks without prompts), GitHub branch-per-chat, deploy to Vercel. Large community template library (apps & games, landing pages, dashboards) with view/remix counts.
- **Free tier:** $5 one-time credits for new users + 7 messages/day; paid plans get $2 daily login credits (v0.app/pricing *(excerpt)*, Nov–Dec 2026).
- **Lesson for SINA:** *Visual editing beats re-prompting for small changes* (colors, spacing, text) — it costs zero AI compute, which matters on a free tier. Also: a public template gallery with counts is free marketing.

#### 4. Replit (Agent)
- **Best at:** agent that builds, tests and deploys apps; mobile app (iOS/Android) for building from a phone; Agent 4 can produce web app, mobile app, slides and video in one project.
- **How it grew:** ~$2.8M ARR before the Agent → ~$150M (Sep 2025, company) → ~$525M est. (Sacra, Apr 2026); targeting $1B by end of 2026.
- **The cautionary part (very relevant to credits):** pricing changed four times in two years. Effort-based billing caused "roll of the dice" complaints, bills rising when the agent struggled ("It shouldn't cost us anything to fix mistakes we didn't make"), runaway task loops; Trustpilot 2.8 vs Lovable 4.2. Fixes in 2026: Plan mode, confirmation before paid actions, hard caps, a free everyday mode with allowances resetting every 5 hours, model routing (pricinginnovation substack, fetched; Oct 2026).
- **Lesson for SINA:** *Never bill users for the system's own failures, and show an estimate + confirmation before any expensive (Plus) job.* Trust in the credit meter is a product feature.

### B. Game creation

#### 5. Rosebud AI
- **Best at:** one sentence → playable browser game (2D/3D Three.js, voxel), code/art/music generated; publish to a link, to X "playables", Windows/Steam export on high tiers. 1M+ creators, 2.5M+ games (rosebud.ai, fetched Dec 2026).
- **Onboarding (the pattern to study):** single prompt box on the homepage; the assistant **asks a few quick questions (2D or 3D, mobile or desktop, solo or multiplayer) and then builds a first playable version**; then "change anything" via chat or a photo; then publish. Homepage is mostly a gallery of top community games by genre.
- **Community:** Rosebud Play gallery; many games are remixable ("press Remix to copy into your editor"); private projects (remix off) is a paid feature.
- **Free tier:** 10,000 credits, refilled weekly in eligible regions; personal/non-commercial; commercial rights and branding removal on paid plans (rosebud.ai pricing, fetched/excerpt Nov–Dec 2026).
- **Lesson for SINA:** *Ask 2–3 clarifying taps before generating a game, then deliver something playable first.* And make **remix** the default for free public creations — it solves the blank-canvas problem and feeds the gallery.

#### 6. Roblox Build / Assistant / Cube
- **Best at:** mobile-first text → game inside the Roblox app ("Build" tab), publishing straight to Roblox's multiplayer infrastructure and audience; Studio Assistant with Planning Mode that asks clarifying questions and produces a reviewable plan; Cube model for 3D/"4D" interactive object generation (20–40s).
- **How it grew:** alpha July 2026 in 5 countries → 1.3M players used it, 300K games published; US rollout started 2026-12-08, global in 2027. 71% of early Build users had never used Roblox Studio (Roblox newsroom, fetched; Oct & Dec 2026).
- **Speed/cost trick:** replaced one general agent with a **lead agent + specialist agents (scripting, 3D scene, UI) running in parallel, each on the cheapest model that can do its job** — cost per prompt down ~90%, latency down, quality up (Roblox newsroom, Dec 8 2026, fetched).
- **Lesson for SINA:** *Our orchestrator should be a fleet of predefined specialists, not one big agent* — cheap model for planning/asset calls, stronger model only where needed (code, 3D scene). That is how a free tier stays fast and affordable. Also: creation belongs on the **phone home screen**, not buried.

### C. Image / video

#### 7. Leonardo.Ai
- **Best at:** image/video generation with presets; grew up in the game-art community.
- **Free tier:** 150 fast tokens/day, reset every 24h, Auto model only, **free creations are public** in the community feed; private generations are a paid feature; cost shown on the generate button before you click (leonardo.ai/pricing & help center *(excerpt)*, Nov–Dec 2026).
- **Lesson for SINA:** *Public-by-default on free, private on Plus* is a fair trade users accept, and it fills the community gallery. *Show the credit cost on every button.*

#### 8. Runway
- **Best at:** pro video models (Gen-4.5), enterprise adoption; 60M+ creators claimed.
- **Free tier:** **125 one-time credits**, watermark, limited models (runway.com/pricing & help *(excerpt)*, Dec 2026). Reviewers report free accounts hitting a wall before generating video.
- **Lesson for SINA:** *A one-time grant that runs out before the wow is a dead end for a consumer funnel.* Runway can afford it because its money is enterprise; we can't. Prefer small daily grants.

#### 9. Kling AI (Kuaishou)
- **Best at:** high-quality video at aggressive prices; ~$240M ARR run-rate Dec 2025, RMB 850M+ revenue in Q2 2026 (Kuaishou IR, Jan & Aug 2026 *(excerpt)*).
- **Credits:** moved daily login credits behind the paywall (subscribers only) and kept monthly login credits for free users; free = 720p, watermark, no commercial use (kling.ai credits policy *(excerpt)*, 2026).
- **Lesson for SINA:** *Login-based credit grants work as a return trigger*, and quality gates (resolution, watermark) are a clean free/paid line that costs nothing to enforce.

#### 10. Higgsfield
- **Best at:** one-click **camera-motion and effect presets** ("viral presets": pick preset, upload photo, generate — no prompt); multi-model hub.
- **How it grew:** failed mobile app (Diffuse) → desktop relaunch 31 Mar 2025 → ~$10M ARR in ~6 weeks → company-stated $1B run-rate Sep 2026, $1.5B claimed Dec 2026. Engine: presets as hooks ("which tool made this?" → brand search), shipping almost daily, coordinated creator launch windows, credits as social currency (Growthcurve teardown, fetched Oct 2026; Higgsfield blog).
- **The warning:** Forbes (Feb 2026) and Growthcurve document paid creator posts with very low disclosure, pasted identical briefs, an X account suspension, a ToS training-rights backlash, and capacity cuts when launches outran compute.
- **Lesson for SINA:** *Presets remove the blank canvas and make outputs recognizable and shareable* — copy the pattern (with our own effects), never the undisclosed paid-promo playbook.

#### 11. Pika
- **Best at:** playful, social-feed effects (Pikaffects: melt, inflate, explode…), then relaunched Sep 2026 as a multi-model "creative apps" platform (Video/Image/Music/Speech studios).
- **Free tier:** no monthly credits (buy packs), no watermark, no commercial license (pika.art pricing/blog, Nov 2026).
- **Lesson for SINA:** *Task-shaped "apps" (Product Ad, Swap, Extend, Soundtrack) are easier to start than a blank model picker* — map this to our worlds: each planet opens with 3–6 task cards, not an empty prompt.

### D. Audio / music / voice

#### 12. Suno
- **Best at:** prompt → full song with vocals; Voices (use your own voice), "My Taste" memory, Studio.
- **How it grew:** open-source Bark model (Apr 2023) for credibility → Discord bot (fast to ship, users give feedback where they create) → **charged from the beginning** to learn who truly valued it → web app Dec 2023 (90% of traffic moved from Discord in 5 days) → 2M paid subs and $300M ARR (Feb 2026, company). Growth is mostly word of mouth: **people share songs; the shared song page is optimised so a newcomer can listen without login and is nudged to "make your own"** — a shared song is built-in inspiration that beats the blank canvas. Model releases drive the biggest inflections; new models go to paid first, free later. ~50% of first-time users hit the free limit (Subversive podcast w/ Mikey Shulman, fetched; Apr 2026).
- **Free tier:** 50 credits/day (~10 songs), non-commercial, no downloads on free (suno.com/pricing, help center *(excerpt)*, Dec 2026).
- **Lesson for SINA:** *The share page is the growth engine.* Every SINA creation needs a public page that plays instantly and offers "make your own / remix this".

#### 13. ElevenLabs
- **Best at:** voice (TTS, dubbing, music, agents). ~$600M ARR Sep 2026 (company, TechCrunch).
- **Community economics:** Voice Library where creators share voice clones and get paid per use (> $22M paid to 10,400+ creators by May 2026) (ElevenLabs blog, May 2026 *(excerpt)*).
- **Free tier:** 10,000 credits/month, attribution, no commercial licence *(excerpt)*.
- **Lesson for SINA:** *Let creators contribute reusable assets (voices, characters, templates) and reward them* — in our case with credits first (cash later), which also grows the shared asset library the owner wants.

### E. 3D / characters

#### 14. Meshy
- **Best at:** text/image → 3D models with engine plugins (Blender, Unity, Unreal, Godot, Roblox); mobile app for 3D-printing hobbyists. $100M+ ARR Sep 2026, 15M registered users (PR Newswire, Sep 2026).
- **Community credits (copyable mechanic):** 100 free credits/month **plus earned credits**: link Discord (+100 one-time), get a model featured in the community (+50 each), **share on X → 10 credits per unique click (self-clicks don't count)**, follow creators, referral bonus when a friend first pays (Meshy help center, fetched Dec 2026). Free outputs are CC BY / public.
- **Lesson for SINA:** *Pay community actions in credits, measured by real outcomes (unique clicks, featured picks), not raw posting.* This is the honest version of "credits as social currency".

#### 15. Tripo
- **Free tier:** 200 credits/month, public models, non-commercial; **credits are not deducted for failed generations** (tripo3d.ai docs *(excerpt)*, Oct 2026).
- **Lesson for SINA:** *No charge for failures* — write it on the pricing page; it is cheap and builds trust.

#### 16. Character.AI
- **Best at:** user-created characters (10M+), roleplay, voice calls; creator discovery tools.
- **Hard lessons (2025–2026):** removed open-ended chat for under-18 users (Nov 2025) with age assurance; introduced mid-chat full-screen ads and caps on core features (swipes) for free users in Mar 2026 → strong backlash; filed Chapter 11 with a sale process in Oct 2026 (Character.AI blog & help center; PiunikaWeb, Mar 2026 *(excerpt)*).
- **Lesson for SINA:** *Characters need safety by design from day one* (age gating, content rules), and *ads must never interrupt the creative/immersive moment.*

### F. All-in-one hubs

#### 17. Krea
- **Best at:** realtime canvas (image updates as you draw/type/move shapes, even webcam), many models in one place, nodes + App Builder. 40M+ creators claimed.
- **Free tier:** 100 compute units/day, no card, full access to realtime models; paid unlocks all models + commercial licence (krea.ai/pricing *(excerpt)*, Dec 2026). Realtime is cheap per frame (~900 realtime images vs ~5 premium images per free day *(excerpt)*).
- **Lesson for SINA:** *A cheap, instant "sketch/preview" mode creates the feeling of speed;* the expensive final render happens only when the user is happy.

#### 18. Magnific (formerly Freepik AI suite)
- **Best at:** one subscription for many models + stock + Spaces (shared node canvas). Rebranded to Magnific on 2026-04-28; $300M+ ARR, 1M+ paying subscribers (itbrief.asia, Dec 2026 *(excerpt)*).
- **Free tier:** ~20 in-house image generations/day, 3 Spaces, personal use with attribution; paid "Relax mode" = free generations on 30+ models at lower priority *(excerpt)*.
- **Lesson for SINA:** *"Relax/slow queue" is how you give unlimited-feeling usage on limited compute:* free = slow lane, Plus = fast lane.

---

## Part 2 — Patterns across all of them

| Theme | What the leaders do | Evidence |
|---|---|---|
| First-run | One prompt box + gallery; output in minutes; templates/remix to skip blank canvas | Lovable, Rosebud, Roblox Build, v0 |
| Clarify before build | 2–3 quick questions or a reviewable plan before spending compute | Rosebud, Roblox Planning Mode, Lovable Plan mode |
| Free tier shape | Small **daily** refill + monthly cap; day-one bonus; quality/rights/privacy are the paid line | Lovable, Suno, Leonardo, Krea, Bolt |
| Growth loop | Shareable artifact → public page plays without login → "make your own / remix" | Suno, Rosebud Play, badges on Lovable/Bolt |
| Hooks | Presets/effects/task apps instead of empty prompts | Higgsfield, Pika |
| Community | Discord first, gallery, featured picks, creator rewards | Suno, Meshy, ElevenLabs, Rosebud |
| Speed | Parallel specialist agents, cheap model for easy steps, instant previews | Roblox Build, Krea realtime, Bolt |
| Trust | No charge for failures, estimates/caps, clear rights | Tripo, Lovable free fixes, Replit's lessons |
| Mobile | Creation as a first-class mobile flow | Roblox Build, Replit, Lovable, Meshy apps |
| Cadence | Frequent visible releases; model upgrades drive inflections | Suno, Higgsfield |

---

## Part 3 — Top 10 free-to-implement changes for SINA (ranked by impact)

All of these can be built with our current stack and free resources (Cloudflare Workers AI free tier, Pollinations fallback, Render free, MongoDB Atlas M0, Upstash/Render Key Value). None requires paid services.

1. **Make the prompt the hero of the cinematic landing (Landing).** Keep the SINA planet, but put one "Describe your idea…" box in front of it. Clicking a world planet (GAME/WEB/VIDEO/AUDIO/CHARACTER/3D) pre-fills an example prompt for that world and shows 3–4 community examples. Allow **one cheap guest creation before sign-up** (e.g. an image or a tiny game sketch) so the first wow happens before the login wall. *(Rosebud, Lovable, Suno.)*

2. **Daily free credits with a day-one bonus and a monthly cap (Credits).** e.g. N credits/day, 2×N on day one, monthly cap sized from our real free budget (Cloudflare ~10k neurons/day shared across users). Show the cost on every generate button and the remaining balance in the header. Free = slow lane; Plus = fast lane + more credits. *(Lovable, Suno, Leonardo, Krea, Magnific Relax.)*

3. **Public share page for every creation + "Made with SINA AI STUDIO" badge (Community/sharing).** `/s/:id` plays/previews instantly without login, has big "Remix this" and "Make your own" buttons, OG preview image, and works on mobile. Free creations are public by default; private is Plus. *(Suno, Rosebud Play, Leonardo, Bolt/Lovable badges.)*

4. **Progressive build with visible steps and an early playable/previewable draft (Builder UX + speed).** Our website builder currently takes 5–7 min; stream stages (plan → layout → content → images → polish) into a themed in-world progress scene, show a skeleton preview within seconds, and deliver a draft first, polish later. Split the orchestrator into specialist agents running in parallel with the cheapest capable model per step. *(Roblox Build multi-agent, Bolt instant preview, Krea realtime.)*

5. **Ask 2–3 quick clarifying taps, then show a short plan (Builder UX).** For games: 2D/3D, phone/desktop, solo/multiplayer; for websites: purpose + style + language (FA/EN). Chips, not a form; user can skip. Cuts failed generations on scarce free compute. *(Rosebud, Roblox Planning Mode, Lovable.)*

6. **Remix + templates gallery per world (Community).** A "Universe gallery" where each world shows trending/featured creations; any public creation can be remixed into the user's editor. Start by seeding with our own example creations (our own content only). *(Rosebud, v0 templates, Lovable templates.)*

7. **Never charge for failures; estimate before Plus jobs (Credits/trust).** Refund credits automatically when a job fails or times out (provider busy, sandbox error); give a small daily "free fix" quota; show an estimate + confirm for expensive jobs; per-user daily hard cap. Put the rule in plain words on the pricing page. *(Tripo, Lovable free fixes, Replit lessons.)*

8. **Presets / one-tap task cards in each world, mobile-first (Builder UX + Mobile).** e.g. VIDEO: "photo → cinematic orbit", AUDIO: "birthday song for a name", GAME: "endless runner with my character". Each card = fixed, tested prompt template + cheap model route. Same cards are the Android app home. *(Higgsfield presets, Pika task apps, Roblox Build mobile.)*

9. **Honest rewarded ads + community-earned credits (Credits/ads).** Ads only as opt-in "Watch to earn N credits", daily cap, never interstitials during creation; Plus has no ads. Add earned credits for outcomes: creation featured (+X), unique visitors from your share link (+Y, self-visits excluded), first referral that signs up (+Z to invitee, more to referrer if they upgrade). *(Meshy earn rules, Lovable referral; Character.AI as the anti-pattern.)*

10. **Community + release cadence loop (Community/growth).** Open a Discord/Telegram (both free) as the feedback channel next to the product; ship a small visible improvement weekly with an in-app "What's new" moon orbiting the SINA planet; run themed "free creation days" / mini game-jams when capacity allows. *(Suno Discord origin, Higgsfield cadence, Lovable free days.)*

---

## Part 4 — What to avoid

- **Undisclosed paid promotion and copy-pasted influencer briefs** (Higgsfield 2026): if we ever pay creators (even in credits), require clear "#ad / sponsored" labels and gate rewards on disclosure.
- **Unpredictable metering** (Replit 2025): bills that grow when the agent struggles destroy trust. Fixed price per job type, refunds on failure, caps.
- **Interrupting ads and capping core actions on free** (Character.AI Mar 2026): ads only opt-in; never break immersion.
- **One-time credit grants that run out before the wow** (Runway 125 one-time, v0 $5 one-time) — wrong for a consumer funnel on free resources.
- **Grabbing rights in the ToS** (Tripo/Meshy free outputs, Higgsfield ToS backlash): state plainly who owns what. Suggested: users own their creations; free public creations are remixable inside SINA; we never train on private Plus content.
- **Launching growth pushes before capacity** (Higgsfield caps/refunds): the 10-user beta → gradual invites; queue + slow lane before marketing.
- **Weak safety for characters/minors** (Character.AI): age gate and content policy before the CHARACTER world opens to the public.
- **Pooling/reselling free-tier API keys** (already decided): only self-hosted/volunteer compute in the SINA network.
- **Copying anyone's presets, UI text, templates, model names or showcase assets.** Patterns only; all content is ours.
- **Renaming plans/credits as a hidden price change** (Replit): words are part of the price; change them only with notice.

---

## Part 5 — Suggested follow-up issues (not done in this PR)

1. Landing: hero prompt box + per-planet example prefill + guest first creation.
2. Credits ledger: daily grant, day-one bonus, monthly cap, refund-on-failure, cost-on-button.
3. Share pages `/s/:id` with OG images, remix button, badge.
4. Builder: streamed stages + early draft; specialist-agent split in the orchestrator.
5. Clarify chips + plan step for game and website builders.
6. Universe gallery + remix.
7. Rewarded-ads module (opt-in, capped) + earned-credit rules.
8. Android home = world task cards.
9. ToS/ownership page in FA/EN.
10. Community channel + in-app "What's new".

---

## Sources (accessed 2026-12-09 unless noted)

Fetched in full:
- Lovable FAQ (free credits, fixes, referral): https://lovable.dev/faq/credits/getting-more/free-credits
- Radar/ZURB on Lovable's free-as-acquisition model (Sep 9 2026): https://radar.zurb.com/article/lovable-gives-away-product-on-a-3-month-payback-and-treats-it-like-ad-spend
- Rosebud AI homepage & FAQ: https://rosebud.ai/
- Roblox — Scaling Build for the U.S. and Beyond (Dec 8 2026): https://about.roblox.com/newsroom/2026/12/scaling-build-for-the-us-and-beyond
- Meshy — free credits: https://help.meshy.ai/en/articles/9991982-can-i-get-free-credits
- Growthcurve — Higgsfield teardown (Oct 7 2026): https://growthcurve.co/higgsfield-creator-machine
- Replit's pricing journey (Oct 19 2026): https://pricinginnovation.substack.com/p/replits-pricing-journey-hiring-software
- Subversive podcast — How Suno grew (Apr 30 2026): https://www.buzzsprout.com/2432582/episodes/19092140-how-suno-grew-to-300m-in-arr-by-democratizing-music-creation

From search excerpts of official / reputable pages (2026):
- Lovable ARR: https://techcrunch.com/2026/03/11/lovable-says-it-added-100m-in-revenue-last-month-alone-with-just-146-employees/ · https://techcrunch.com/2026/09/24/lovables-annualized-revenue-crosses-600m-as-vibe-coding-takes-off · https://lovable.dev/en/blog/two-years-of-lovable
- Bolt pricing & tokens: https://bolt.new/pricing · https://support.bolt.new/account-and-subscription/tokens
- v0 pricing: https://v0.app/pricing · https://v0.app/docs/pricing
- Replit: https://replit.com/blog/replit-raises-400-million-dollars · https://sacra.com/c/replit
- Rosebud pricing: https://rosebud.ai/pricing
- Roblox Build launch & evaluation: https://ir.roblox.com/news/news-details/2026/Roblox-Introduces-Build-A-New-Way-to-Create-on-the-Platform/default.aspx · https://about.roblox.com/newsroom/2026/10/how-roblox-evaluates-build-game-creation · https://about.roblox.com/newsroom/2026/04/roblox-studio-going-agentic
- Leonardo pricing & tokens: https://leonardo.ai/pricing · https://intercom.help/leonardo-ai/en/articles/8044033-token-usage
- Runway pricing & free plan: https://runway.com/pricing · https://help.runwayml.com/hc/en-us/articles/50404627334547-Free-plan-details
- Kling: https://ir.kuaishou.com/news-releases/news-release-details/kling-ai-annualized-revenue-run-rate-hits-usd240-million · https://ir.kuaishou.com/news-releases/news-release-details/kuaishou-technology-announces-second-quarter-and-interim-2026/ · https://kling.ai/docs/point-policy
- Higgsfield: https://higgsfield.ai/blog/higgsfield-1b-annualized-revenue-run-rate · https://higgsfield.ai/blog/how-to-make-viral-videos-viral-presets · https://www.forbes.com/sites/rashishrivastava/2026/02/11/racist-videos-and-payment-problems-the-dark-side-of-this-ai-startups-super-fast-growth/
- Pika: https://pika.art/pricing · https://pika.art/blog/welcome-to-the-new-pika
- Suno: https://suno.com/pricing · https://help.suno.com/en/articles/2418177 · https://techcrunch.com/2026/02/27/ai-music-generator-suno-hits-2-million-paid-subscribers-and-300m-in-annual-recurring-revenue/
- ElevenLabs: https://elevenlabs.io/pricing · https://elevenlabs.io/blog/22-million-earned-by-voice-creators-on-elevenlabs · https://techcrunch.com/2026/01/13/elevenlabs-ceo-says-the-voice-ai-startup-crossed-330-million-arr-last-year/
- Meshy: https://www.prnewswire.com/news-releases/meshy-surpasses-100-million-in-annual-recurring-revenue-growing-100x-in-under-two-years-302894078.html · https://help.meshy.ai/en/articles/15696428-what-is-included-on-the-free-plan
- Tripo: https://www.tripo3d.ai/product-doc/studio/getting-started/pricing-credits · https://www.tripo3d.ai/pricing
- Character.AI: https://blog.character.ai/continuing-to-build-upon-our-safety-priorities · https://blog.character.ai/an-update-on-character-ai · https://support.character.ai/hc/en-us/articles/55845963766555-C-ai-FAQ · https://piunikaweb.com/2026/03/11/character-ai-limits-swipes-go-ons-memos-free-users/
- Krea: https://www.krea.ai/pricing · https://www.krea.ai/docs/realtime
- Magnific (Freepik): http://www.freepik.com/freepik · https://www.magnific.com/pricing · https://itbrief.asia/story/magnific-opens-shanghai-singapore-offices-in-apac-push

Known gaps: per-product onboarding was verified from homepages/docs, not by creating accounts and running real generations; free-tier numbers change often and should be re-checked before quoting publicly; revenue figures are company-reported run-rates.
