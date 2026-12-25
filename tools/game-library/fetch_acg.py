"""Download top ambientCG (CC0) 1K-JPG materials into src/acg."""
import json,os,urllib.request,urllib.parse,zipfile,io,concurrent.futures as cf
UA={'User-Agent':'sina-game-library/1.0'}
qs=['Bricks','Wood','Metal','Tiles','Ground','Fabric','Concrete','Rock','Grass','Planks','Asphalt','Leather','Marble','PavingStones','Snow','Gravel','Lava','Plastic','WoodFloor','Rust','Sand','Carpet']
sel={}
for q in qs:
    u='https://ambientcg.com/api/v2/full_json?'+urllib.parse.urlencode({'type':'Material','sort':'Downloads','limit':3,'include':'downloadData,tagData,displayData','category':q})
    d=json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60))
    for a in d['foundAssets']:
        if a['assetId'] in sel: continue
        dl=[x for x in a['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads'] if x['attribute']=='1K-JPG']
        if dl: sel[a['assetId']]={'tags':a.get('tags',[]),'cat':q,'name':a.get('displayName'),'link':dl[0]['downloadLink'],'preview':a.get('previewImage',{}).get('512-PNG') or a.get('previewImage',{}).get('256-PNG'),'size':dl[0]['size']}; break
print(len(sel))
def get(k):
    out=f'src/acg/{k}'
    if os.path.isdir(out): return k
    data=urllib.request.urlopen(urllib.request.Request(sel[k]['link'],headers=UA),timeout=100).read()
    zipfile.ZipFile(io.BytesIO(data)).extractall(out); return k
with cf.ThreadPoolExecutor(8) as ex: print(list(ex.map(get,sel)))
json.dump(sel,open('acg_selection.json','w'),indent=1)
