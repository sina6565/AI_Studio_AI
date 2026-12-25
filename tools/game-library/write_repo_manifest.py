"""Write plan/manifest.compact.json as backend/src/gameLibrary/manifest.json (one item per line, diff-friendly).
Usage: python3 write_repo_manifest.py <repo>/backend/src/gameLibrary/manifest.json"""
import json,sys
c=json.load(open('plan/manifest.compact.json'))
out=sys.argv[1]
head={k:v for k,v in c.items() if k not in('collections','packs')}
lines=['{']
for k,v in head.items(): lines.append(f'  {json.dumps(k)}: {json.dumps(v,ensure_ascii=False)},')
lines.append('  "packs": {')
pk=list(c['packs'].items())
for n,(k,v) in enumerate(pk): lines.append(f'    {json.dumps(k)}: {json.dumps(v,ensure_ascii=False)}'+(',' if n<len(pk)-1 else ''))
lines.append('  },')
lines.append('  "collections": [')
for n,col in enumerate(c['collections']):
    meta={k:v for k,v in col.items() if k!='items'}
    lines.append('    {'+json.dumps(meta,ensure_ascii=False)[1:-1]+', "items": [')
    for m,it in enumerate(col['items']): lines.append('      '+json.dumps(it,ensure_ascii=False)+(',' if m<len(col['items'])-1 else ''))
    lines.append('    ]}'+(',' if n<len(c['collections'])-1 else ''))
lines.append('  ]'); lines.append('}')
open(out,'w').write('\n'.join(lines)+'\n')
json.load(open(out)); print('ok', len(open(out).read())//1024,'KB')
