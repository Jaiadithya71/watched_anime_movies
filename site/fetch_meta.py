import json, re, time, urllib.request, sys
xml = open('/tmp/verify/watched_anime_list.xml').read()
ids = [m for m in re.findall(r'<series_animedb_id>(\d+)</series_animedb_id>', xml)]
data = json.load(open('/workspace/anime/data.json'))
cids = [str(r['mal']) for r in data if r.get('mal')]
allids = list(dict.fromkeys(ids + cids))
print('total ids', len(allids))
out = {}
Q = """query($ids:[Int],$p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage}media(idMal_in:$ids,type:ANIME){
 idMal title{romaji english} seasonYear episodes format coverImage{extraLarge color} description(asHtml:false)}}}"""
def post(body):
    req = urllib.request.Request('https://graphql.anilist.co', data=json.dumps(body).encode(),
        headers={'Content-Type':'application/json','Accept':'application/json','User-Agent':'sequel-feed/1.0'})
    for a in range(4):
        try:
            return json.loads(urllib.request.urlopen(req, timeout=30).read())
        except urllib.error.HTTPError as e:
            if e.code in (429,500,502,503):
                time.sleep(5*(a+1)); continue
            print('http', e.code, e.read()[:200]); return {}
        except Exception as ex:
            time.sleep(4)
    return {}
for i in range(0, len(allids), 50):
    chunk = [int(x) for x in allids[i:i+50]]
    got = {}
    for page in (1,2):
        d = post({'query': Q, 'variables': {'ids': chunk, 'p': page}})
        med = (((d.get('data') or {}).get('Page') or {}).get('media') or [])
        for m in med:
            if m.get('idMal'):
                got[str(m['idMal'])] = m
        has = (((d.get('data') or {}).get('Page') or {}).get('pageInfo') or {}).get('hasNextPage')
        if not has: break
        time.sleep(0.4)
    for k, m in got.items():
        ci = m.get('coverImage') or {}
        out[k] = {'y': m.get('seasonYear'), 'e': m.get('episodes'), 'f': m.get('format'),
                  'c': ci.get('extraLarge') or ci.get('large'), 'col': ci.get('color'),
                  't': ((m.get('title') or {}).get('english') or (m.get('title') or {}).get('romaji')),
                  'd': (m.get('description') or '')[:600]}
    print('chunk', i, 'got', len(got), 'cum', len(out), flush=True)
    time.sleep(0.5)
json.dump(out, open('/workspace/anime/meta.json','w'), ensure_ascii=False)
print('saved', len(out), 'missing', len([x for x in allids if x not in out]))
