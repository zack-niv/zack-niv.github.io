# Ad stands change their picture in the game, but a reflection photo keeps the one that was on when it was taken: a yellow one
# smeared over the floor. Paints saturated, glowing pixels of the photos of one site a plain light grey.  untint.py <site dir>
import glob, gzip, json, sys, time
import numpy as np
d = sys.argv[1].rstrip('/')
for f in sorted(glob.glob(f'{d}/cube*_*.bin')):
    a = np.frombuffer(gzip.decompress(open(f, 'rb').read()), np.uint32).copy()
    e = np.ldexp(1.0, (a >> 27).astype(int) - 24)
    c = np.stack([a & 511, (a >> 9) & 511, (a >> 18) & 511], -1) * e[:, None]
    y = (c[:, 0] > c[:, 2] * 2.6) & (c[:, 1] > c[:, 2] * 2.0) & (c[:, 0] > 0.9)
    v = c[y].mean(-1) * 0.6
    ex = np.clip(np.ceil(np.log2(np.maximum(v, 1e-6) / 511)), -24, 7).astype(int); m = np.clip(np.round(v / np.ldexp(1.0, ex)), 0, 511).astype(np.uint32)
    a[y] = m | m << 9 | m << 18 | (ex + 24).astype(np.uint32) << 27
    if y.any(): open(f, 'wb').write(gzip.compress(a.tobytes(), 9, mtime=0))
    print(f.split('/')[-1], int(y.sum()))
p = f'{d}/bake.json'; j = json.load(open(p)); j['v'] = int(time.time()); json.dump(j, open(p, 'w'), separators=(',', ':'))
