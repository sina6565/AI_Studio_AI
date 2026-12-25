"""Read OpenGameArt pages listed in a saved search HTML (argv[1]); write file/licence records to argv[2].
Only CC0 entries are used by plan.py."""
import re,json,os,urllib.request,html,concurrent.futures as cf,sys
UA={'User-Agent':'Mozilla/5.0 sina-game-library'}
src=sys.argv[1]; outj=sys.argv[2]
slugs=[s for s in dict.fromkeys(re.findall(r'href="/content/([^"]+)"',open(src).read())) if s!='faq']
def page(s):
    t=urllib.request.urlopen(urllib.request.Request('https://opengameart.org/content/'+s,headers=UA),timeout=60).read().decode('utf8','ignore')
    lic=re.findall(r"class='license-name'>([^<]+)</div>",t)
    title=html.unescape(re.search(r'<title>([^<|]+)',t).group(1)).strip()
    author=re.findall(r'field-name-author-submitter.*?<a href="/users/[^"]+">([^<]+)</a>',t,re.S)
    sec=t.split('field-name-field-art-files',1)[-1].split('</ul>',1)[0] if 'field-name-field-art-files' in t else ''
    files=[dict(url=u,type=ty,length=int(l)) for u,ty,l in re.findall(r'<a href="(https://opengameart.org/sites/default/files/[^"]+)" type="([^";]+); length=(\d+)"',sec)]
    tags=re.findall(r'field_art_tags_tid=[^"]*"[^>]*>([^<]+)</a>',t)
    attr=re.findall(r'field-name-field-art-attribution.*?field-item even">(.*?)</div>',t,re.S)
    return dict(slug=s,title=title,licenses=lic,author=html.unescape(author[0]) if author else None,files=files,tags=tags,attribution=html.unescape(re.sub('<[^>]+>','',attr[0])) if attr else None)
with cf.ThreadPoolExecutor(8) as ex: res=list(ex.map(page,slugs))
json.dump(res,open(outj,'w'),indent=1)
for r in res: print(r['slug'],r['licenses'],r['author'],[(os.path.basename(f['url']),f['length']//1024) for f in r['files']][:3])
