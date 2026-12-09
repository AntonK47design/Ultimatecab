import sys, re, urllib.parse, subprocess, html, json, concurrent.futures as cf
def search(q, dmax=None, dmin=None, n=8):
    f = 'license:"Creative Commons 0"'
    if dmax or dmin: f += f' duration:[{dmin or 0} TO {dmax or 100000}]'
    url = 'https://freesound.org/search/?' + urllib.parse.urlencode({'q': q, 'f': f, 's': 'Downloads (most first)'})
    s = subprocess.run(['curl', '-s', '-m', '30', url], capture_output=True, text=True).stdout
    out = []
    for m in re.finditer(r'data-sound-id="(\d+)"\s+data-username="([^"]*)".*?data-mp3="([^"]+)".*?data-title="([^"]*)"\s+data-duration="([\d.]+)".*?data-num-downloads="(\d+)"', s, re.S):
        out.append((m[1], html.unescape(m[2]), html.unescape(m[4]), float(m[5]), int(m[6]), m[3]))
    return q, out[:n]
qs = json.loads(sys.argv[1])
with cf.ThreadPoolExecutor(6) as ex:
    for q, res in ex.map(lambda a: search(*a), qs):
        print('##', q)
        for r in res: print(f'  {r[0]:>7} {r[3]:6.1f}s {r[4]:>6}dl  {r[2][:60]}  ({r[1]})')
