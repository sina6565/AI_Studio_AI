#!/usr/bin/env python3
"""Builds the mobile app's cosmos artwork from the web landing's own art.

Dev tool, not shipped. Needs Python 3 + Pillow. Run from mobile/:

    python3 scripts/build-cosmos-assets.py [poster_dir]

Inputs (all already in the repo):
  - frontend/public/brand/poster/cosmos-wide-en.webp, cosmos-portrait.webp:
    stills rendered from the landing's CosmosScene (scripts/render-cosmos-posters.mjs)
  - frontend/public/brand/island-*.webp: the six world artworks
  - frontend/public/brand/sina-mark-512.webp: the SINA film-reel mark

Outputs in mobile/assets/cosmos/:
  - backdrop.webp  nebula + star field (planet-free lower part of the portrait poster)
  - horizon.webp   the glowing planet limb from the bottom of the wide poster, alpha-faded
  - core.webp      the gold film-reel SINA core (round, soft edge) from the wide poster
  - mark-gold.webp the SINA mark re-toned to the landing's gold
  - planet-<id>.webp  each world's artwork as a round planet face
"""
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
BRAND = os.path.join(REPO, 'frontend', 'public', 'brand')
POSTERS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BRAND, 'poster')
OUT = os.path.join(HERE, '..', 'assets', 'cosmos')
os.makedirs(OUT, exist_ok=True)


def save(img, name, quality=82):
    path = os.path.join(OUT, name)
    img.save(path, 'WEBP', quality=quality, method=6)
    print(f'{name}: {img.size[0]}x{img.size[1]}, {os.path.getsize(path) // 1024} KB')


def round_mask(size, feather):
    """A filled circle with a soft edge `feather` px wide."""
    scale = 4
    big = Image.new('L', (size * scale, size * scale), 0)
    inset = feather * scale
    ImageDraw.Draw(big).ellipse((inset, inset, size * scale - inset, size * scale - inset), fill=255)
    mask = big.resize((size, size), Image.LANCZOS)
    return mask.filter(ImageFilter.GaussianBlur(feather / 2)) if feather else mask


portrait = Image.open(os.path.join(POSTERS, 'cosmos-portrait.webp')).convert('RGB')
wide = Image.open(os.path.join(POSTERS, 'cosmos-wide-en.webp')).convert('RGB')

# 1. Backdrop: the planet-free nebula under the system in the portrait still,
#    stretched to a phone-shaped frame, with a warm glow where the SINA core
#    sits and a floor that darkens towards the bottom so text stays readable.
pw, ph = portrait.size
BW, BH = 540, 1170
backdrop = portrait.crop((0, int(ph * 0.5), pw, ph)).resize((BW, BH), Image.LANCZOS).convert('RGBA')
glow = Image.radial_gradient('L').resize((int(BW * 1.3), int(BW * 1.3)))
glow = glow.point(lambda v: max(0, 84 - int(v * 0.62)))  # soft, peaks at 84/255 in the centre
warm = Image.new('RGBA', glow.size, (232, 150, 55, 0))
warm.putalpha(glow)
backdrop.alpha_composite(warm, ((BW - glow.size[0]) // 2, int(BH * 0.24) - glow.size[1] // 2))
# a fixed star field: same tiny LCG as OrbitUniverse's makeStars, so re-running
# gives the same file (decorative only; nothing here needs real randomness)
_seed = [7]


def lcg():
    _seed[0] = (_seed[0] * 9301 + 49297) % 233280
    return _seed[0] / 233280


stars = ImageDraw.Draw(backdrop)
for _ in range(260):
    x, y = lcg() * BW, lcg() * BH
    r = 1.6 if lcg() < 0.12 else 0.8
    tone = (255, 231, 176) if lcg() < 0.2 else (207, 232, 255)
    stars.ellipse((x - r, y - r, x + r, y + r), fill=tone + (int(90 + lcg() * 140),))
floor = Image.linear_gradient('L').resize((BW, BH)).point(lambda v: 0 if v < 115 else min(225, int((v - 115) * 1.6)))
dark = Image.new('RGBA', (BW, BH), (3, 5, 12, 0))
dark.putalpha(floor)
backdrop.alpha_composite(dark)
save(backdrop.convert('RGB'), 'backdrop.webp', 74)

# 2. Horizon: bottom strip of the wide still, centred on the limb, top faded out.
ww, wh = wide.size
cx = int(ww * 0.48)
half = int(ww * 0.42)
strip = wide.crop((cx - half, int(wh * 0.80), cx + half, wh)).convert('RGBA')
fade = Image.linear_gradient('L').resize(strip.size)  # 0 at top -> 255 at bottom
fade = fade.point(lambda v: min(255, int(v * 1.6)) if v < 175 else max(0, int(255 - (v - 175) * 3.2)))  # in, then out at the bottom
side = Image.linear_gradient('L').rotate(90, expand=True).resize(strip.size)  # left/right fade
side = side.point(lambda v: min(255, int(min(v, 255 - v) * 4)))
fade = ImageChops.multiply(fade, side)
strip.putalpha(fade)
strip = strip.resize((900, 900 * strip.size[1] // strip.size[0]), Image.LANCZOS)
save(strip, 'horizon.webp', 80)

# 3. Core: the gold film-reel sphere with its SINA AI STUDIO lettering, faded
#    with a soft edge so the orbit glow around it melts into the backdrop.
box = (int(ww * 0.268), int(wh * 0.075), int(ww * 0.472), int(wh * 0.47))
core = wide.crop(box).convert('RGBA')
cw, ch = core.size
side = max(cw, ch)
square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
square.alpha_composite(core, ((side - cw) // 2, (side - ch) // 2))
core = square.resize((380, 380), Image.LANCZOS)
edge = Image.new('L', (380, 380), 0)
ImageDraw.Draw(edge).rounded_rectangle((34, 24, 346, 360), radius=140, fill=255)
edge = edge.filter(ImageFilter.GaussianBlur(22))  # soft edge, keeps the lettering whole
core.putalpha(ImageChops.multiply(core.getchannel('A'), edge))
save(core, 'core.webp', 86)

# 4. Gold mark: the chrome SINA mark mapped onto the landing's gold ramp.
mark = Image.open(os.path.join(BRAND, 'sina-mark-512.webp')).convert('RGBA')
alpha = mark.getchannel('A').point(lambda v: 0 if v < 28 else v)
lum = ImageOps.autocontrast(ImageOps.grayscale(mark.convert('RGB')), cutoff=1)
gold = ImageOps.colorize(lum, black='#2A1704', mid='#C8913E', white='#FFF1C9', midpoint=110)
gold = gold.convert('RGBA')
gold.putalpha(alpha)
gold = gold.resize((192, 192 * mark.size[1] // mark.size[0]), Image.LANCZOS)
save(gold, 'mark-gold.webp', 88)

# 5. Planet faces: each world's artwork, cover-cropped into a disc.
ISLANDS = {
    'game': 'island-game', 'web': 'island-web', 'video': 'island-video',
    'audio': 'island-audio', 'character': 'island-character', 'threeD': 'island-3d',
}
BASE = {
    'game': '#2A1A3A', 'web': '#0B2A55', 'video': '#3A0F3A',
    'audio': '#0D2A1A', 'character': '#24123E', 'threeD': '#0B1E40',
}
SIZE = 220
for wid, name in ISLANDS.items():
    art = Image.open(os.path.join(BRAND, f'{name}.webp')).convert('RGBA')
    aw, ah = art.size
    side = int(min(aw, ah) * 0.86)
    left, top = (aw - side) // 2, max(0, (ah - side) // 2 - int(ah * 0.03))
    art = art.crop((left, top, left + side, top + side)).resize((SIZE, SIZE), Image.LANCZOS)
    face = Image.new('RGBA', (SIZE, SIZE), BASE[wid])
    face.alpha_composite(art)
    face.putalpha(ImageChops.multiply(face.getchannel('A'), round_mask(SIZE, 2)))
    save(face, f'planet-{wid}.webp', 80)
