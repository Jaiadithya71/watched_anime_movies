import json, re, os, html
here = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(here,'data.json')))
meta = json.load(open(os.path.join(here,'meta.json')))
xmlp = os.path.join(here, 'repo/watched_anime_list.xml')
if os.path.exists(xmlp):
    xml = open(xmlp).read()
else:
    import urllib.request
    RAW = 'https://raw.githubusercontent.com/Jaiadithya71/watched_anime_movies/main/watched_anime_list.xml'
    xml = urllib.request.urlopen(RAW, timeout=30).read().decode('utf8')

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
CONT=[]
for r in data:
    m=meta.get(str(r.get('mal') or ''),{})
    CONT.append({'i':r['id'],'t':r['cont'],'ser':r['series'],'y':(r.get('air') or '')[:4] or None,
                 'f':r.get('fmt'),'sec':r.get('section'),'mal':r.get('mal'),'syn':r.get('syn') or '',
                 'c':m.get('c') or '', 'col':m.get('col') or ''})
payload={'list':LIST,'cont':CONT,'counts':counts}
tpl=open(os.path.join(here,'site/template.html')).read()
out=tpl.replace('__DATA__', json.dumps(payload,ensure_ascii=False,separators=(',',':')))
open(os.path.join(here,'site/index.html'),'w').write(out)
print('list',len(LIST),'cont',len(CONT),'counts',counts,'bytes',len(out))
