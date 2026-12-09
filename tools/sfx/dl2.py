import re, html, subprocess, json, os, time
picks=[l.split() for l in open('picks.txt') if l.strip()]
cred = json.load(open('credits2.json')) if os.path.exists('credits2.json') else {}
for name, sid in picks:
    if name in cred and os.path.exists(f'raw/{name}.mp3'): continue
    for attempt in range(4):
        s = subprocess.run(['curl','-sL','-m','30',f'https://freesound.org/s/{sid}/'],capture_output=True,text=True).stdout
        m = re.search(rf'(https://cdn\.freesound\.org/previews/\d+/{sid}_\d+-lq\.mp3)', s)
        t = re.search(r'<title>Freesound - (.*?) by ([^<]*)</title>', s)
        if m and t: break
        time.sleep(3 + attempt * 3)
    else:
        print('FAIL', name, sid); continue
    url = m.group(1).replace('-lq.mp3','-hq.mp3')
    if not os.path.exists(f'raw/{name}.mp3'):
        r = subprocess.run(['curl','-sL','-m','180','-o',f'raw/{name}.mp3','-w','%{http_code}',url],capture_output=True,text=True).stdout
        print(r, name)
    page = re.search(r'<link rel="canonical" href="([^"]+)"', s)
    lic = 'CC0' if 'Creative Commons 0' in s else '??'
    cred[name] = dict(id=sid, title=html.unescape(t.group(1)), author=html.unescape(t.group(2)).strip(), url=page.group(1) if page else f'https://freesound.org/s/{sid}/', license=lic)
    json.dump(cred, open('credits2.json','w'), indent=1)
    time.sleep(0.5)
print(len(cred), 'credited;', [k for k,v in cred.items() if v['license']!='CC0'])
