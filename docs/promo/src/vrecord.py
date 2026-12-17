"""Frame-exact capture of the cinematic landing on a virtual clock.

python3 vrecord.py <lang>   -> build/vrec/<lang>/<section>/NNNNN.jpg (30 fps)
Sections: title (whole title sequence), hero, w1..w6 (keyboard fast travel 1-6).
The page's JS clock, timers, rAF and CSS animations only advance via
window.__vt.step(), so every captured frame is exactly 1/30 s apart no
matter how slowly this machine renders (software WebGL on 2 vCPU).
"""
import base64, json, os, shutil, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from record import BASE, W, H, on_api

FPS = 30
DT = 1000 / FPS
ROOT = os.path.dirname(os.path.abspath(__file__))
lang = sys.argv[1]
OUT = os.path.join(ROOT, 'build', 'vrec', lang)
# (section, action before, seconds skipped without capture, seconds captured)
PLAN = [('title', None, 0.0, 8.8), ('hero', 'Space', 0.9, 3.6)] + [(f'w{k}', k, 0.25, 3.4) for k in '123456']

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, locale='fa-IR' if lang == 'fa' else 'en-US')
    ctx.add_init_script(path=os.path.join(ROOT, 'vtime.js'))
    ctx.add_init_script("Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>8});"
                        "Object.defineProperty(navigator,'deviceMemory',{get:()=>8});"
                        f"localStorage.setItem('language','{lang}');")
    ctx.route('**/api/**', on_api)
    page = ctx.new_page()
    page.goto(f'{BASE}/?lang={lang}', wait_until='load')
    page.evaluate('document.fonts.ready')
    cdp = ctx.new_cdp_session(page)
    t_start = time.time()
    log = []
    for sec, action, skip, cap in PLAN:
        d = os.path.join(OUT, sec)
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
        if action:
            page.keyboard.press(action)
        for _ in range(int(round(skip * FPS))):
            page.evaluate(f'__vt.step({DT})')
        n = int(round(cap * FPS))
        for i in range(n):
            page.evaluate(f'__vt.step({DT})')
            shot = cdp.send('Page.captureScreenshot', {'format': 'jpeg', 'quality': 90})
            with open(os.path.join(d, f'{i:05d}.jpg'), 'wb') as f:
                f.write(base64.b64decode(shot['data']))
        log.append({'section': sec, 'frames': n, 'elapsed_s': round(time.time() - t_start, 1)})
        print(json.dumps(log[-1]), flush=True)
    json.dump(log, open(os.path.join(OUT, 'log.json'), 'w'), indent=1)
    b.close()
print('DONE', lang, flush=True)
