#!/usr/bin/env python3
"""The restaurant floor's own set: dishes, tempura, pots, printed menus. Three steps:
  python pack_dine.py cook <work dir>                       every dish photographed (dishes.py), a picture and a height map each
  node menu.js <work dir>/dish <work dir>/menu              the printed menus
  python -I pack_dine.py pack <work dir> <Poly Haven models> <out dir>"""
import os, sys, glob
from concurrent.futures import ProcessPoolExecutor
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); STEP, WORK = sys.argv[1:3]
import dishes, food
from PIL import Image
BIG = {'tempura': 384, 'tendon': 256, 'nigiri': 256, 'sashimi': 256}
to8 = lambda c: (np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)
def one(k):
    n = 384; R, form, out, im, y, a = dishes.cook(k, n, 3, 56)
    for _ in range(12):      # the picture runs on past the rim, so that no background shows in the small mips
        m = a > .5; q = np.where(m[..., None], im, 0); s = sum(np.roll(q, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)); w = sum(np.roll(m, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)); g = ~m & (w > 0); im[g] = s[g] / w[g][:, None]; a = np.where(g, 1, a)
    os.makedirs(f'{WORK}/dish', exist_ok=True); Image.fromarray(to8(im)).save(f'{WORK}/dish/{k}.png'); np.savez_compressed(f'{WORK}/dish/{k}.npz', y=y.astype(np.float32), R=R, out=out); return k
if STEP == 'cook':
    if __name__ == '__main__':
        with ProcessPoolExecutor(3) as ex: [print(k, flush=True) for k in ex.map(one, sys.argv[3:] or list(dishes.MENU))]
    sys.exit()
SRC, OUT = sys.argv[3:5]; argv = sys.argv; sys.argv = ['pack', SRC, OUT]
exec(open(HERE + '/pack.py').read().split('# --- shoes: one geometry')[0].replace('os.path.abspath(__file__)', repr(HERE + '/pack.py')))
AW, AH = 2048, 1024; COL = Image.new('RGB', (AW, AH), (120, 100, 80)); sky = np.zeros(AW, int); rects = {}
def tile(im, w, h, name=None):
    """skyline packing; returns (u0, v0, du, dv), 2 px inside the edge"""
    global sky; best = min((sky[x:x + w].max(), x) for x in range(0, AW - w + 1, 8)); y, x = best; assert y + h <= AH, 'atlas full'
    sky[x:x + w] = y + h; COL.paste(im.convert('RGB').resize((w, h), Image.LANCZOS), (x, int(y))); r = ((x + 2) / AW, (y + 2) / AH, (w - 4) / AW, (h - 4) / AH)
    if name: rects[name] = [round(v, 5) for v in r]
    return r
def put(name, P, N, U, I, r, lods, err=(.02, .08, .3)):
    lo, hi = P.min(0), P.max(0); P = P - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]); U = np.clip(U, 0, 1) * [r[2], r[3]] + [r[0], r[1]]
    props[name] = [lod(P, N, U, I, t, e) for t, e in zip(lods, err)]; print(f'{name:12} size {np.round(hi - lo, 3)}', [len(l[3]) // 3 for l in props[name]])
def norm(P, I): n = np.zeros_like(P); F = P[I.reshape(-1, 3)]; f = np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]); [np.add.at(n, I.reshape(-1, 3)[:, k], f) for k in range(3)]; return food.unit(n)
sw = {k: tile(Image.fromarray(np.full((16, 16, 3), to8(c), np.uint8)), 16, 16) for k, c in dishes.GL.items()}
# --- dishes: the height map as a disc (or a board), the outside of the bowl under it ---
def dish(k):
    z = np.load(f'{WORK}/dish/{k}.npz'); y, R, out = z['y'], float(z['R']), tuple(z['out']); form = dishes.MENU[k][1]; g = next(n for n, c in dishes.GL.items() if np.allclose(c, out)); n = y.shape[0]; s = BIG.get(k, 192); r = tile(Image.open(f'{WORK}/dish/{k}.png'), s, s); o = sw[g]
    ys = np.asarray(Image.fromarray(y).resize((96, 96), Image.BOX)); H = lambda x, q: ys[np.clip(((q / R + 1) / 2 * 96).astype(int), 0, 95), np.clip(((x / R + 1) / 2 * 96).astype(int), 0, 95)]; al = np.abs(np.asarray(Image.open(f'{WORK}/dish/{k}.png'), int)).sum(2) > 0; L = []
    ext = {'nigiri': (.12, .075), 'yakitori': (.12, .06), 'soba': (.1, .072)}.get(k); r0 = R * .965
    for a, b in ((30, 60) if k == 'tempura' else (20, 40) if k in ('tendon', 'nigiri') else (12, 28), (5, 14), (2, 8)):
        if form == 'o': t, q = np.meshgrid(np.linspace(0, 2 * np.pi, b + 1), np.linspace(0, 1, a + 1) ** .8); X, Z = q * r0 * np.cos(t), q * r0 * np.sin(t)
        else: X, Z = np.meshgrid(np.linspace(-ext[0], ext[0], b + 1) * .985, np.linspace(-ext[1], ext[1], a + 1) * .985)
        Y = H(X, Z); P = np.stack([X, Y, Z], -1).reshape(-1, 3); U = np.stack([(X / R + 1) / 2 * r[2] + r[0], (Z / R + 1) / 2 * r[3] + r[1]], -1).reshape(-1, 2); w = b + 1; i = (np.arange(a)[:, None] * w + np.arange(b)).ravel(); I = np.stack([i, i + w, i + 1, i + 1, i + w, i + w + 1], 1).ravel()
        if form != 'o': I = I
        N = norm(P, I); fl = N[:, 1].sum() < 0
        if fl: I = I.reshape(-1, 3)[:, ::-1].ravel(); N = -N
        if form == 'o': N[::w] = food.unit(N[::w] + N[w - 1::w]); N[w - 1::w] = N[::w]
        # outside: rim -> foot
        if form == 'o': c = np.linspace(0, 2 * np.pi, min(b, 24) + 1); e = [np.stack([np.cos(c) * f, np.full_like(c, v), np.sin(c) * f], 1) for f, v in ((r0 * 1.004, float(np.median(P[-w:, 1])) + .0005), (r0 * .8, float(np.median(P[-w:, 1])) * .35), (r0 * .52, 0))]
        else: q = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]) * ext; e = [np.stack([q[:, 0], np.full(5, v), q[:, 1]], 1) for v in (float(np.percentile(P[:, 1], 20)), 0)]
        E = np.concatenate(e); m = len(e[0]); i = (np.arange(len(e) - 1)[:, None] * m + np.arange(m - 1)).ravel(); J = np.stack([i, i + 1, i + m, i + 1, i + m + 1, i + m], 1).ravel(); M = norm(E, J)
        if (M[:, [0, 2]] * E[:, [0, 2]]).sum() < 0: J = J.reshape(-1, 3)[:, ::-1].ravel(); M = -M
        L.append((np.concatenate([P, E]), np.concatenate([N, M]), np.concatenate([U, np.tile([o[0] + o[2] / 2, o[1] + o[3] / 2], (len(E), 1))]), np.concatenate([I, J + len(P)]).astype(np.uint16)))
    props['d_' + k] = [tuple(x.astype(np.float32) if x.dtype.kind == 'f' else x for x in l) for l in L]; print(f'{k:10}', [len(l[3]) // 3 for l in L])
for k in sorted(dishes.MENU, key=lambda k: -BIG.get(k, 192)): dish(k)
# --- prints ---
for k in ('ten', 'wa', 'yo', 'niku'): tile(Image.open(f'{WORK}/menu/{k}.png'), 248, 348, 'menu_' + k)
tile(Image.open(f'{WORK}/menu/strips.png'), 520, 192, 'strips')
# --- single pieces of tempura ---
for nm, f, a in (('t_ebi', food.ebi, 0), ('t_ebi2', food.ebi, 1), ('t_kisu', food.kisu, 0), ('t_kabocha', lambda s: food.veg('kabocha', s), 0), ('t_renkon', lambda s: food.veg('renkon', s), 0), ('t_imo', lambda s: food.veg('imo', s), 0), ('t_shiso', food.shiso, 0)):
    P, N, U, I, im = f(a); r = tile(im, 128, 128); put(nm, P, N, U, I, r, (900, 200, 60), (.05, .15, .4))
P, N, U, I, im = food.tail(0); put('t_tail', P, N, U, I, tile(im, 64, 64), (160, 60, 60), (.05, .1, .3))
# --- scans (Poly Haven, CC0) ---
def ph(name, nm, lods, size=None, s=128, turn=None):
    f = glob.glob(f'{SRC}/{name}/*.gltf')[0]; j, img, P, N, U, I, m = load(f); m = m['pbrMetallicRoughness']; P = P * (size / np.ptp(P, 0).max() if size else 1); put(nm, P, N, np.mod(U, 1.0001), I, tile(img(m['baseColorTexture']['index']), s, s), lods)
ph('brass_pot_02', 'pot_copper', (900, 260, 60)); ph('brass_pan_01', 'pan_copper', (700, 200, 60)); ph('wooden_bowl_02', 'bowl_wood', (400, 120, 40)); ph('food_ginger_01', 'ginger', (300, 100, 40), size=.13); ph('food_lime_01', 'lime', (240, 80, 30), s=64); ph('ceramic_pot', 'pot_clay', (500, 160, 50), size=.3); ph('metal_jug', 'jug_metal', (600, 160, 50), size=.24); ph('sweet_potato', 'sweet_potato', (300, 100, 40))
print('atlas filled to', sky.max(), 'of', AH)
exec('blob, meta' + open(HERE + '/pack.py').read().split('blob, meta', 1)[1].split("COL.save")[0].replace('json.dumps(meta', 'json.dumps({**meta, "_rects": rects}'))
COL.save(f'{WORK}/dine_col.png')
if '--fast' not in argv: gputex.write(f'{OUT}/col', COL, True, 'bc7'); gputex.write(f'{OUT}/col', COL, True, 'astc', 1024)
