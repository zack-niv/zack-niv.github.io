#!/usr/bin/env python3
"""python -I surf.py <folder with Poly Haven textures> <out dir>: the wall, floor and furniture surfaces of the restaurant floor as one texture array.
Every layer is made neutral (each colour channel divided by its mean, mean = .42 linear): the game's vertex colour is then the true average colour of the surface, whatever photo lies under it. Alpha: roughness.
Layout: 'NBTA', u32 width, height, mips, kind (0 bc7, 1 astc 6x6), layers, then the mips, largest first, each with all its layers. Order of the layers and the metres one picture covers: SURF in js/world/env/dinekit.js"""
import gzip, os, struct, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import gputex
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True); N = 512
rng = np.random.default_rng(3)
def photo(n, crop=1., rep=1, turn=False, sat=1., con=1., ao=1.):
    d = f'{SRC}/{n}/'; im = [Image.open(d + k + '.jpg').convert(m) for k, m in (('Diffuse', 'RGB'), ('Rough', 'L'), ('AO', 'L'))]; s = im[0].size[0]; q = int(s * crop); r = []
    for i in im:
        i = i.crop((0, 0, q, q)).resize((N // rep, N // rep), Image.LANCZOS)
        if turn: i = i.transpose(Image.ROTATE_90)
        r.append(np.tile(np.asarray(i, float) / 255, (rep, rep, 1) if i.mode == 'RGB' else (rep, rep)))
    c = r[0] ** 2.2 * (r[2][..., None] ** ao); c = c / c.mean((0, 1)); g = c.mean(2, keepdims=True); c = g + (c - g) * sat; c = 1 + (c - 1) * con; return np.dstack([np.clip(c, .02, 2.38) * .42, r[1]])
def noise(m0, o):
    a = np.zeros((N, N))
    for k in range(o):
        m = m0 * 2 ** k; q = rng.random((m, m)).astype(np.float32); q = np.pad(q, 2, mode='wrap'); s = N / m; a += np.asarray(Image.fromarray(q).resize((int(N + 4 * s), int(N + 4 * s)), Image.BICUBIC))[int(2 * s):int(2 * s) + N, int(2 * s):int(2 * s) + N] / 2 ** k
    return (a - a.mean()) / a.std()
def washi():      # paper: clouds of pulp and long fibres, a little see-through
    from PIL import ImageDraw, ImageFilter
    a = np.zeros((N, N))
    for w, n, v in ((1, 900, 90), (2, 130, 120)):
        im = Image.new('L', (N * 3, N * 3), 0); d = ImageDraw.Draw(im)
        for _ in range(n):
            x, y, t, b = rng.random() * N, rng.random() * N, rng.random() * 6.28, (rng.random() - .5) * .25; p = []
            for k in range(14): p.append((x, y)); x += np.cos(t) * 5; y += np.sin(t) * 5; t += b + (rng.random() - .5) * .3
            for ox in range(3):
                for oy in range(3): d.line([(q[0] + ox * N, q[1] + oy * N) for q in p], fill=int(v * (.5 + rng.random())), width=w)
        a = np.maximum(a, np.asarray(im.filter(ImageFilter.GaussianBlur(.7)).crop((N, N, 2 * N, 2 * N)), float) / 255)
    c = 1 + .05 * noise(4, 4) + a * .32 - .05; c = c / c.mean() * .42; return np.dstack([c, c, c * (1 - .03 * noise(6, 2).clip(-2, 2)), np.full((N, N), .85)])
def plank(c, n):      # one veneer photo cut into boards: each board its own piece of the photo and its own tone, a dark joint between them
    o = c.copy(); w = N // n
    for i in range(n):
        q = np.roll(c, (int(rng.integers(N)), int(rng.integers(N))), (0, 1))[i * w:(i + 1) * w]; o[i * w:(i + 1) * w, :, :3] = q[..., :3] * (.86 + .28 * rng.random()); o[i * w:(i + 1) * w, :, 3] = q[..., 3]
        o[i * w, :, :3] *= .35; o[i * w + 1, :, :3] *= .75; o[(i + 1) * w - 1, :, :3] *= .8
    return o
L = [photo('hinoki_planks', sat=.9, con=.8), photo('japanese_cedar_planks', sat=.12, con=.85), photo('smoked_walnut_veneer', con=1.05), photo('white_oak_veneer', con=1.1),
     photo('clay_plaster', con=.75, ao=.7), photo('granite_tile', con=.95), photo('rough_linen', rep=3, con=.9), photo('tatami_mat_borderless', con=.9), photo('rectangular_facade_tiles', con=.9), photo('stone_tile_wall', con=1.),
     washi(), plank(photo('smoked_walnut_veneer', con=.9), 4)]
print(len(L), "layers"); im = [Image.fromarray((np.clip(np.dstack([l[..., :3] ** (1 / 2.2), l[..., 3]]), 0, 1) * 255 + .5).astype(np.uint8), "RGBA").resize((N, N), Image.LANCZOS) for l in L]
sh = Image.new('RGB', (N * 4, N * 3)); [sh.paste(i.convert('RGB'), (k % 4 * N, k // 4 * N)) for k, i in enumerate(im)]; sh.save(f'{SRC}/surf.jpg')
for kind, size, enc in (('bc7', 512, lambda m: gputex.bc7(m)), ('astc', 384, lambda m: gputex.astc(m, True))):
    M = [enc(gputex.mips(i if size == N else i.resize((size, size), Image.LANCZOS), True)) for i in im]; raw = b'NBTA' + struct.pack('<5I', size, size, len(M[0]), 0 if kind == 'bc7' else 1, len(M)) + b''.join(b''.join(l[k] for l in M) for k in range(len(M[0])))
    z = gzip.compress(raw, 9, mtime=0); open(f'{OUT}/surf.{kind}.bin', 'wb').write(z); print(kind, 'gpu', len(raw), 'file', len(z))
