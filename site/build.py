import json, re, os, html
here = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(here,'data.json')))
meta = json.load(open(os.path.join(here,'meta.json')))
RAW = 'https://raw.githubusercontent.com/Jaiadithya71/watched_anime_movies/main/'

def repo_file(name):
    """Read a file from the watched_anime_movies repo: a local repo/ copy if present, else GitHub raw."""
    p = os.path.join(here, 'repo', name)
    if os.path.exists(p):
        return open(p).read()
    import urllib.request
    return urllib.request.urlopen(RAW + name, timeout=30).read().decode('utf8')

xml = repo_file('watched_anime_list.xml')
readme = repo_file('README.md')

entries = re.findall(r'<anime>\s*<series_animedb_id>(\d+)</series_animedb_id>\s*<series_title>([\s\S]*?)</series_title>\s*<my_status>([\s\S]*?)</my_status>', xml)
def unesc(s):
    return html.unescape(s.strip())
LIST=[]
counts={'plan':0,'watching':0,'onhold':0,'dropped':0,'completed':0}
KEYMAP={'Plan to Watch':'plan','Watching':'watching','On-Hold':'onhold','Dropped':'dropped','Completed':'completed'}
for mal,title,status in entries:
    st=unesc(status); m=meta.get(mal,{})
    if st in KEYMAP: counts[KEYMAP[st]]+=1
    LIST.append({'i':int(mal),'t':unesc(title),'s':st,'y':m.get('y'),'e':m.get('e'),'f':m.get('f'),
                 'c':m.get('c') or '', 'col':m.get('col') or ''})

# README-only Completed entries: titles in the README's Completed table that have no MyAnimeList id
# (MAL does not list them, so they cannot be in watched_anime_list.xml). They get a string id and no
# MAL id, so nothing links to a MAL page for them.
seen_titles = set(e['t'].strip().lower() for e in LIST)
extra = 0
section = None
for line in readme.split('\n'):
    h = re.match(r'^##\s+(.+?)\s*$', line)
    if h:
        section = re.sub(r'\s*\(\d+\)$', '', h.group(1)).strip()
        continue
    if section != 'Completed':
        continue
    row = re.match(r'^\|\s*\d+\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$', line)
    if not row:
        continue
    title_cell, mal_cell = row.group(1), row.group(2)
    if re.fullmatch(r'\d+', mal_cell):      # normal row, already covered by the XML
        continue
    if title_cell.startswith('['):          # linked row, already covered by the XML
        continue
    title = re.sub(r'\s*\(no MAL(?: page)?\)\s*$', '', title_cell, flags=re.I).strip()
    if not title or title.lower() in seen_titles:
        continue
    seen_titles.add(title.lower())
    extra += 1
    LIST.append({'i':'r%d' % extra, 't':title, 's':'Completed', 'y':None, 'e':None, 'f':None,
                 'c':'', 'col':'', 'mal':None})
counts['completed'] += extra

CONT=[]
for r in data:
    m=meta.get(str(r.get('mal') or ''),{})
    CONT.append({'i':r['id'],'t':r['cont'],'ser':r['series'],'y':(r.get('air') or '')[:4] or None,
                 'f':r.get('fmt'),'sec':r.get('section'),'mal':r.get('mal'),'syn':r.get('syn') or '',
                 'c':m.get('c') or '', 'col':m.get('col') or ''})
payload={'list':LIST,'cont':CONT,'counts':counts}
tpl=open(os.path.join(here,'template.html')).read()
out=tpl.replace('__DATA__', json.dumps(payload,ensure_ascii=False,separators=(',',':')))
open(os.path.join(here,'index.html'),'w').write(out)
print('list',len(LIST),'(readme-only',extra,')','cont',len(CONT),'counts',counts,'bytes',len(out))
