"""Cut, loop, normalise and encode the CC0 recordings for the game (public/sfx)."""
import subprocess, numpy as np, json, os, sys
SR = 44100
OUT = '/home/user/Ultimatecab/public/sfx'
os.makedirs(OUT, exist_ok=True)

def load(name, stereo=False):
    ch = 2 if stereo else 1
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'raw/{name}.mp3', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).copy()
    return a.reshape(-1, ch) if stereo else a

def mono(a): return a if a.ndim == 1 else a.mean(axis=1)

def frames_rms(a, hop=0.05):
    m = mono(a); h = int(SR * hop); n = len(m) // h
    return np.sqrt((m[:n * h].reshape(n, h) ** 2).mean(axis=1) + 1e-12), h

def window(a, length, mode='steady', k=1.0):
    """Best window: 'steady' = loud and even; 'loud' = loudest."""
    r, h = frames_rms(a); w = max(1, int(length * SR / h))
    if len(r) <= w: return a
    db = 20 * np.log10(r)
    best, bi = -1e9, 0
    for i in range(0, len(r) - w):
        seg = db[i:i + w]
        score = seg.mean() - (k * seg.std() if mode == 'steady' else 0)
        if score > best: best, bi = score, i
    s = bi * h
    return a[s:s + int(length * SR)]

def trim(a, thr_db=-45, pad=0.01):
    m = np.abs(mono(a)); thr = m.max() * 10 ** (thr_db / 20)
    idx = np.where(m > thr)[0]
    if not len(idx): return a
    s = max(0, idx[0] - int(pad * SR)); e = min(len(a), idx[-1] + int(0.05 * SR))
    return a[s:e]

def fades(a, fi=0.004, fo=0.03):
    a = a.copy(); n = len(a)
    i = min(n // 2, int(fi * SR)); o = min(n // 2, int(fo * SR))
    env = np.ones(n); env[:i] = np.linspace(0, 1, i); env[n - o:] = np.linspace(1, 0, o) ** 2
    return a * (env[:, None] if a.ndim == 2 else env)

def peak_norm(a, db=-1.0):
    p = np.abs(a).max() or 1; return a * (10 ** (db / 20) / p)

def rms_norm(a, db=-18.0):
    r = np.sqrt((mono(a) ** 2).mean()) or 1
    a = a * (10 ** (db / 20) / r)
    p = np.abs(a).max()
    return a * (0.97 / p) if p > 0.97 else a

PAD = 0.1  # s of wrap-around on both sides of a loop (survives mp3 encoder delay)
def make_loop(a, xf=0.25, wrap=True):
    """Seamless loop: crossfade the tail into the head, then wrap PAD seconds round both ends.
    The game plays it with loopStart = PAD, loopEnd = PAD + body."""
    x = int(xf * SR)
    head, tail = a[:x], a[-x:]
    t = np.linspace(0, 1, x)
    fin, fout = np.sqrt(t), np.sqrt(1 - t)
    if a.ndim == 2: fin, fout = fin[:, None], fout[:, None]
    body = a[:-x].copy()
    body[:x] = head * fin + tail * fout
    if not wrap: return body, len(body) / SR
    p = int(PAD * SR)
    return np.concatenate([body[-p:], body, body[:p]]), len(body) / SR

def encode(name, a, kbps=64, stereo=False, rate=SR):
    a = np.clip(a, -1, 1).astype(np.float32)
    ch = 2 if (stereo and a.ndim == 2) else 1
    if ch == 1: a = mono(a).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-',
                    '-ar', str(rate), '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', f'{OUT}/{name}.mp3'], input=a.tobytes(), check=True)

meta = {}
# ONLY=name,name python3 process.py: redo just these files and keep the rest of sampleMeta.json
ONLY = set(filter(None, os.environ.get('ONLY', '').split(',')))
def oneshot(out, src, maxlen=None, kbps=64, db=-1, thr=-45, fo=0.04, seg=None, start=None, rate=SR):
    if ONLY and out not in ONLY: return
    a = load(src)
    if start is not None: a = a[int(start * SR):]
    if seg: a = window(a, seg[0], seg[1])
    a = trim(a, thr)
    if maxlen: a = a[:int(maxlen * SR)]
    a = peak_norm(fades(a, fo=fo), db)
    encode(out, a, kbps, rate=rate); meta[out] = dict(dur=round(len(a) / SR, 3))

def loop(out, src, length=None, mode='steady', kbps=64, db=-18, xf=0.25, stereo=False, whole=False, rate=SR, wrap=True):
    if ONLY and out not in ONLY: return
    a = load(src, stereo)
    if not whole: a = window(a, length + xf, mode)
    else: a = trim(a, -50)
    a = rms_norm(a, db)
    a, body = make_loop(a, xf, wrap)
    encode(out, a, kbps, stereo, rate=rate); meta[out] = dict(loop=True, pad=PAD if wrap else 0, body=round(body, 5))

# ---------------- UI and game events
oneshot('cash', 'cash', 1.4)
oneshot('coin', 'coin', 0.8)
oneshot('bell', 'bell', 1.2)
oneshot('tick', 'tick', 0.25)
oneshot('door', 'door', 0.7)
oneshot('whoosh', 'whoosh', 0.6)
oneshot('splat', 'splat', 0.8)
oneshot('wrong', 'wrong', 0.9)
oneshot('click', 'click', 0.15, fo=0.02)
oneshot('whistle', 'whistle', 1.0)
oneshot('tada', 'tada', 1.9)
oneshot('honk1', 'honk1', 1.0)
oneshot('honk2', 'honk2', 1.0)
# ---------------- vehicle
loop('eng_cab', 'eng_cab', whole=True, xf=0.08, db=-16)
loop('eng_london', 'eng_london', 2.5, xf=0.12, db=-16)
loop('eng_vespa', 'eng_vespa', 2.0, xf=0.12, db=-16)
loop('squeal', 'squeal_c', 3.0, mode='steady', xf=0.25, db=-14)
loop('road', 'road', 4.0, xf=0.4, db=-18)
loop('gravel', 'gravel', whole=True, xf=0.3, db=-18)
loop('scrape', 'scrape', 1.4, mode='loud', xf=0.15, db=-14)
loop('horn', 'horn', 0.9, mode='steady', xf=0.08, db=-14)
oneshot('crash', 'crash', 2.2)
oneshot('clank', 'clank', 0.6)
oneshot('glass', 'glass', 1.6)
oneshot('thud', 'thud', 0.4)
oneshot('bump', 'bump', 0.5)
oneshot('backfire', 'backfire', 0.8)
# ---------------- ambience
loop('amb_street', 'amb_street', 24, xf=1.5, db=-20, kbps=48, rate=32000)
loop('amb_square', 'amb_square', 18, xf=1.5, db=-20, kbps=48, rate=32000)
oneshot('siren', 'siren', 9, seg=(9, 'loud'), kbps=48, fo=1.5, rate=32000)
oneshot('wings', 'wings', 1.6)
oneshot('coo', 'coo', 3.0, seg=(3.0, 'loud'), fo=0.3)
oneshot('jackhammer', 'jackhammer', 4.0, seg=(4.0, 'loud'), fo=0.2)
# ---------------- voices
for v in ['hey', 'yo', 'letsgo', 'thisway', 'whoooo', 'scream', 'ugh', 'dang', 'wedidit', 'nice', 'nooo', 'letsmove', 'alright']:
    oneshot(f'v_{v}', f'v_{v}', 2.0, thr=-40)
oneshot('v_snore', 'v_snore', 3.2, seg=(3.2, 'loud'), fo=0.4)
# ---------------- music
loop('music_menu', 'music_menu', whole=True, xf=0.6, db=-16, stereo=True, kbps=96, wrap=False)
loop('music_drive', 'music_drive', whole=True, xf=0.4, db=-16, stereo=True, kbps=96, wrap=False)

# ---------------- district ambience (M6)
oneshot('gulls', 'gulls', 3.5, seg=(3.5, 'loud'), fo=0.4)
oneshot('shiphorn', 'shiphorn', 3.4, fo=0.6)
loop('amb_birds', 'amb_birds', 10, db=-20)

META = f'{OUT}/../../src/audio/sampleMeta.json'
if ONLY: meta = {**json.load(open(META)), **meta}
json.dump(meta, open(META, 'w'), indent=1)
tot = sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT))
print('files', len(os.listdir(OUT)), 'total KB', tot // 1024)
