import json, os, urllib.request, time, sys
TOK = os.environ.get('VERCEL_TOKEN') or open('/tmp/vtoken').read().strip()
TEAM = 'team_oifS74iu1KbkI2yCzZ9uQtlA'
NAME = 'anime-sequel-feed'
here = '/workspace/anime/site'
files = []
for rel in ['index.html','api/ticks.js','api/format.js','api/rows.js']:
    files.append({'file': rel, 'data': open(os.path.join(here, rel)).read(), 'encoding': 'utf-8'})
body = json.dumps({'name': NAME, 'files': files, 'target': 'production', 'projectSettings': {'framework': None}}).encode()
req = urllib.request.Request('https://api.vercel.com/v13/deployments?teamId=' + TEAM, data=body, method='POST',
    headers={'Authorization': 'Bearer ' + TOK, 'Content-Type': 'application/json'})
try:
    d = json.loads(urllib.request.urlopen(req, timeout=90).read())
except urllib.error.HTTPError as e:
    print('HTTP', e.code, e.read()[:600].decode('utf8','ignore')); sys.exit(1)
print(json.dumps({k: d.get(k) for k in ('id','url','alias','readyState','name')}, indent=1))
dep = d['id']
for i in range(40):
    time.sleep(5)
    r = json.loads(urllib.request.urlopen(urllib.request.Request('https://api.vercel.com/v13/deployments/' + dep + '?teamId=' + TEAM,
        headers={'Authorization': 'Bearer ' + TOK}), timeout=60).read())
    st = r.get('readyState')
    print(i, st, r.get('alias'), flush=True)
    if st in ('READY','ERROR','CANCELED'): break
