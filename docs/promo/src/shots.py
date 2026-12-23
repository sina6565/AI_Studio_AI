"""Static 1920x1080 screenshots of the app surfaces (Plus locks, Plus, Earn credits).
Runs the page on the virtual clock (vtime.js) so entrance animations finish
deterministically and the capture is not starved by continuous effects."""
import base64, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from record import BASE, W, H, on_api
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.abspath(__file__))
PAGES = [('lock-game', '/studio?type=game', 0), ('lock-web', '/website-builder', 0), ('lock-3d', '/studio/asset3d', 0),
         ('plus', '/plus', 0), ('earn', '/earn-credits', 0), ('earn-2', '/earn-credits', 520)]
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for lang in sys.argv[1:]:
        os.makedirs(f'{ROOT}/build/shots/{lang}', exist_ok=True)
        for name, path, y in PAGES:
            ctx = b.new_context(viewport={'width': W, 'height': H}, locale='fa-IR' if lang == 'fa' else 'en-US')
            ctx.add_init_script(path=os.path.join(ROOT, 'vtime.js'))
            ctx.add_init_script(f"localStorage.setItem('language','{lang}');localStorage.setItem('authToken','promo-demo-token');")
            ctx.route('**/api/**', on_api)
            page = ctx.new_page()
            page.goto(f'{BASE}{path}', wait_until='load')
            for i in range(15):            # 3.75 s of virtual time in coarse steps, real network in between
                page.evaluate('__vt.step(250)')
                page.wait_for_timeout(60)
            if y:
                page.evaluate(f'window.scrollTo(0,{y})')
                for i in range(6):
                    page.evaluate('__vt.step(250)')
            cdp = ctx.new_cdp_session(page)
            d = cdp.send('Page.captureScreenshot', {'format': 'png'})
            open(f'{ROOT}/build/shots/{lang}/{name}.png', 'wb').write(base64.b64decode(d['data']))
            print(lang, name, flush=True)
            ctx.close()
    b.close()
