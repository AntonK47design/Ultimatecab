import sys, re, subprocess, html, concurrent.futures as cf
def info(i):
    s = subprocess.run(['curl', '-sL', '-m', '30', f'https://freesound.org/s/{i}/'], capture_output=True, text=True).stdout
    lic = re.search(r'(Creative Commons 0|Attribution NonCommercial|Attribution 4\.0|Attribution 3\.0|Sampling\+)', s)
    desc = re.search(r'<div id="soundDescriptionSection"[^>]*>(.*?)</div>', s, re.S) or re.search(r'<meta name="description" content="([^"]*)"', s)
    d = re.sub(r'<[^>]+>', ' ', desc.group(1)) if desc else ''
    d = ' '.join(html.unescape(d).split())[:260]
    tags = re.findall(r'href="/browse/tags/([^/"]+)/?"', s)[:10]
    t = re.search(r'<title>([^<]*)</title>', s)
    return i, lic.group(1) if lic else '??', html.unescape(t.group(1)).strip()[:70] if t else '', d, ','.join(tags)
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(info, sys.argv[1:]):
        print(f'{r[0]} [{r[1]}] {r[2]}\n    {r[3]}\n    tags: {r[4]}')
