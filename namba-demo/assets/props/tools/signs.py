#!/usr/bin/env python3
"""python signs.py <pictures from signs.js> <out dir> [sheet name]: shop names as one distance-field sheet (sharp letters at any distance, plus their glow, from one small grey picture)."""
import glob, gzip, json, struct, sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt
SRC, OUT = sys.argv[1:3]; NAME = (sys.argv + ['signs'])[3]; W, SP = 2048, 9      # sheet width; reach of the distance field in px
def field(p, h):
    a = np.asarray(Image.open(p).convert('L'), float) / 255; y, x = np.where(a > .5); a = a[y.min():y.max() + 1, x.min():x.max() + 1]; k = a.shape[0] / h; q = int(np.ceil(SP * k)); a = np.pad(a, q)
    d = np.where(a > .5, edt(a > .5) - .5, .5 - edt(a <= .5)) / k; w, hh = round(a.shape[1] / k), round(a.shape[0] / k)
    return np.asarray(Image.fromarray(np.clip(.5 + d / SP / 2, 0, 1).astype(np.float32)).resize((w, hh), Image.BOX))
L = json.load(open(f'{SRC}/list.json')); items = []
for e in L:
    for n, h in (('a', 84 if e.get('cat') == 'word' else 42), ('b', 17)):      # words that stand a metre tall on a wall
        f = field(f"{SRC}/{e['k']}{n}.png", h)
        if f.shape[1] > 700 and n == 'a': f = field(f"{SRC}/{e['k']}{n}.png", h * 700 / f.shape[1])
        items.append((e['en'], n, f))
items.sort(key=lambda i: (-i[2].shape[0], -i[2].shape[1])); shelves, rec, H = [], {}, 0
for en, n, f in items:
    h, w = f.shape; s = next((s for s in shelves if s[1] >= h and s[1] <= h * 1.35 + 3 and s[2] + w <= W), None)
    if not s: s = [H, h, 0]; shelves.append(s); H += h
    rec.setdefault(en, {})[n] = [s[2], s[0], w, h]; s[2] += w; rec[en][n].append(f)
H = int(np.ceil(H / 128) * 128); im = np.zeros((H, W), np.float32)
for r in rec.values():
    for n in r: x, y, w, h, f = r[n]; im[y:y + h, x:x + w] = f; r[n] = [x, y, w, h]
im = Image.fromarray((im * 255).astype(np.uint8)); im.save(f'{SRC}/sheet.png')
for nm, k in ((NAME, 1), (NAME + '_s', 2)):
    q = im if k == 1 else im.resize((W // k, H // k), Image.BOX); h = json.dumps({'w': W, 'h': H, 'sp': SP, 'k': k, 'r': rec}, separators=(',', ':'), ensure_ascii=False).encode(); h += b' ' * (-len(h) % 4)
    z = gzip.compress(struct.pack('<I', len(h)) + h + q.tobytes(), 9, mtime=0); open(f'{OUT}/{nm}.bin', 'wb').write(z); print(nm, q.size, len(z))
