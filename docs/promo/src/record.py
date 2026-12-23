"""Record the SINA cinematic demo with Playwright + CDP screencast.

Usage: python3 record.py <lang> <segment|all>
Each segment writes build/rec/<lang>/<seg>/NNNNN.jpg plus frames.json
(timestamps), then build/rec/<lang>/<seg>.mp4 (30 fps CFR, 1920x1080).
The backend API is mocked in the browser (no server needed); the auth
token is a local placeholder so protected routes render.
"""
import base64, json, os, shutil, subprocess, sys, time
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:4173'
W, H = 1920, 1080
ROOT = os.path.dirname(os.path.abspath(__file__))

now = datetime.now(timezone.utc)
iso = lambda d: (now - timedelta(minutes=d)).isoformat()
MOCK = {
    '/v1/auth/me': {'id': 'demo', 'username': 'Sina Creator', 'email': 'creator@sina.studio'},
    '/v1/credits/balance': {'balance': 240, 'lifetimeEarned': 420, 'lifetimeSpent': 180,
                            'dailyGrant': {'amount': 20, 'cap': 20, 'grantedToday': 20},
                            'ads': {'todayCount': 3, 'dailyCap': 10, 'rewardCredits': 10}, 'enforcement': True},
    '/v1/credits/history': [
        {'id': 't1', 'type': 'ad_reward', 'amount': 10, 'balanceAfter': 240, 'provider': 'adsense-h5', 'createdAt': iso(4)},
        {'id': 't2', 'type': 'ad_reward', 'amount': 10, 'balanceAfter': 230, 'provider': 'adsense-h5', 'createdAt': iso(19)},
        {'id': 't3', 'type': 'spend', 'amount': -30, 'balanceAfter': 220, 'jobType': 'music', 'createdAt': iso(55)},
        {'id': 't4', 'type': 'daily_grant', 'amount': 20, 'balanceAfter': 250, 'createdAt': iso(300)},
        {'id': 't5', 'type': 'signup_bonus', 'amount': 100, 'balanceAfter': 230, 'createdAt': iso(2000)},
    ],
    '/v1/credits/ads/providers': {'providers': [
        {'id': 'adsense-h5', 'region': 'international', 'platforms': ['web'], 'verification': 'server', 'enabled': True},
        {'id': 'tapsell', 'region': 'iran', 'platforms': ['android'], 'verification': 'server', 'enabled': True},
        {'id': 'adivery', 'region': 'iran', 'platforms': ['web', 'android'], 'verification': 'server', 'enabled': True},
    ], 'rewardCredits': 10, 'dailyCap': 10, 'minWatchSeconds': 15},
    '/v1/plans': {'plans': [{'id': 'free', 'features': ['image', 'audio', 'video', 'character'], 'purchasable': False},
                            {'id': 'plus', 'features': ['website_build', 'game_build', 'asset_3d'], 'purchasable': True}],
                  'gatingEnabled': True, 'purchasesAvailable': False,
                  'featurePass': {'enabled': True, 'costCredits': 30, 'hours': 24}},
    '/v1/plans/me': {'plan': 'free', 'entitlements': {'website_build': False, 'game_build': False, 'asset_3d': False},
                     'passes': [], 'gatingEnabled': True},
}


def on_api(route):
    url = route.request.url
    path = url.split('/api', 1)[1].split('?', 1)[0] if '/api' in url else ''
    data = MOCK.get(path, {})
    route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'data': data}))


class Rec:
    def __init__(self, page, out):
        self.page, self.out = page, out
        shutil.rmtree(out, ignore_errors=True)
        os.makedirs(out)
        self.cdp = page.context.new_cdp_session(page)
        self.frames = []
        self.cdp.on('Page.screencastFrame', self._frame)

    def _frame(self, ev):
        n = len(self.frames)
        fn = os.path.join(self.out, f'{n:05d}.jpg')
        with open(fn, 'wb') as f:
            f.write(base64.b64decode(ev['data']))
        self.frames.append((ev['metadata']['timestamp'], fn))
        try:
            self.cdp.send('Page.screencastFrameAck', {'sessionId': ev['sessionId']})
        except Exception:
            pass

    def start(self):
        self.t0 = time.time()
        self.cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 88, 'maxWidth': W, 'maxHeight': H, 'everyNthFrame': 1})

    def stop(self):
        self.t1 = time.time()
        self.cdp.send('Page.stopScreencast')
        json.dump({'t0': self.t0, 't1': self.t1, 'frames': self.frames}, open(os.path.join(self.out, 'frames.json'), 'w'))
        return self.frames


def wait(page, s):
    """Sleep while pumping Playwright events (screencast frames)."""
    end = time.time() + s
    while time.time() < end:
        page.wait_for_timeout(50)


def to_mp4(seg_dir, out_mp4, fps=30):
    meta = json.load(open(os.path.join(seg_dir, 'frames.json')))
    frames = meta['frames']
    if not frames:
        raise SystemExit(f'no frames in {seg_dir}')
    lst = os.path.join(seg_dir, 'list.txt')
    with open(lst, 'w') as f:
        for i, (ts, fn) in enumerate(frames):
            nxt = frames[i + 1][0] if i + 1 < len(frames) else meta['t1']
            d = max(1 / fps, nxt - ts)
            f.write(f"file '{fn}'\nduration {d:.4f}\n")
        f.write(f"file '{frames[-1][1]}'\n")
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst,
                    '-vf', f'scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,fps={fps},format=yuv420p',
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', out_mp4], check=True)
    span = meta['t1'] - frames[0][0]
    print(f'{out_mp4}: {len(frames)} frames over {span:.1f}s (~{len(frames)/max(span,0.01):.1f} fps captured)')


def new_page(p, lang, auth=False):
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
                                '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, locale='fa-IR' if lang == 'fa' else 'en-US')
    init = "Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>8});Object.defineProperty(navigator,'deviceMemory',{get:()=>8});"
    init += f"localStorage.setItem('language','{lang}');"
    if auth:
        init += "localStorage.setItem('authToken','promo-demo-token');"
    ctx.add_init_script(init)
    ctx.route('**/api/**', on_api)
    return b, ctx.new_page()


def seg_intro(p, lang, out):
    """Title sequence -> hero -> keyboard fast travel through the six worlds."""
    b, page = new_page(p, lang)
    r = Rec(page, out)
    page.goto(f'{BASE}/?lang={lang}', wait_until='domcontentloaded')
    r.start()
    wait(page, 8.6)          # full title sequence up to PRESS ANY KEY
    page.keyboard.press('Space')
    wait(page, 4.5)          # hero settles
    page.mouse.move(W * 0.3, H * 0.4)
    for i in range(30):
        page.mouse.move(W * (0.3 + i * 0.012), H * (0.4 + i * 0.004))
        wait(page, 0.05)
    marks = {}
    for k in '123456':
        marks[k] = time.time() - r.t0
        page.keyboard.press(k)
        wait(page, 5.0)
    r.stop()
    json.dump(marks, open(os.path.join(out, 'marks.json'), 'w'))
    b.close()


def seg_app(p, lang, out, path, hold=4.5, scroll=0):
    b, page = new_page(p, lang, auth=True)
    page.goto(f'{BASE}{path}', wait_until='load')
    wait(page, 1.5)
    r = Rec(page, out)
    r.start()
    if scroll:
        wait(page, hold * 0.45)
        for i in range(20):
            page.mouse.wheel(0, scroll / 20)
            wait(page, 0.04)
        wait(page, hold * 0.45)
    else:
        page.mouse.move(W * 0.4, H * 0.5)
        for i in range(40):
            page.mouse.move(W * (0.4 + i * 0.004), H * 0.5)
            wait(page, hold / 40)
    r.stop()
    page.screenshot(path=out + '.png')
    b.close()


SEGMENTS = {
    'intro': lambda p, l, o: seg_intro(p, l, o),
    'lock-game': lambda p, l, o: seg_app(p, l, o, '/studio?type=game'),
    'lock-web': lambda p, l, o: seg_app(p, l, o, '/website-builder'),
    'lock-3d': lambda p, l, o: seg_app(p, l, o, '/studio/asset3d'),
    'plus': lambda p, l, o: seg_app(p, l, o, '/plus', hold=4),
    'earn': lambda p, l, o: seg_app(p, l, o, '/earn-credits', hold=6, scroll=300),
}

if __name__ == '__main__':
    lang, which = sys.argv[1], sys.argv[2]
    names = list(SEGMENTS) if which == 'all' else which.split(',')
    with sync_playwright() as p:
        for n in names:
            out = os.path.join(ROOT, 'build', 'rec', lang, n)
            SEGMENTS[n](p, lang, out)
            to_mp4(out, out + '.mp4')
