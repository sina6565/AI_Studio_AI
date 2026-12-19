#!/usr/bin/env python3
"""Builds the mobile app's cosmos artwork from the web landing's own art.

Dev tool, not shipped. Needs Python 3 + Pillow. Run from mobile/:

    python3 scripts/build-cosmos-assets.py

Inputs (in the repo):
  - frontend/public/brand/universe/: the painted universe of the web landing
    (planet-<id>.webp, world-<id>-tall.webp, bg-tall.webp)
  - frontend/public/brand/hero/core-planet.webp: the golden core planet (no film strip)
  - frontend/public/brand/logo/sina-mark-512.webp: the official logo
    (black-chrome S with a gold glow)

Outputs in mobile/assets/cosmos/ (horizon.webp is kept as it is):
  - backdrop.webp     the tall nebula backdrop
  - core-planet.webp  the golden core planet (owner, 2026-12-19: no film strip)
  - s-mark.webp       the official S that stands on the core planet
  - brand-mark.webp   the official logo for the top bar
  - planet-<id>.webp  the six illustrated planets (round, transparent)
  - world-<id>.webp   the scene each planet opens into
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
UNI = os.path.join(REPO, 'frontend', 'public', 'brand', 'universe')
LOGO = os.path.join(REPO, 'frontend', 'public', 'brand', 'logo')
OUT = os.path.join(HERE, '..', 'assets', 'cosmos')
WORLDS = ['game', 'web', 'video', 'audio', 'character', 'threeD']


def fit(src, box, out, quality=82):
    im = Image.open(src)
    im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
    im.thumbnail(box, Image.LANCZOS)
    im.save(out, quality=quality, method=6)
    print(os.path.basename(out), im.size)


def main():
    os.makedirs(OUT, exist_ok=True)
    fit(os.path.join(UNI, 'bg-tall.webp'), (600, 1075), os.path.join(OUT, 'backdrop.webp'), 70)
    fit(os.path.join(REPO, 'frontend', 'public', 'brand', 'hero', 'core-planet.webp'), (440, 440), os.path.join(OUT, 'core-planet.webp'), 86)
    fit(os.path.join(LOGO, 'sina-mark-512.webp'), (330, 363), os.path.join(OUT, 's-mark.webp'), 90)
    fit(os.path.join(LOGO, 'sina-mark-512.webp'), (200, 200), os.path.join(OUT, 'brand-mark.webp'), 88)
    for w in WORLDS:
        fit(os.path.join(UNI, f'planet-{w}.webp'), (288, 288), os.path.join(OUT, f'planet-{w}.webp'))
        fit(os.path.join(UNI, f'world-{w}-tall.webp'), (520, 900), os.path.join(OUT, f'world-{w}.webp'), 70)


if __name__ == '__main__':
    main()
