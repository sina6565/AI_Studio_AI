"""Render all text overlays as transparent PNGs with Pillow + libraqm
(proper Persian shaping and RTL). Fonts: Orbitron / Space Grotesk / Vazirmatn
(OFL-1.1, from the repo's @fontsource packages).

cards.py -> build/cards/<lang>/<fmt>/<name>.png  (fmt: h = 1920x1080, v = 1080x1920)
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
FS = '/workspace/work/AI_Studio_AI/frontend/node_modules/@fontsource'
RAQM = ImageFont.Layout.RAQM


def font(name, size):
    path = {
        'orb9': f'{FS}/orbitron/files/orbitron-latin-900-normal.woff',
        'orb7': f'{FS}/orbitron/files/orbitron-latin-700-normal.woff',
        'sg5': f'{FS}/space-grotesk/files/space-grotesk-latin-500-normal.woff',
        'sg7': f'{FS}/space-grotesk/files/space-grotesk-latin-700-normal.woff',
        'vz9': f'{FS}/vazirmatn/files/vazirmatn-arabic-900-normal.woff',
        'vz7': f'{FS}/vazirmatn/files/vazirmatn-arabic-700-normal.woff',
        'vz4': f'{FS}/vazirmatn/files/vazirmatn-arabic-400-normal.woff',
    }[name]
    return ImageFont.truetype(path, size, layout_engine=RAQM)


WORLDS = [
    ('S-01', 'GAME', 'بازی', '#ff9a2e', '#ffd36b'),
    ('S-02', 'WEB', 'وب‌سایت', '#38a8ff', '#8fe8ff'),
    ('S-03', 'VIDEO', 'فیلم', '#ff5a3c', '#ffc46b'),
    ('S-04', 'AUDIO', 'موسیقی', '#b45cff', '#f0a8ff'),
    ('S-05', 'CHARACTER', 'شخصیت', '#ff5fc1', '#9ff3ff'),
    ('S-06', '3D', 'دنیای سه‌بعدی', '#3fb8ff', '#a8f4ff'),
]
GOLD = '#ffc24a'


def hex2rgb(h, a=255):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (a,)


def text_size(d, txt, f, **kw):
    b = d.textbbox((0, 0), txt, font=f, **kw)
    return b[2] - b[0], b[3] - b[1], b


def draw_text(img, xy, txt, f, fill, anchor='la', glow=None, glow_r=18, spacing=0, direction=None, stroke=0):
    """Text with an optional soft glow underneath. anchor follows Pillow's anchors."""
    kw = {'anchor': anchor}
    if direction:
        kw['direction'] = direction
    if spacing:
        # letter-spaced Latin caps: draw glyph by glyph
        d = ImageDraw.Draw(img)
        widths = [d.textlength(c, font=f) for c in txt]
        total = sum(widths) + spacing * (len(txt) - 1)
        x, y = xy
        if anchor[0] == 'm':
            x -= total / 2
        elif anchor[0] == 'r':
            x -= total
        for c, w in zip(txt, widths):
            draw_text(img, (x, y), c, f, fill, anchor='l' + anchor[1], glow=glow, glow_r=glow_r)
            x += w + spacing
        return
    if glow:
        layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(layer).text(xy, txt, font=f, fill=hex2rgb(glow, 200), **kw)
        layer = layer.filter(ImageFilter.GaussianBlur(glow_r))
        img.alpha_composite(layer)
    ImageDraw.Draw(img).text(xy, txt, font=f, fill=fill if isinstance(fill, tuple) else hex2rgb(fill), stroke_width=stroke,
                             stroke_fill=(0, 0, 0, 160), **kw)


def scrim(size, side='bottom', strength=200, frac=0.45):
    w, h = size
    g = Image.new('L', (1, 256))
    for i in range(256):
        g.putpixel((0, i), int(strength * (i / 255) ** 1.6))
    if side == 'bottom':
        m = g.resize((w, int(h * frac)))
        out = Image.new('RGBA', size, (0, 0, 0, 0))
        blk = Image.new('RGBA', m.size, (2, 4, 12, 255))
        blk.putalpha(m)
        out.alpha_composite(blk, (0, h - m.size[1]))
        return out
    if side == 'top':
        m = g.resize((w, int(h * frac))).transpose(Image.FLIP_TOP_BOTTOM)
        out = Image.new('RGBA', size, (0, 0, 0, 0))
        blk = Image.new('RGBA', m.size, (2, 4, 12, 255))
        blk.putalpha(m)
        out.alpha_composite(blk, (0, 0))
        return out
    # full vignette
    out = Image.new('RGBA', size, (2, 4, 12, strength))
    return out


def save(img, lang, fmt, name):
    d = os.path.join(ROOT, 'build', 'cards', lang, fmt)
    os.makedirs(d, exist_ok=True)
    img.save(os.path.join(d, f'{name}.png'))


def world_card(lang, fmt, i):
    code, en, fa, col, acc = WORLDS[i]
    W, H = (1920, 1080) if fmt == 'h' else (1080, 1920)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    img.alpha_composite(scrim((W, H), 'bottom', 215, 0.42 if fmt == 'h' else 0.3))
    m = 110 if fmt == 'h' else 80
    base = H - (150 if fmt == 'h' else 330)
    if lang == 'en':
        big = font('orb9', 150 if fmt == 'h' else (120 if len(en) > 6 else 150))
        if fmt == 'h':
            draw_text(img, (m, base - 175), f'{code}  //  SECTOR', font('orb7', 30), acc, spacing=6, glow=col, glow_r=8)
            draw_text(img, (m - 6, base), en, big, '#ffffff', anchor='ls', glow=col, glow_r=28)
            d = ImageDraw.Draw(img)
            d.rectangle([m, base + 28, m + 220, base + 34], fill=hex2rgb(col))
        else:
            draw_text(img, (W / 2, base - 175), f'{code}  //  SECTOR', font('orb7', 30), acc, anchor='ms', spacing=6, glow=col, glow_r=8)
            draw_text(img, (W / 2, base), en, big, '#ffffff', anchor='ms', glow=col, glow_r=28)
            d = ImageDraw.Draw(img)
            d.rectangle([W / 2 - 110, base + 28, W / 2 + 110, base + 34], fill=hex2rgb(col))
    else:
        big = font('vz9', 170 if fmt == 'h' else (140 if len(fa) > 7 else 170))
        x = W - m if fmt == 'h' else W / 2
        a = 'rs' if fmt == 'h' else 'ms'
        draw_text(img, (x, base - 205), f'{code}  //  {en}', font('orb7', 30), acc, anchor=a, spacing=6, glow=col, glow_r=8)
        draw_text(img, (x, base), fa, big, '#ffffff', anchor=a, glow=col, glow_r=28, direction='rtl')
        d = ImageDraw.Draw(img)
        if fmt == 'h':
            d.rectangle([W - m - 220, base + 34, W - m, base + 40], fill=hex2rgb(col))
        else:
            d.rectangle([W / 2 - 110, base + 34, W / 2 + 110, base + 40], fill=hex2rgb(col))
    save(img, lang, fmt, f'world{i + 1}')


def allinone_card(lang, fmt):
    W, H = (1920, 1080) if fmt == 'h' else (1080, 1920)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    cy = H / 2
    if lang == 'en':
        if fmt == 'h':
            draw_text(img, (W / 2, cy - 40), 'ALL IN ONE', font('orb9', 120), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=30)
            draw_text(img, (W / 2, cy + 110), 'AI STUDIO', font('orb9', 120), GOLD, anchor='ms', glow='#ff9a2e', glow_r=30)
        else:
            for k, (t, c, g) in enumerate([('ALL IN', '#ffffff', '#3fb8ff'), ('ONE', '#ffffff', '#3fb8ff'), ('AI STUDIO', GOLD, '#ff9a2e')]):
                draw_text(img, (W / 2, cy - 140 + k * 150), t, font('orb9', 118 if k < 2 else 104), c, anchor='ms', glow=g, glow_r=30)
        row = '  /  '.join(w[1] for w in WORLDS)
        f = font('orb7', 30 if fmt == 'h' else 26)
        if fmt == 'h':
            draw_text(img, (W / 2, cy + 210), row, f, '#9fdcff', anchor='ms')
        else:
            draw_text(img, (W / 2, cy + 290), '  /  '.join(w[1] for w in WORLDS[:3]), f, '#9fdcff', anchor='ms')
            draw_text(img, (W / 2, cy + 345), '  /  '.join(w[1] for w in WORLDS[3:]), f, '#9fdcff', anchor='ms')
    else:
        if fmt == 'h':
            draw_text(img, (W / 2, cy - 20), 'همه در یک', font('vz9', 130), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=30, direction='rtl')
            draw_text(img, (W / 2, cy + 150), 'استودیوی هوش مصنوعی', font('vz9', 120), GOLD, anchor='ms', glow='#ff9a2e', glow_r=30, direction='rtl')
            row = '، '.join(w[2] for w in WORLDS)
            draw_text(img, (W / 2, cy + 260), row, font('vz7', 38), '#9fdcff', anchor='ms', direction='rtl')
        else:
            draw_text(img, (W / 2, cy - 120), 'همه در یک', font('vz9', 130), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=30, direction='rtl')
            draw_text(img, (W / 2, cy + 40), 'استودیوی', font('vz9', 120), GOLD, anchor='ms', glow='#ff9a2e', glow_r=30, direction='rtl')
            draw_text(img, (W / 2, cy + 190), 'هوش مصنوعی', font('vz9', 120), GOLD, anchor='ms', glow='#ff9a2e', glow_r=30, direction='rtl')
            draw_text(img, (W / 2, cy + 320), '، '.join(w[2] for w in WORLDS[:3]), font('vz7', 40), '#9fdcff', anchor='ms', direction='rtl')
            draw_text(img, (W / 2, cy + 385), '، '.join(w[2] for w in WORLDS[3:]), font('vz7', 40), '#9fdcff', anchor='ms', direction='rtl')
    save(img, lang, fmt, 'allinone')


def caption_card(lang, fmt, name, kicker, title, sub):
    """Lower-third caption: small kicker, big title, sub line."""
    W, H = (1920, 1080) if fmt == 'h' else (1080, 1920)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    img.alpha_composite(scrim((W, H), 'bottom', 230, 0.5 if fmt == 'h' else 0.36))
    base = H - (120 if fmt == 'h' else 300)
    rtl = lang == 'fa'
    if fmt == 'h':
        x, a = (W - 110, 'r') if rtl else (110, 'l')
    else:
        x, a = W / 2, 'm'
    if rtl:
        draw_text(img, (x, base - 190), kicker, font('vz7', 40), GOLD, anchor=a + 's', direction='rtl', glow='#ff9a2e', glow_r=10)
        draw_text(img, (x, base - 70), title, font('vz9', 104 if fmt == 'h' else 92), '#ffffff', anchor=a + 's', direction='rtl', glow='#3fb8ff', glow_r=24)
        draw_text(img, (x, base), sub, font('vz7', 44 if fmt == 'h' else 40), '#bfe6ff', anchor=a + 's', direction='rtl')
    else:
        draw_text(img, (x, base - 190), kicker, font('orb7', 30), GOLD, anchor=a + 's', spacing=6, glow='#ff9a2e', glow_r=10)
        draw_text(img, (x, base - 70), title, font('orb9', 96 if fmt == 'h' else 56), '#ffffff', anchor=a + 's', glow='#3fb8ff', glow_r=24)
        draw_text(img, (x, base), sub, font('sg7', 44 if fmt == 'h' else 38), '#bfe6ff', anchor=a + 's')
    save(img, lang, fmt, name)


def end_text(lang, fmt):
    """Tagline + CTA pill for the end card (the logo is animated separately)."""
    W, H = (1920, 1080) if fmt == 'h' else (1080, 1920)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ty = H * (0.70 if fmt == 'h' else 0.66)
    if lang == 'en':
        if fmt == 'h':
            draw_text(img, (W / 2, ty), 'FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE', font('orb7', 46), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=16)
        else:
            draw_text(img, (W / 2, ty - 40), 'FROM A SINGLE IDEA', font('orb7', 54), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=16)
            draw_text(img, (W / 2, ty + 40), 'TO AN ENTIRE UNIVERSE', font('orb7', 54), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=16)
        cta, cf, sub, sf = 'START FREE TODAY', font('orb9', 44), 'Watch ads  ·  Earn credits  ·  Unlock Plus', font('sg5', 34)
    else:
        if fmt == 'h':
            draw_text(img, (W / 2, ty), 'از یک ایده، تا یک جهان کامل', font('vz9', 72), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=16, direction='rtl')
        else:
            draw_text(img, (W / 2, ty), 'از یک ایده، تا یک جهان کامل', font('vz9', 70), '#ffffff', anchor='ms', glow='#3fb8ff', glow_r=16, direction='rtl')
        cta, cf, sub, sf = 'همین امروز رایگان شروع کن', font('vz9', 50), 'تبلیغ ببین، اعتبار بگیر، پلاس را باز کن', font('vz4', 38)
    d = ImageDraw.Draw(img)
    kw = {'direction': 'rtl'} if lang == 'fa' else {}
    tw, th, _ = text_size(d, cta, cf, **kw)
    py = ty + (120 if fmt == 'h' else 170)
    pw, ph = tw + 110, 104
    glow = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).rounded_rectangle([W / 2 - pw / 2, py - ph / 2, W / 2 + pw / 2, py + ph / 2], radius=ph / 2, fill=hex2rgb('#ff9a2e', 190))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(26)))
    d.rounded_rectangle([W / 2 - pw / 2, py - ph / 2, W / 2 + pw / 2, py + ph / 2], radius=ph / 2, fill=hex2rgb('#ffc24a'), outline=hex2rgb('#fff1c9'), width=3)
    d.text((W / 2, py + 2), cta, font=cf, fill=hex2rgb('#1a0f00'), anchor='mm', **kw)
    d.text((W / 2, py + ph / 2 + 70), sub, font=sf, fill=hex2rgb('#cfe9ff'), anchor='mm', **kw)
    save(img, lang, fmt, 'endtext')


CAPS = {
    'en': {
        'plus': ('SINA PLUS', 'UNLOCK THE FULL POWER', 'Game builder · Website builder · 3D characters'),
        'earn': ('FREE TO START', 'WATCH ADS. EARN CREDITS.', 'Spend credits on a 24-hour pass to any Plus world'),
    },
    'fa': {
        'plus': ('سینا پلاس', 'قدرت کامل را باز کن', 'سازندهٔ بازی، سازندهٔ وب‌سایت، کاراکترهای سه‌بعدی'),
        'earn': ('شروع رایگان', 'تبلیغ ببین، اعتبار بگیر', 'با اعتبار، هر دنیای پلاس را ۲۴ ساعت باز کن'),
    },
}

if __name__ == '__main__':
    for lang in ('en', 'fa'):
        for fmt in ('h', 'v'):
            if fmt == 'v':  # sector cards are only used in the vertical cut
                for i in range(6):
                    world_card(lang, fmt, i)
            allinone_card(lang, fmt)
            for k, (a, b, c) in CAPS[lang].items():
                caption_card(lang, fmt, k, a, b, c)
            end_text(lang, fmt)
    print('cards ok')
