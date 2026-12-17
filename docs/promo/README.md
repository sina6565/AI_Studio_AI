# SINA AI Studio — promo videos (v1)

Two ~57-second, game-trailer style promos for SINA AI Studio, one in English and
one in Persian (Farsi), each in landscape and vertical.

| File | Format | Duration | Size |
| --- | --- | --- | --- |
| `sina-promo-en.mp4` | 1920×1080, H.264 High, 30 fps, AAC 48 kHz stereo | 56.8 s | 17.7 MB |
| `sina-promo-fa.mp4` | 1920×1080, H.264 High, 30 fps, AAC 48 kHz stereo | 58.0 s | 17.6 MB |
| `sina-promo-en-vertical.mp4` | 1080×1920, H.264 High, 30 fps, AAC 48 kHz stereo | 56.8 s | 15.7 MB |
| `sina-promo-fa-vertical.mp4` | 1080×1920, H.264 High, 30 fps, AAC 48 kHz stereo | 58.0 s | 15.6 MB |

All footage is the real cinematic demo from branch `feat/cinematic-aaa-demo-v1`
(commit `7211741`), built with `npm run build` and served by `vite preview`,
recorded headless with Playwright in the matching language (`?lang=en` /
`?lang=fa`). Audio: voice-over ducks a code-generated score; final loudness about −16.5 LUFS (EN) / −15.5 LUFS (FA) integrated, peaks below −1 dBFS.

## Edit (shot list)

| Time (EN) | Shot | On screen |
| --- | --- | --- |
| 0:00 | Title sequence: hyperspace, "SINA AI STUDIO presents", logo strike, "One idea. Multiple worlds.", the six worlds load in | slow push-in |
| 0:07.6 | Hero: the SINA core and six planets | white flash + impact |
| 0:10.8 → 0:29.4 | Keyboard fast travel 1–6: GAME, WEB, VIDEO, AUDIO, CHARACTER, 3D (3.1 s each) | impact on every cut; the vertical cut adds a sector card per world (S-01 GAME … S-06 3D / بازی … دنیای سه‌بعدی) |
| 0:29.4 | "ALL IN ONE AI STUDIO" card over the universe backdrop | |
| 0:32.8 | Plus lock screens: Game World, Website Builder, 3D Characters | |
| 0:40.2 | Earn credits (watch ads) page, top and scrolled | "Free to start / Watch ads. Earn credits." caption |
| 0:47.8 | End card: logo hit, tagline, "Start free today" call to action | riser → logo boom + shimmer |

The vertical cuts reuse the same capture: full-bleed centre crop for the worlds and Plus screens, and the whole frame on a blurred backdrop for the title, hero and Earn page.

The Persian cut is the same edit, recorded from the RTL (`?lang=fa`) layout; its title sequence runs 1.2 s longer (8.8 s)
so the longer Persian line fits, which makes it 58.0 s.

The Plus and Earn screens are rendered with a **mocked API** (no backend):
a signed-in demo user on the Free plan with 240 credits, 3 of 10 ads watched
today, a 30-credit 24-hour pass, and three ad networks. These numbers are demo
values, not live data.

## Voice-over script

| # | English | فارسی |
| --- | --- | --- |
| 1 | Every universe begins with a single idea. | هر جهانی، با یک ایده آغاز می‌شود. |
| 2 | SINA AI Studio turns yours into everything. | استودیوی هوش مصنوعی سینا، ایدهٔ تو را به همه چیز تبدیل می‌کند. |
| 3 | Games. | بازی‌ها. |
| 4 | Websites. | وب‌سایت‌ها. |
| 5 | Films. | فیلم‌ها. |
| 6 | Music. | موسیقی. |
| 7 | Characters. | شخصیت‌ها. |
| 8 | Entire 3D worlds. | دنیاهای سه‌بعدی. |
| 9 | All in one AI studio. | همه در یک استودیوی هوش مصنوعی. |
| 10 | Want the full power? Unlock Plus. | قدرت کامل می‌خواهی؟ پلاس را باز کن. |
| 11 | Free to start. Watch ads, earn credits, and keep creating. | رایگان شروع کن. تبلیغ ببین، اعتبار بگیر، و بساز. |
| 12 | SINA AI Studio. From a single idea, to an entire universe. | استودیوی هوش مصنوعی سینا. از یک ایده، تا یک جهان کامل. |
| 13 | Start free today. | همین امروز رایگان شروع کن. |

On-screen text: "ALL IN ONE / AI STUDIO" (همه در یک / استودیوی هوش مصنوعی),
"FREE TO START — WATCH ADS. EARN CREDITS. — Spend credits on a 24-hour pass to
any Plus world" (شروع رایگان — تبلیغ ببین، اعتبار بگیر — با اعتبار، هر دنیای
پلاس را ۲۴ ساعت باز کن), end card "FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE /
START FREE TODAY / Watch ads · Earn credits · Unlock Plus" (از یک ایده، تا یک
جهان کامل / همین امروز رایگان شروع کن / تبلیغ ببین، اعتبار بگیر، پلاس را باز کن).
Persian cards are rendered by Pillow with libraqm (HarfBuzz shaping, RTL), so the
letters are joined and ordered correctly.

## Assets and licenses

**Not legal advice.** Every asset is either the project's own material or free
and openly licensed; nothing was bought or downloaded from a stock library.

| Asset | Source | License / rights |
| --- | --- | --- |
| Demo footage and screenshots | This repo's frontend (`feat/cinematic-aaa-demo-v1`), recorded by `src/vrecord.py` and `src/shots.py` | Project's own material (see `LICENSE`, `OWNERSHIP.md`) |
| Logo, universe backdrop (end card, "All in one" card) | `frontend/public/brand/sina-lockup.webp`, `universe/bg-wide.webp`, `universe/bg-tall.webp` | Project's own brand art (see `LICENSE`) |
| Fonts on the text cards | Orbitron, Space Grotesk, Vazirmatn from `@fontsource/*` 5.3.1 in `frontend/node_modules` | SIL Open Font License 1.1. Text rendered into video frames is not a font redistribution; no font files are shipped here |
| Music and sound effects | Generated from code by `src/music.py` (numpy synthesis: drone, ostinato, taiko hits, impacts, whooshes, riser, shimmer). No samples or recordings | Original to this project; free to relicense (e.g. CC0) |
| English voice | Piper TTS, voice `en_US-joe-medium` (rhasspy/piper-voices rev `7e394cbe8861b97c4b4bccbae60f2ce57dcd916f`) | Dataset CC0, fine-tuned from `nl_BE-rdh` (CC0). Listed on Piper's [COMMERCIAL_USE.md](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md) |
| Persian voice | Piper TTS, voice `fa_IR-amir-medium` (same revision; the repo's default Persian voice) | Model card: CC0, fine-tuned from `nl_BE-rdh` (CC0). **Caveat** (same as `docs/TTS_PIPER.md`): the recordings are Amir Sooakhsh's voice from the Rokh podcast and the dataset does not document the speaker's consent, so Piper leaves it off its commercial-use list. Accept that risk or get permission from Datacula / the speaker before paid advertising; otherwise re-voice the Persian cut |
| TTS engine | `piper-tts` 1.9.0 | GPL-3.0-or-later. Used as a separate program; the generated audio is not covered by the GPL |
| Tools | ffmpeg 7.1, Pillow 13 + libraqm, Playwright 1.66 (Chromium headless shell), numpy | Used as tools only; nothing from them is embedded beyond normal encoding |

The voice model cards used are in `src/voices/`.

## Reproduce

Scripts are in `src/` (they use absolute paths under `/workspace/work/`; adjust
`REPO`/`FS`/`BASE` at the top of each file).

```bash
cd frontend && npm ci && npm run build && npx vite preview --port 4173 &
pip install piper-tts==1.9.0 playwright pillow numpy
python3 src/tts.py                 # VO lines -> build/vo/*.wav (voices from piper-voices rev above)
python3 src/vrecord.py en          # frame-exact capture of title, hero and worlds 1-6 (virtual clock)
python3 src/vrecord.py fa
python3 src/shots.py en fa         # Plus lock + Earn credits screenshots (mocked API)
python3 src/cards.py               # text cards (Pillow + raqm)
python3 src/make_promo.py en h     # also: en v, fa h, fa v
```

`vtime.js` replaces the page clock (performance.now, Date, timers, rAF and CSS
animations) with a virtual one, so every frame is exactly 1/30 s apart even
though software WebGL on a small machine renders far slower than real time.
