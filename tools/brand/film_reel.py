# Draws the gold film reel at the centre of the official chrome S (owner, 2026-12-15).
# Usage: python3 tools/brand/film_reel.py <mark.webp> <cx 0-1> <cy 0-1> <diameter as share of width> <out>
"""Film-reel center for the SINA chrome S. Usage: python3 reel.py"""
import math
from PIL import Image, ImageDraw, ImageFilter, ImageChops

def metal(size, c1, c2, c3):
    """diagonal 3-stop metallic gradient RGBA"""
    w = h = size
    g = Image.new('RGB', (w, h))
    px = g.load()
    for y in range(h):
        for x in range(w):
            t = (x * 0.35 + y * 0.65) / w
            t = 0.5 + 0.5 * math.sin(t * math.pi * 2.2 - 0.6)
            if t < 0.5:
                a, b, k = c1, c2, t / 0.5
            else:
                a, b, k = c2, c3, (t - 0.5) / 0.5
            px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))
    return g

def reel(D):
    S = D * 4
    cx = cy = S / 2
    R = S / 2 * 0.94
    gold = metal(S, (120, 70, 15), (255, 222, 140), (170, 105, 25))
    dark = Image.new('RGB', (S, S), (14, 12, 16))
    mask_gold = Image.new('L', (S, S), 0)
    mask_dark = Image.new('L', (S, S), 0)
    dg = ImageDraw.Draw(mask_gold); dd = ImageDraw.Draw(mask_dark)
    def circ(d, r, f): d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=f)
    # outer film-strip band: gold rim, dark film, gold rim
    circ(dg, R, 255); circ(dg, R * 0.70, 0)
    circ(dd, R * 0.93, 255); circ(dd, R * 0.77, 0)
    # sprocket holes on the band (cut through dark band -> show gold-ish light)
    holes = Image.new('L', (S, S), 0); dh = ImageDraw.Draw(holes)
    n = 28; rm = R * 0.85; hw = R * 0.045; hh = R * 0.06
    for i in range(n):
        a = 2 * math.pi * i / n
        pts = []
        for sx, sy in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)):
            # rotate rect so its long side is radial
            x = cx + (rm + sy) * math.cos(a) - sx * math.sin(a)
            y = cy + (rm + sy) * math.sin(a) + sx * math.cos(a)
            pts.append((x, y))
        dh.polygon(pts, fill=255)
    mask_dark = ImageChops.subtract(mask_dark, holes)
    # inner reel disc with 5 windows + hub
    circ(dg, R * 0.62, 255)
    win = Image.new('L', (S, S), 0); dw = ImageDraw.Draw(win)
    for i in range(5):
        a = 2 * math.pi * i / 5 - math.pi / 2
        x = cx + R * 0.36 * math.cos(a); y = cy + R * 0.36 * math.sin(a)
        r = R * 0.15
        dw.ellipse([x - r, y - r, x + r, y + r], fill=255)
    mask_gold = ImageChops.subtract(mask_gold, win)
    hub = Image.new('L', (S, S), 0); circ(ImageDraw.Draw(hub), R * 0.11, 255)
    hubhole = Image.new('L', (S, S), 0); circ(ImageDraw.Draw(hubhole), R * 0.045, 255)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.paste(gold, (0, 0), mask_gold)
    out.paste(dark, (0, 0), mask_dark)
    hubm = metal(S, (90, 90, 100), (245, 245, 250), (60, 60, 70))
    out.paste(Image.new('RGB', (S, S), (20, 18, 22)), (0, 0), ImageChops.subtract(Image.eval(hub, lambda v: v), Image.new('L', (S, S), 0)))
    circ(ImageDraw.Draw(hub2 := Image.new('L', (S, S), 0)), R * 0.095, 255)
    out.paste(hubm, (0, 0), ImageChops.subtract(hub2, hubhole))
    # subtle inner shadow on windows: darken edge via blur of window mask
    out = out.resize((D, D), Image.LANCZOS)
    return out

def apply(mark, center, D, glow=True):
    """mark: RGBA. Put reel of diameter D centered at center (x,y)."""
    m = mark.copy()
    r = reel(D)
    x, y = int(center[0] - D / 2), int(center[1] - D / 2)
    if glow:
        g = Image.new('RGBA', m.size, (0, 0, 0, 0))
        gl = Image.new('RGBA', (int(D * 1.5),) * 2, (0, 0, 0, 0))
        ImageDraw.Draw(gl).ellipse([D * 0.25, D * 0.25, D * 1.25, D * 1.25], fill=(255, 190, 80, 150))
        gl = gl.filter(ImageFilter.GaussianBlur(D * 0.12))
        g.paste(gl, (int(center[0] - D * 0.75), int(center[1] - D * 0.75)), gl)
        m = Image.alpha_composite(m, g)
    # drop shadow
    sh = Image.new('RGBA', m.size, (0, 0, 0, 0))
    a = r.split()[3].point(lambda v: int(v * 0.6))
    blk = Image.new('RGBA', r.size, (0, 0, 0, 255)); blk.putalpha(a)
    sh.paste(blk, (x + max(1, D // 40), y + max(1, D // 30)), blk)
    sh = sh.filter(ImageFilter.GaussianBlur(max(1, D // 40)))
    m = Image.alpha_composite(m, sh)
    lay = Image.new('RGBA', m.size, (0, 0, 0, 0)); lay.paste(r, (x, y), r)
    return Image.alpha_composite(m, lay)

if __name__ == '__main__':
    import sys
    src = sys.argv[1]; cxr, cyr, dr = map(float, sys.argv[2:5])
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    out = apply(im, (w * cxr, h * cyr), int(w * dr))
    out.save(sys.argv[5])
