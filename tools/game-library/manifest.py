#!/usr/bin/env python3
"""Build plan/manifest.json and plan/manifest.compact.json from plan/items.json + staged files ($GAMELIB_STAGE)."""
import json, os, hashlib, sys, datetime
STAGE = os.path.abspath(os.environ.get('GAMELIB_STAGE', 'stage'))
REPO = os.environ.get('HF_REPO', '90nili/sina-game-library')
BASE = f'https://huggingface.co/datasets/{REPO}/resolve/main/'
items = json.load(open('plan/items.json'))
packs = json.load(open('plan/packs.json'))
res = {}
import glob
for f in glob.glob('plan/results-*.jsonl') + glob.glob('plan/r2-*.jsonl') + glob.glob('plan/r3-*.jsonl'):
    for l in open(f):
        r = json.loads(l)
        if 'error' not in r: res[r['out'].replace(STAGE + '3/', '').replace(STAGE + '2/', '').replace(STAGE + '/', '')] = r

out, missing = [], []
for it in items:
    p = os.path.join(STAGE, it['file'])
    if not os.path.exists(p):
        missing.append(it['id']); continue
    it['bytes'] = os.path.getsize(p)
    if it['kind'] == 'model' and os.path.exists(p[:-4] + '.meshopt.glb'):
        it['files'] = {'meshopt': it['file'][:-4] + '.meshopt.glb'}
        it['meshoptBytes'] = os.path.getsize(p[:-4] + '.meshopt.glb')
    elif 'files' in it:
        it['bytes'] = sum(os.path.getsize(os.path.join(STAGE, v)) for v in it['files'].values())
    if it.get('preview') and not os.path.exists(os.path.join(STAGE, it['preview'])):
        it.pop('preview')
    r = res.get(it['file'])
    if r and r.get('animations'):
        clips = r['animations']
        it['clips'] = clips
        # keep only canonical actions whose clip really exists
        if 'animations' in it:
            low = {c.lower(): c for c in clips}
            it['animations'] = {k: low[v.lower()] for k, v in it['animations'].items() if v.lower() in low}
    it.pop('addHitClip', None)
    out.append(it)

used = sorted({i['pack'] for i in out})
GENERIC = {'kenney', '2d', '3d'}
for pid in used:
    its = [i for i in out if i['pack'] == pid]
    common = set(its[0]['tags'])
    for i in its[1:]: common &= set(i['tags'])
    common -= {its[0]['category']} if len({i['category'] for i in its}) == 1 else set()
    packs[pid]['tags'] = sorted(common | ({'kenney'} if pid.startswith('kenney-') else set()))
    for i in its:
        i['tags'] = [t for t in i['tags'] if t not in common and t not in GENERIC and t != i['category']]
        if i.get('preview') == i['file']: i.pop('preview')
        if not i['tags']: i.pop('tags')
manifest = {
    'schema': 'sina-game-library/v1',
    'name': 'SINA Game Library',
    'version': datetime.date.today().isoformat(),
    'baseUrl': BASE,
    'hfRepo': REPO,
    'licencePolicy': 'Commercially usable only: CC0-1.0; fonts may also be SIL OFL-1.1.',
    'budget': {'maxModelBytes': 5 * 1024 * 1024, 'maxFileBytes': 8 * 1024 * 1024, 'maxTotalBytes': 1024 * 1024 * 1024},
    'packs': {k: packs[k] for k in used},
    'items': out,
}
json.dump(manifest, open('plan/manifest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter, defaultdict
size = defaultdict(int)
for i in out: size[i['category']] += i['bytes']
print('items', len(out), 'missing', len(missing), missing[:5])
for c, n in Counter(i['category'] for i in out).most_common(): print(f'{c:12s} {n:5d} {size[c]/1e6:8.1f} MB')
print('total MB', sum(size.values()) / 1e6, 'manifest KB', os.path.getsize('plan/manifest.json') // 1024)

# ---- compact form for the git repo: items grouped into collections sharing pack/category/kind/subcategory/dirs
import re, posixpath
def stem(p): return posixpath.splitext(posixpath.basename(p))[0]
colls = {}
for i in out:
    fdir = posixpath.dirname(i['file']) + '/'
    pdir = (posixpath.dirname(i['preview']) + '/') if i.get('preview') else None
    key = (i['pack'], i['category'], i['kind'], i['subcategory'], fdir, pdir, i.get('format'))
    colls.setdefault(key, []).append(i)
collections_ = []
for (pack_, cat, kind, sub, fdir, pdir, fmt), its in colls.items():
    prefix = os.path.commonprefix([i['id'] for i in its])
    if len(its) == 1: prefix = ''
    prefix = prefix[:prefix.rfind('-') + 1] if '-' in prefix else ''
    c = {'pack': pack_, 'category': cat, 'kind': kind, 'subcategory': sub, 'dir': fdir, 'format': fmt}
    if pdir: c['previewDir'] = pdir
    if prefix: c['idPrefix'] = prefix
    recs = []
    for i in its:
        r = {'i': i['id'][len(prefix):], 'f': posixpath.basename(i['file']), 'b': i['bytes']}
        if i['name'] != r['i'].replace('-', ' '): r['n'] = i['name']
        if i.get('tags'): r['t'] = i['tags']
        if i.get('preview'):
            pb = posixpath.basename(i['preview'])
            if pb != stem(i['file']) + '.webp': r['pv'] = pb
        for k, v in i.items():
            if k not in ('id', 'name', 'kind', 'category', 'subcategory', 'pack', 'file', 'format', 'tags', 'preview', 'bytes'):
                r[k] = v
        recs.append(r)
    c['items'] = recs
    collections_.append(c)
compact = {k: v for k, v in manifest.items() if k != 'items'}
compact['itemCount'] = len(out)
compact['totalBytes'] = sum(i['bytes'] for i in out)
compact['collections'] = collections_
json.dump(compact, open('plan/manifest.compact.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('compact KB', os.path.getsize('plan/manifest.compact.json') // 1024, 'collections', len(collections_))
