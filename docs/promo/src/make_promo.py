"""Edit the SINA promo: scenes -> concat -> score + VO mix -> final MP4.

python3 make_promo.py <lang> <h|v> [--audio-only]
Inputs: build/vrec/<lang>/* (frame-exact captures), build/shots/<lang>/*.png,
build/cards/<lang>/<fmt>/*.png, build/vo/<lang>-*.wav, repo brand art.
Output: out/sina-promo-<lang>[-vertical].mp4
"""
import json, os, subprocess, sys, wave

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = '/workspace/work/AI_Studio_AI'
BRAND = f'{REPO}/frontend/public/brand'
FPS = 30
lang, fmt = sys.argv[1], sys.argv[2]
W, H = (1920, 1080) if fmt == 'h' else (1080, 1920)
B = os.path.join(ROOT, 'build')
SC = os.path.join(B, 'scenes', lang, fmt)
os.makedirs(SC, exist_ok=True)
os.makedirs(os.path.join(ROOT, 'out'), exist_ok=True)


def vo_len(k):
    w = wave.open(f'{B}/vo/{lang}-{k}.wav')
    return w.getnframes() / w.getframerate()


# ---------------------------------------------------------------- timeline
title_len = 7.6 if lang == 'en' else 8.8
SCENES = [
    # name, kind, duration, source, extra
    ('title', 'frames', title_len, 'title', {'start': 0.0, 'zoom': (1.10, 1.32), 'yb': 0.3, 'vband': True, 'bz': 1.3}),
    ('hero', 'frames', 3.2, 'hero', {'start': 0.2, 'zoom': (1.0, 1.10), 'flash': True, 'yb': 0.75, 'vband': True, 'bz': 1.5}),
] + [
    (f'w{i}', 'frames', 3.1, f'w{i}', {'start': 0.1, 'zoom': (1.07, 1.17), 'flash': True, 'yb': 0.75, 'xb': (0.12 if lang == 'en' else 0.88), 'vcard': f'world{i}'}) for i in range(1, 7)
] + [
    ('allinone', 'still', 3.4, f'{BRAND}/universe/bg-wide.webp', {'zoom': (1.05, 1.18), 'dark': 0.55, 'card': 'allinone', 'flash': True}),
    ('lock1', 'still', 2.4, f'{B}/shots/{lang}/lock-game.png', {'zoom': (1.0, 1.10), 'flash': True, 'yb': 0.0}),
    ('lock2', 'still', 2.4, f'{B}/shots/{lang}/lock-web.png', {'zoom': (1.12, 1.02), 'yb': 0.0}),
    ('lock3', 'still', 2.6, f'{B}/shots/{lang}/lock-3d.png', {'zoom': (1.0, 1.12), 'yb': 0.0}),
    ('earn1', 'still', 3.8, f'{B}/shots/{lang}/earn.png', {'zoom': (1.0, 1.07), 'card': 'earn', 'flash': True, 'band': True, 'yb': 0.0, 'bz': 1.6}),
    ('earn2', 'still', 3.8, f'{B}/shots/{lang}/earn-2.png', {'zoom': (1.07, 1.0), 'card': 'earn', 'cardfade': False, 'band': True, 'yb': 0.0, 'bz': 1.6}),
    ('end', 'end', 9.0, None, {}),
]
t = 0.0
starts = {}
for s in SCENES:
    starts[s[0]] = t
    t += s[2]
TOTAL = round(t, 3)

VO = [('l01', 0.8), ('l02', 4.3)]
for i in range(1, 7):
    VO.append((f'l0{i + 2}', starts[f'w{i}'] + 0.4))
VO += [('l09', starts['allinone'] + 0.3), ('l10', starts['lock1'] + 0.4), ('l11', starts['earn1'] + 0.35),
       ('l12', starts['end'] + (0.7 if lang == 'en' else 0.55))]
VO.append(('l13', VO[-1][1] + vo_len('l12') + (0.45 if lang == 'en' else 0.3)))
HITS = [starts[n] for n in ('hero', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'allinone', 'lock1', 'earn1')]
RISER_END = starts['end']


def check_timeline():
    prev_end = 0
    for k, at in VO:
        if at < prev_end - 0.01:
            raise SystemExit(f'VO overlap at {k}: {at:.2f} < {prev_end:.2f}')
        prev_end = at + vo_len(k)
    if prev_end > TOTAL - 0.8:
        raise SystemExit(f'VO runs past the end: {prev_end:.2f} / {TOTAL}')


def run(cmd, log):
    with open(log, 'w') as f:
        r = subprocess.run(cmd, stderr=f, stdout=f)
    if r.returncode:
        print(open(log).read()[-3000:])
        raise SystemExit(f'ffmpeg failed: {log}')


ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', str(FPS)]
GRADE = 'eq=contrast=1.05:saturation=1.12'


def zoom_expr(z0, z1, d):
    return f'({z0}+({z1}-{z0})*min(t/{d},1))'


def reframe(z0, z1, d, band=False, yb=0.5, xb=0.5, bz=1.18):
    """Base footage (1920x1080 stream) -> W x H with a smooth push. For vertical: full-bleed
    centre crop, or (band=True) the full frame on a blurred, darkened backdrop."""
    z = zoom_expr(z0, z1, d)
    if fmt == 'h':
        return (f"scale=w='2*trunc(1920*{z}/2)':h=-2:eval=frame:flags=bicubic,"
                f"crop=1920:1080:(iw-1920)*{xb}:(ih-1080)*{yb},setsar=1")
    if not band:
        return (f"scale=w=-2:h='2*trunc(1920*{z}/2)':eval=frame:flags=bicubic,"
                f"crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1")
    return (f"split[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=12:2,"
            f"scale=1080:1920,eq=brightness=-0.18[bg];"
            f"[b]scale=w='2*trunc(1080*{z}*{bz}/2)':h=-2:eval=frame:flags=bicubic,"
            f"crop='min(iw,1080)':'min(ih,1920)'[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2-140,setsar=1")


def overlay_card(chain_label, card, d, fade_in=True):
    path = f'{B}/cards/{lang}/{fmt}/{card}.png'
    fade = f',fade=t=in:st=0.15:d=0.35:alpha=1' if fade_in else ''
    return path, f"[1:v]format=rgba{fade},fade=t=out:st={d - 0.25}:d=0.25:alpha=1[cd];[{chain_label}][cd]overlay=0:0"


def scene(s):
    name, kind, d, src, ex = s
    out = f'{SC}/{name}.mp4'
    n = int(round(d * FPS))
    inputs, flt = [], ''
    z0, z1 = ex.get('zoom', (1.0, 1.0))
    band = ex.get('band', False) or (fmt == 'v' and ex.get('vband', False))
    card = ex.get('card') or (ex.get('vcard') if fmt == 'v' else None)
    if kind == 'frames':
        start = int(round(ex.get('start', 0) * FPS))
        inputs = ['-framerate', str(FPS), '-start_number', str(start), '-i', f'{B}/vrec/{lang}/{src}/%05d.jpg']
        flt = f"[0:v]{reframe(z0, z1, d, band, ex.get('yb', 0.5), ex.get('xb', 0.5), ex.get('bz', 1.18))},{GRADE}"
    elif kind == 'still':
        inputs = ['-loop', '1', '-framerate', str(FPS), '-i', src]
        pre = 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,'
        flt = f"[0:v]{pre}{reframe(z0, z1, d, band, ex.get('yb', 0.5), ex.get('xb', 0.5), ex.get('bz', 1.18))},{GRADE}"
        if ex.get('dark'):
            flt += f",eq=brightness=-{ex['dark'] * 0.25}:saturation=1.1,vignette=PI/4"
    elif kind == 'end':
        return end_scene(out, d)
    if ex.get('flash'):
        flt += ',fade=t=in:st=0:d=0.18:color=white'
    flt += f',vignette=PI/5,fade=t=out:st={d - 0.06}:d=0.06'  # 2-frame dip for punchy cuts
    if card:
        path, ov = overlay_card('v0', card, d, ex.get('cardfade', True))
        inputs += ['-loop', '1', '-framerate', str(FPS), '-i', path]
        flt = flt + '[v0];' + ov
    flt += ',format=yuv420p[v]'
    run(['ffmpeg', '-y', '-v', 'error', *inputs, '-filter_complex', flt, '-map', '[v]', '-frames:v', str(n), '-t', f'{d}', *ENC, out],
        f'{SC}/{name}.log')
    return out


def end_scene(out, d):
    """Logo hit: universe backdrop, lockup slams in with a flash, tagline + CTA fade up."""
    bg = f'{BRAND}/universe/bg-wide.webp' if fmt == 'h' else f'{BRAND}/universe/bg-tall.webp'
    logo = f'{BRAND}/sina-lockup.webp'
    lw = 520 if fmt == 'h' else 640
    ly = "(H-h)/2-150" if fmt == 'h' else "(H-h)/2-330"
    z = zoom_expr(1.0, 1.12, d)
    flt = (
        f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
        f"scale=w='2*trunc({W}*{z}/2)':h=-2:eval=frame,crop={W}:{H},eq=brightness=-0.16:saturation=1.15,vignette=PI/4[bg];"
        f"[1:v]format=rgba,fade=t=in:st=0:d=0.12:alpha=1,scale=w='2*trunc({lw}*(1+0.9*exp(-9*t))/2)':h=-2:eval=frame[lg];"
        f"[bg][lg]overlay=x='(W-w)/2':y='{ly}+(1-exp(-9*t))*0':eval=frame[a];"
        f"[2:v]format=rgba,fade=t=in:st=1.1:d=0.6:alpha=1[tx];[a][tx]overlay=0:0,"
        f"fade=t=in:st=0:d=0.25:color=white,fade=t=out:st={d - 1.0}:d=1.0,format=yuv420p[v]")
    run(['ffmpeg', '-y', '-v', 'error', '-loop', '1', '-framerate', str(FPS), '-i', bg, '-loop', '1', '-framerate', str(FPS), '-i', logo,
         '-loop', '1', '-framerate', str(FPS), '-i', f'{B}/cards/{lang}/{fmt}/endtext.png', '-filter_complex', flt, '-map', '[v]',
         '-frames:v', str(int(round(d * FPS))), *ENC, out], f'{SC}/end.log')
    return out


def audio():
    mus = f'{B}/music-{lang}.wav'
    ws, we = starts['w1'], starts['allinone']
    subprocess.run([sys.executable, f'{ROOT}/music.py', mus, str(TOTAL), json.dumps(HITS), str(RISER_END), str(ws), str(we)], check=True)
    ins, parts = ['-i', mus], []
    for j, (k, at) in enumerate(VO):
        ins += ['-i', f'{B}/vo/{lang}-{k}.wav']
        ms = int(at * 1000)
        parts.append(f'[{j + 1}:a]aresample=48000,adelay={ms}|{ms},apad[vo{j}]')
    nvo = len(VO)
    mix = ''.join(f'[vo{j}]' for j in range(nvo))
    flt = ';'.join(parts) + (
        f';{mix}amix=inputs={nvo}:normalize=0:duration=longest,atrim=0:{TOTAL},'
        'highpass=f=90,equalizer=f=3000:t=q:w=1.2:g=3,acompressor=threshold=-20dB:ratio=3:attack=5:release=120,'
        'aecho=0.8:0.6:45|90:0.12|0.06,volume=4.0,pan=stereo|c0=c0|c1=c0,asplit=2[vo][sc];'
        f'[0:a]volume=0.32,atrim=0:{TOTAL}[m];'
        '[m][sc]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=350:makeup=1[md];'
        f'[md][vo]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,'
        f'atrim=0:{TOTAL},afade=t=out:st={TOTAL - 1.2}:d=1.2[a]')
    out = f'{B}/mix-{lang}.wav'
    run(['ffmpeg', '-y', '-v', 'error', *ins, '-filter_complex', flt, '-map', '[a]', '-ar', '48000', '-ac', '2', out], f'{B}/mix-{lang}.log')
    return out


if __name__ == '__main__':
    check_timeline()
    print(json.dumps({'total': TOTAL, 'starts': {k: round(v, 2) for k, v in starts.items()},
                      'vo': [(k, round(a, 2), round(vo_len(k), 2)) for k, a in VO]}), flush=True)
    mix = f'{B}/mix-{lang}.wav'
    if '--audio' in sys.argv or not os.path.exists(mix):
        mix = audio()
        print('audio ok', flush=True)
    if '--audio-only' in sys.argv:
        sys.exit(0)
    only = [a.split('=', 1)[1] for a in sys.argv if a.startswith('--only=')]
    clips = []
    for s in SCENES:
        if '--final' in sys.argv:
            pass
        elif not only or s[0] in only[0].split(','):
            scene(s)
            print('scene', s[0], flush=True)
        clips.append(f'{SC}/{s[0]}.mp4')
    if only:
        sys.exit(0)
    lst = f'{SC}/list.txt'
    open(lst, 'w').write(''.join(f"file '{c}'\n" for c in clips))
    final = f"{ROOT}/out/sina-promo-{lang}{'' if fmt == 'h' else '-vertical'}.mp4"
    vb = '2600k' if fmt == 'h' else '2400k'
    tmp = f'/tmp/promo-{lang}-{fmt}.mp4'
    run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-i', mix,
         '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-maxrate', vb, '-bufsize', '5200k',
         '-pix_fmt', 'yuv420p', '-r', str(FPS), '-profile:v', 'high', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
         '-t', str(TOTAL), '-movflags', '+faststart',
         '-metadata', f"title=SINA AI Studio — promo ({lang})", tmp], f'{SC}/final.log')
    import shutil
    shutil.copyfile(tmp, final)
    os.remove(tmp)
    print('FINAL', final, flush=True)
