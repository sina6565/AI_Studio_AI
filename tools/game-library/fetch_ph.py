"""Pick and download Poly Haven (CC0) HDRIs, textures and models into src/ph. Caches the asset lists in $GAMELIB_PH_META."""
import json,os,urllib.request,concurrent.futures as cf
PH_META=os.environ.get('GAMELIB_PH_META','src/ph'); os.makedirs(PH_META,exist_ok=True)
def meta(t,kind):
    p=os.path.join(PH_META,f'ph_{t}.json')
    if not os.path.exists(p):
        req=urllib.request.Request('https://api.polyhaven.com/assets?t='+kind,headers={'User-Agent':'sina-game-library/1.0'})
        open(p,'wb').write(urllib.request.urlopen(req,timeout=60).read())
    return json.load(open(p))
H=meta('h','hdris');T=meta('t','textures');M=meta('m','models')
def top(d,n,filt=lambda k,v:True):
    return [k for k,v in sorted(d.items(),key=lambda kv:-kv[1].get('download_count',0)) if filt(k,v)][:n]
hdris=top(H,24)
textures=top(T,36)
# models: props/furniture/nature, avoid heavy polycount
models=top(M,60,lambda k,v: v.get('polycount',10**9)<=60000)
sel={'hdris':hdris,'textures':textures,'models':models}
json.dump(sel,open('ph_selection.json','w'),indent=1)
def get(url,out):
    if os.path.exists(out) and os.path.getsize(out)>0: return
    os.makedirs(os.path.dirname(out),exist_ok=True)
    req=urllib.request.Request(url,headers={'User-Agent':'sina-game-library/1.0'})
    with urllib.request.urlopen(req,timeout=90) as r, open(out,'wb') as f: f.write(r.read())
def files(a): 
    req=urllib.request.Request('https://api.polyhaven.com/files/'+a,headers={'User-Agent':'sina-game-library/1.0'})
    return json.load(urllib.request.urlopen(req,timeout=60))
jobs=[]
for a in hdris:
    f=files(a); jobs.append((f['hdri']['1k']['hdr']['url'],f'src/ph/hdri/{a}_1k.hdr'))
    if a in hdris[:6]: jobs.append((f['hdri']['2k']['hdr']['url'],f'src/ph/hdri/{a}_2k.hdr'))
for a in textures:
    f=files(a)
    for mp in ['Diffuse','nor_gl','Rough','AO','arm','Displacement']:
        if mp in f and '1k' in f[mp]:
            fmt='jpg' if 'jpg' in f[mp]['1k'] else ('png' if 'png' in f[mp]['1k'] else None)
            if fmt: jobs.append((f[mp]['1k'][fmt]['url'],f'src/ph/tex/{a}/{a}_{mp}_1k.{fmt}'))
for a in models:
    f=files(a); g=f['gltf']['1k']['gltf']
    jobs.append((g['url'],f'src/ph/models/{a}/{a}.gltf'))
    for rel,info in g['include'].items(): jobs.append((info['url'],f'src/ph/models/{a}/{rel}'))
print(len(jobs))
with cf.ThreadPoolExecutor(12) as ex:
    errs=[e for e in ex.map(lambda j: (lambda: (get(*j),None)[1])() if True else None, jobs)]
print('done')
