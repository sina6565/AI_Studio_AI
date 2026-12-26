# SINA AI STUDIO — official promo films (v2)

Made by the owner (M. Safarpour), delivered 2026-12-25. **These are the reference
look for the website and the app** (navy starfield, golden chrome S core with
orbiting world planets, gold display type, glass prompt bar, the gold SINA
mascot, website / game / film builder scenes, monetization and end cards).
The v1 films one folder up stay for the record.

| File | Format | Duration | Size |
| --- | --- | --- | --- |
| `sina-promo-v2-en.mp4` | 1920×1080, H.264 + AAC (master as delivered) | 63 s | 30.0 MB |
| `sina-promo-v2-fa-vertical.mp4` | 1080×1920, H.264 + AAC (master as delivered) | 67 s | 30.8 MB |

## Web encodes (`frontend/public/brand/`)

| File | Encode | Size |
| --- | --- | --- |
| `sina-promo-v2-en.mp4` | 1280×720 H.264 High, CRF 26 / max 1.6 Mb/s, AAC 96 kb/s, `+faststart` | 10.6 MB |
| `sina-promo-v2-en.webm` | 1280×720 VP9 ~1.3 Mb/s, Opus 80 kb/s | 9.6 MB |
| `sina-promo-v2-fa-vertical.mp4` | 720×1280 H.264 High, CRF 26 / max 1.5 Mb/s, AAC 96 kb/s, `+faststart` | 10.1 MB |
| `sina-promo-v2-fa-vertical.webm` | 720×1280 VP9 ~1.2 Mb/s, Opus 80 kb/s | 9.2 MB |
| `sina-promo-v2-en-poster.webp`, `sina-promo-v2-fa-vertical-poster.webp` | poster frames (orbit scene / end card) | 41 / 62 kB |

Commands (ffmpeg, free):

```bash
ffmpeg -i sina-promo-v2-en.mp4 -vf scale=1280:720 -c:v libx264 -preset slow -crf 26 -maxrate 1.6M -bufsize 3.2M \
  -profile:v high -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart web/sina-promo-v2-en.mp4
ffmpeg -i sina-promo-v2-en.mp4 -vf scale=1280:720 -c:v libvpx-vp9 -b:v 1300k -crf 34 -row-mt 1 -c:a libopus -b:a 80k web/sina-promo-v2-en.webm
# Persian vertical: same with scale=720:1280, -maxrate 1.5M / -b:v 1200k
```

## Where the site shows them

- `frontend/src/brand/logo.ts` → `BRAND.promoV2.{en,fa}` (single source).
- Demo film player and dialog (`components/film`): home hero "Watch the 60-second film",
  `/glass` and `/launch`. English visitors get the 16:9 film in a wide glass frame,
  Persian visitors the vertical film in the phone frame.
- `/journey` promo dialog (`PromoModal`). The 12-second logo film (`BRAND.promoMp4`)
  is still the `/journey` opening title and stays as it is.
- The mobile app never shipped the old promo (it plays the 12 s logo intro), so nothing changed there.
