"""Write README.md (dataset card) + manifest.full.json into $GAMELIB_STAGE and drop orphan files."""
import json,os
STAGE=os.path.abspath(os.environ.get('GAMELIB_STAGE','stage'))
m=json.load(open('plan/manifest.json'))
lines=['---','license: cc0-1.0','pretty_name: SINA Game Library','tags:','- game-assets','- 3d','- glb','- cc0','- sound-effects','- textures','- hdri','---','',
'# SINA Game Library','',
'Commercially usable game-building assets for **SINA AI STUDIO** (github.com/sina6565/AI_Studio_AI): rigged and animated characters, props, environment/room kits, vehicles, PBR textures, HDRIs, 2D sprites/UI, sound effects, music loops and fonts.','',
f"{len(m['items'])} items, {sum(i['bytes'] for i in m['items'])/1e6:.0f} MB (plain files).",'',
'* Every item records its source URL and licence in `manifest.full.json` (fields `licence`, `licenceUrl`, `source`, `author`).',
'* Licences: **CC0-1.0** for everything except the Vazirmatn font (**SIL OFL-1.1**: free for commercial use and embedding; not to be sold on its own; see `fonts/vazirmatn/OFL.txt`). CC0 needs no attribution; crediting Kenney, Poly Haven, ambientCG, Quaternius/Tomás Laulhé and the OpenGameArt authors is appreciated.',
'* Models: every `*.glb` is a plain, engine-agnostic GLB (no geometry compression, so it imports in Godot 4, Blender, Unity, three.js). Where it saves at least 25 %, a `*.meshopt.glb` sibling (EXT_meshopt_compression) is provided for web runtimes: three.js `GLTFLoader` + `MeshoptDecoder`.',
'* Characters: a short `hit`/`Hit` recoil clip was generated for every rig from its own idle pose. Kenney Animated Characters are delivered as one GLB per skin with all clips merged.','',
'## Packs','','| Pack | Licence | Source | Author |','|---|---|---|---|']
for p in m['packs'].values(): lines.append(f"| {p['name']} | {p['licence']} | {p['source']} | {p['author']} |")
open(os.path.join(STAGE,'README.md'),'w').write('\n'.join(lines)+'\n')
items=[]
for i in m['items']:
    p=m['packs'][i['pack']]
    e=dict(i); e['tags']=sorted(set(i.get('tags',[]))|set(p.get('tags',[])))
    e['licence']=p['licence']; e['licenceUrl']=p['licenceUrl']; e.setdefault('source',p['source']); e.setdefault('author',p['author'])
    e['url']=m['baseUrl']+i['file']
    if i.get('files'): e['fileUrls']={k:m['baseUrl']+v for k,v in i['files'].items()}
    if i.get('preview'): e['previewUrl']=m['baseUrl']+i['preview']
    items.append(e)
full={k:v for k,v in m.items() if k!='items'}; full['items']=items
json.dump(full,open(os.path.join(STAGE,'manifest.full.json'),'w'),ensure_ascii=False)
ref={'README.md','manifest.full.json','fonts/vazirmatn/OFL.txt'}
for i in m['items']:
    ref.add(i['file']); ref|=set(i.get('files',{}).values())
    if i.get('preview'): ref.add(i['preview'])
allf=set()
for d,_,fs in os.walk(STAGE):
    for f in fs: allf.add(os.path.relpath(os.path.join(d,f),STAGE))
orph=allf-ref; miss=ref-allf
for o in orph: os.remove(os.path.join(STAGE,o))
print('files',len(allf-orph),'orphans removed',len(orph),'missing',len(miss))
