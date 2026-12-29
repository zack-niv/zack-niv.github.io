#!/usr/bin/env python3
"""Offline light bake for one stretch of the world (path traced on the CPU with Embree).

  python -I bake.py scene.json out_dir [--floor 0.05] [--spp 4] [--gather 160] [--preview]

scene.json comes from tools/dump.js: the triangles, colours and light fixtures of the running game, so the bake sees
exactly what players see. Output (raw little endian, gzip): 
  floor.bin   RGB9E5, irradiance on the floor (n = up)
  vol0.bin    RGB9E5, 3D: a quarter of the fluence (R0)
  vol1.bin    RGBA8,  3D: mean light direction * directionality (r = |S1| / S0), a = validity
  bake.json   sizes, box, scale
No texture coordinates are needed: the shader looks everything up by world position (render/lighting/slice.js).
"""
import argparse, gzip, json, os, sys, time
import numpy as np
from multiprocessing import Pool
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh

ap = argparse.ArgumentParser()
ap.add_argument('scene'); ap.add_argument('out')
ap.add_argument('--box', default='44,-236,76,-211')
ap.add_argument('--floor', type=float, default=0.05)
ap.add_argument('--cell', type=float, default=0.25)
ap.add_argument('--celly', type=float, default=0.2)
ap.add_argument('--height', type=float, default=3.4)
ap.add_argument('--spp', type=int, default=4)
ap.add_argument('--gather', type=int, default=160)
ap.add_argument('--bounces', type=int, default=3)
ap.add_argument('--ceil', type=float, default=1.6, help='diffusers also throw some light sideways and up, which the game lists as pure downlights')
ap.add_argument('--shop', type=float, default=2.1, help='fixtures inside shops: the game made up for them with a flat fake bounce, real shops just have more light')
ap.add_argument('--jobs', type=int, default=3)
A = ap.parse_args()
X0, Z0, X1, Z1 = map(float, A.box.split(','))
D = json.load(open(A.scene)); Y0 = D['y']
t0 = time.time()
def log(*a): print(f'[{time.time()-t0:6.1f}s]', *a, flush=True)

# --- geometry ----------------------------------------------------------------------------------------------
GUESS = {'floor_shopwood': .27, 'env_print': .42, 'env_poster': .42, 'env_wood': .45, 'env_tile': .75, 'transit': .4, 'env_shutter': .5, 'arch_kit': .45}
V, C, EM = [], [], []
for o in D['out']:
    if o['transparent'] or o['name'] in ('glass', 'arch_wear'): continue
    # the fixtures themselves are represented by the light list: letting them block their own light would be wrong
    if o['name'] in ('nb_fixture', 'env_glow') or o['name'].startswith('light_'): continue
    t = np.asarray(o['tri'], np.float32).reshape(-1, 3, 3)
    c = np.asarray(o['col'], np.float32).reshape(-1, 3) * np.asarray(o['color'], np.float32)
    k = o.get('mapKey')
    if k and k in D['fam']: c = c * np.asarray(D['fam'][k], np.float32)
    elif o['hasMap']:
        c = c * next((v for n, v in GUESS.items() if o['name'].startswith(n)), .5)
    V.append(t); C.append(np.clip(c, 0.02, 0.88))
V = np.concatenate(V); C = np.concatenate(C)
e1, e2 = V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]
N = np.cross(e1, e2); area = np.linalg.norm(N, axis=1); ok = area > 1e-9
V, C, N, area = V[ok], C[ok], N[ok] / area[ok][:, None], area[ok] * .5
SC = rtcs.EmbreeScene(); TriangleMesh(SC, V)
log('triangles', len(V))

# --- lights -------------------------------------------------------------------------------------------------
L = [l for l in D['L'] if l['level'] == 'B1']
# small lamps the running game does not list (it lights a shop with one panel): baked only, so they cost nothing at play time.  [shop front x at a = 0, z at d = 0, [a, y, d, da, dd, power, reach]...], see js/world/env/bakery.js, shoeshop.js
for ox, oz, lamps, *q in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lamps.json'))):
    sg, tone = (q[0], q[1]) if q else (-1, [1, .82, .58])      # which way a and d run in the world (-1: front to the south), colour
    for a, y, d, da, dd, p, rg in lamps:
        v = np.array([sg * da, -1., sg * dd]); v /= np.linalg.norm(v); L.append(dict(x=ox + sg * a, y=Y0 + y, z=oz + sg * d, r=p * tone[0], g=p * tone[1], b=p * tone[2], dir=v.tolist(), k=2.5, range=rg, kind='lamp', size=.06, fallback=False))
LP = np.array([[l['x'], l['y'], l['z']] for l in L], np.float32)
LC = np.array([[l['r'], l['g'], l['b']] for l in L], np.float32)
LD = np.array([l['dir'] for l in L], np.float32); LK = np.array([l['k'] for l in L], np.float32)
LR = np.array([l['range'] for l in L], np.float32)
# some lights are declared a few centimetres above the ceiling that carries them: seat them just below it
_o = np.stack([LP[:, 0], np.full(len(LP), Y0 + 2.3), LP[:, 2]], 1).astype(np.float32)
_c = SC.run(_o, np.tile(np.float32([0, 1, 0]), (len(LP), 1)), query='DISTANCE'); _h = (_c > 0) & (_c < 1.6) & (LP[:, 1] > Y0 + 2.3 + _c - .04); LP[_h, 1] = Y0 + 2.3 + _c[_h] - .04
log('lights seated under their ceiling', int(_h.sum()), 'of', len(LP))
STRIP = np.array([l['kind'] == 'strip' for l in L]); LS = np.array([l['size'] * (2 if l['fallback'] and l['kind'] == 'panel' else 1) for l in L], np.float32)   # invented ceiling panels: broad and soft
EXT = np.stack([np.where(STRIP, 4.6, LS), np.zeros(len(L)), np.where(STRIP, .06, LS)], 1).astype(np.float32)   # half extents of the glowing area
SHOP = np.any([(LP[:, 0] > r[0]) & (LP[:, 0] < r[2]) & (LP[:, 2] > r[1]) & (LP[:, 2] < r[3]) for r in (q['rect'] for q in D['shops'])], 0); LC[SHOP] *= A.shop
LUM = np.array([.2126, .7152, .0722], np.float32)

def occluded(o, d, dist):
    return SC.run(o.astype(np.float32), d.astype(np.float32), dists=dist.astype(np.float32), query='OCCLUDED') != -1

def direct(P, Nn, rng, spp, vol=False):
    """irradiance at P with normal Nn, or (vol) the fluence and the first moment"""
    n = len(P); E = np.zeros((n, 3), np.float32); M = np.zeros((n, 3), np.float32)
    for i in range(len(L)):
        reach = LR[i] + (EXT[i, 0] if STRIP[i] else 0)
        dc = P - LP[i]; near = np.where((dc * dc).sum(1) < reach * reach)[0]
        if not len(near): continue
        for s in range(spp):
            u = (rng.random((len(near), 3), np.float32) * 2 - 1)
            u[:, 0] = ((s + rng.random(len(near))) / spp) * 2 - 1
            lp = LP[i] + u * EXT[i]
            d = lp - P[near]; d2 = np.maximum((d * d).sum(1), 1e-4); r = np.sqrt(d2); d = d / r[:, None]
            cosE = np.maximum(-(d * LD[i]).sum(1), 0); q = d2 / LR[i] ** 2
            f = cosE ** LK[i] * np.maximum(1 - q * q, 0) ** 2 / np.maximum(d2, .09)
            if not vol: f = f * np.maximum((d * Nn[near]).sum(1), 0)
            v = np.where(f > 1e-4)[0]
            if not len(v): continue
            o = P[near[v]] + (0 if vol else Nn[near[v]] * .004)
            vis = ~occluded(o, d[v], r[v] - .03)
            v = v[vis]; F = f[v, None] * LC[i] / spp; j = near[v]
            E[j] += F
            if vol: M[j] += (F @ LUM)[:, None] * d[v]
    return (E, M) if vol else E

def onb(n):
    s = np.where(n[:, 2] >= 0, 1., -1.); a = -1 / (s + n[:, 2]); b = n[:, 0] * n[:, 1] * a
    return np.stack([1 + s * n[:, 0] ** 2 * a, s * b, -s * n[:, 0]], 1), np.stack([b, s + n[:, 1] ** 2 * a, -n[:, 1]], 1)
def cosdirs(n, rng, i, m):
    u1 = (i + rng.random(len(n))) / m; u2 = (i * .61803398875 + rng.random(len(n)) ) % 1
    r = np.sqrt(u1); ph = 2 * np.pi * u2; t, b = onb(n)
    return (t * (r * np.cos(ph))[:, None] + b * (r * np.sin(ph))[:, None] + n * np.sqrt(np.maximum(1 - u1, 0))[:, None]).astype(np.float32)

# --- radiosity cache: outgoing light per (20 cm voxel, facing direction) --------------------------------------
VX = .2; O = V.reshape(-1, 3).min(0) - 1; DIM = np.ceil((V.reshape(-1, 3).max(0) + 1 - O) / VX).astype(np.int64)
def key(p, n):
    c = np.clip(((p + n * .02 - O) / VX).astype(np.int64), 0, DIM - 1); a = np.abs(n).argmax(1); f = a * 2 + (n[np.arange(len(n)), a] < 0)
    return ((c[:, 0] * DIM[1] + c[:, 1]) * DIM[2] + c[:, 2]) * 6 + f
KEYS = RAD = None
def shade(o, d):
    """radiance / pi coming back along rays (o, d)"""
    r = SC.run(o.astype(np.float32), d.astype(np.float32), output=1)
    tri = r['primID']; hit = tri >= 0; out = np.zeros((len(o), 3), np.float32); back = np.zeros(len(o), bool)
    h = np.where(hit)[0]; t = tri[h]; p = o[h] + d[h] * r['tfar'][h, None]; n = N[t]
    flip = (n * d[h]).sum(1) > 0; n = np.where(flip[:, None], -n, n); back[h] = flip
    k = np.searchsorted(KEYS, key(p, n)); k = np.minimum(k, len(KEYS) - 1); good = KEYS[k] == key(p, n)
    out[h] = np.where(good[:, None], RAD[k] * C[t], 0)
    return out, back, np.where(hit, r['tfar'], 1e3)

def _direct_job(a): P, Nn, seed, spp, vol = a; return direct(P, Nn, np.random.default_rng(seed), spp, vol)
def _gather_job(a):
    P, Nn, seed, m = a; rng = np.random.default_rng(seed); E = np.zeros((len(P), 3), np.float32)
    for i in range(m): E += shade(P + Nn * .01, cosdirs(Nn, rng, i, m))[0]
    return E / m
def _vol_job(a):
    P, seed, m = a; rng = np.random.default_rng(seed); S = np.zeros((len(P), 3), np.float32); M = np.zeros((len(P), 3), np.float32); B = np.zeros(len(P)); near = np.full(len(P), 9.)
    off = np.full((len(P), 2), .5)
    for i in range(m):
        z = 1 - 2 * ((i + off[:, 0]) / m); ph = 2 * np.pi * ((i * .61803398875 + off[:, 1]) % 1); r = np.sqrt(np.maximum(1 - z * z, 0))
        d = np.stack([r * np.cos(ph), z, r * np.sin(ph)], 1).astype(np.float32)
        c, back, dist = shade(P, d); c = c * (4 / m)     # integral of L over the sphere, with L = E*albedo/pi  ->  4 pi / m / pi
        S += c; M += (c @ LUM)[:, None] * d; B += back; near = np.minimum(near, np.where(back, dist, 9))
    return S, M, B / m, near
def pmap(fn, arrs, extra, chunk=20000):
    n = len(arrs[0]); jobs = [tuple(a[i:i + chunk] for a in arrs) + (1000 + i,) + extra for i in range(0, n, chunk)]
    with Pool(A.jobs) as p: return p.map(fn, jobs, chunksize=1)

rng = np.random.default_rng(1)
n = 1500000; T = rng.choice(len(V), n, p=area / area.sum())
a, b = rng.random(n), rng.random(n); s = a + b > 1; a[s], b[s] = 1 - a[s], 1 - b[s]
P = (V[T, 0] + (V[T, 1] - V[T, 0]) * a[:, None] + (V[T, 2] - V[T, 0]) * b[:, None]).astype(np.float32); Nn = N[T].astype(np.float32)
# both sides: many quads are seen from behind by rays only when they really are visible, so cache the two of them
P = np.concatenate([P, P]); Nn = np.concatenate([Nn, -Nn])
K = key(P, Nn); KEYS, first, inv = np.unique(K, return_index=True, return_inverse=True); cnt = np.bincount(inv).astype(np.float32)
def avg(E): return np.stack([np.bincount(inv, E[:, c]) for c in range(3)], 1).astype(np.float32) / cnt[:, None]
E0 = avg(np.concatenate(pmap(_direct_job, [P, Nn], (1, False)))); RAD = E0.copy()
CP, CN = P[first], Nn[first]
log('cache', len(KEYS), 'direct mean', E0.mean())
for bn in range(A.bounces):
    RAD = E0 + np.concatenate(pmap(_gather_job, [CP, CN], (64,))); log('bounce', bn + 1, 'mean', RAD.mean())

# --- floor -----------------------------------------------------------------------------------------------------
FW, FH = round((X1 - X0) / A.floor), round((Z1 - Z0) / A.floor)
xs = X0 + (np.arange(FW) + .5) * A.floor; zs = Z0 + (np.arange(FH) + .5) * A.floor
G = np.stack(np.meshgrid(xs, zs), -1).reshape(-1, 2)
FP = np.stack([G[:, 0], np.full(len(G), Y0 + .012), G[:, 1]], 1).astype(np.float32); UP = np.tile(np.float32([0, 1, 0]), (len(FP), 1))
Fd = np.concatenate(pmap(_direct_job, [FP, UP], (A.spp, False))).reshape(FH, FW, 3); log('floor direct', Fd.mean())
s = 2   # indirect at half resolution, then smoothed: it varies slowly
IP = FP.reshape(FH, FW, 3)[::s, ::s].reshape(-1, 3)
Fi = np.concatenate(pmap(_gather_job, [IP, UP[:len(IP)]], (A.gather,))).reshape((FH + s - 1) // s, (FW + s - 1) // s, 3)
def blur(I, r):
    k = np.exp(-.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2); k /= k.sum()
    for ax in (0, 1): I = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 3 * r, mode='edge'), k, 'valid'), ax, I)
    return I
Fi = blur(Fi, 1).repeat(s, 0).repeat(s, 1)[:FH, :FW]; Fi = blur(Fi, 1); log('floor indirect', Fi.mean())
# texels inside furniture are black; spread their neighbours in so that filtering does not draw dark outlines
F = Fd + Fi; inside = SC.run(FP, UP, query='DISTANCE').reshape(FH, FW) < .03
for _ in range(3):
    S = np.zeros_like(F); W = np.zeros(F.shape[:2]); g = ~inside
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gg = np.roll(g, (dy, dx), (0, 1)); S += np.roll(F, (dy, dx), (0, 1)) * gg[..., None]; W += gg
    f = inside & (W > 0); F[f] = S[f] / W[f][:, None]; inside = inside & ~f

# --- ceiling: lit only by bounced light, so it gets its own coarse map (the volume is too crude next to the fixtures) ---
CW, CH = round((X1 - X0) / .2), round((Z1 - Z0) / .2)
G = np.stack(np.meshgrid(X0 + (np.arange(CW) + .5) * .2, Z0 + (np.arange(CH) + .5) * .2), -1).reshape(-1, 2)
QP = np.stack([G[:, 0], np.full(len(G), Y0 + 2.75), G[:, 1]], 1).astype(np.float32)
up = SC.run(QP, np.tile(np.float32([0, 1, 0]), (len(QP), 1)), query='DISTANCE'); up = np.where((up > 0) & (up < 1.5), up, .55)
QP[:, 1] += up - .03; DN = np.tile(np.float32([0, -1, 0]), (len(QP), 1))
CE = np.concatenate(pmap(_gather_job, [QP, DN], (A.gather * 3,))).reshape(CH, CW, 3)
CE = blur(CE, 1) * A.ceil; log('ceiling', CE.mean())

# --- volume -----------------------------------------------------------------------------------------------------
NX, NZ, NY = round((X1 - X0) / A.cell), round((Z1 - Z0) / A.cell), round(A.height / A.celly)
gy, gz, gx = np.meshgrid(Y0 + (np.arange(NY) + .5) * A.celly, Z0 + (np.arange(NZ) + .5) * A.cell, X0 + (np.arange(NX) + .5) * A.cell, indexing='ij')
VP = np.stack([gx, gy, gz], -1).reshape(-1, 3).astype(np.float32)
R = pmap(_direct_job, [VP, VP], (6, True)); S0 = np.concatenate([r[0] for r in R]); S1 = np.concatenate([r[1] for r in R]); log('volume direct', S0.mean() / 4)
R = pmap(_vol_job, [VP], (A.gather * 3,)); S0 += np.concatenate([r[0] for r in R]); S1 += np.concatenate([r[1] for r in R]); bad = np.concatenate([r[2] for r in R]) > .3
S0 = S0.reshape(NY, NZ, NX, 3); S1 = S1.reshape(NY, NZ, NX, 3); g = ~bad.reshape(NY, NZ, NX); log('volume', S0.mean() / 4, 'inside solids', bad.mean())
for _ in range(3):
    s0, s1, W = np.zeros_like(S0), np.zeros_like(S1), np.zeros(g.shape)
    for d in ((0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0), (1, 0, 0), (-1, 0, 0)):
        gg = np.roll(g, d, (0, 1, 2)); s0 += np.roll(S0, d, (0, 1, 2)) * gg[..., None]; s1 += np.roll(S1, d, (0, 1, 2)) * gg[..., None]; W += gg
    f = ~g & (W > 0); S0[f] = s0[f] / W[f][:, None]; S1[f] = s1[f] / W[f][:, None]; g = g | f

# fireflies: a cell far brighter than the 27 around it is chance (one ray found a small lamp), and shows as a blob on the nearest wall
lu = S0 @ LUM; med = np.median(np.stack([np.roll(lu, (a, b, c), (0, 1, 2)) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1)]), 0); cut = np.minimum(1, 1.45 * med / np.maximum(lu, 1e-6)); S0 *= cut[..., None]; S1 *= cut[..., None]; log('fireflies cut', int((cut < .98).sum()), 'of', cut.size)

# --- match the game's own light level, so exposure and the seams at the ends stay put -----------------------------
gr = np.array([r for r in D['grid'] if r[2] and X0 < r[0] < X1 and -225.5 < r[1] < -218.5]); ix = ((gr[:, 0] - X0) / A.floor).astype(int); iz = ((gr[:, 1] - Z0) / A.floor).astype(int)
mine = np.array([F[max(z - 9, 0):z + 10, max(x - 9, 0):x + 10].mean((0, 1)) for x, z in zip(ix, iz)]); k = float((gr[:, 3:6].mean(0) @ LUM) / (mine.mean(0) @ LUM))
log('corridor floor: game', gr[:, 3:6].mean(0), 'bake', mine.mean(0), 'gain', k)

def rgb9e5(c):
    c = np.clip(c, 0, 65408.); m = np.maximum(c.max(-1), 1e-9); e = np.maximum(-16, np.floor(np.log2(m))) + 16
    d = 2. ** (e - 24); mm = np.floor(m / d + .5); e = np.where(mm == 512, e + 1, e); d = 2. ** (e - 24)
    q = np.floor(c / d[..., None] + .5).astype(np.uint32); return (q[..., 0] | q[..., 1] << 9 | q[..., 2] << 18 | e.astype(np.uint32) << 27).astype('<u4')
os.makedirs(A.out, exist_ok=True)
def put(n, a):
    b = gzip.compress(a.tobytes(), 9, mtime=0); open(os.path.join(A.out, n), 'wb').write(b); log(n, a.nbytes, '->', len(b))
put('floor.bin', rgb9e5(F * k)); put('ceil.bin', rgb9e5(CE * k)); put('vol0.bin', rgb9e5(S0 * k / 4))
r = S1 / np.maximum(S0 @ LUM, 1e-5)[..., None]; q = np.concatenate([np.clip(r * .5 + .5, 0, 1), g[..., None]], -1); put('vol1.bin', (q * 255 + .5).astype(np.uint8))
J = os.path.join(A.out, 'bake.json'); old = json.load(open(J)) if os.path.exists(J) else {}
json.dump({**{k: old[k] for k in ('probes', 'cubes') if k in old}, 'level': 'B1', 'box': [X0, Z0, X1, Z1], 'y': Y0, 'h': A.height, 'floor': [FW, FH], 'ceil': [CW, CH], 'vol': [NX, NZ, NY], 'gain': k, 'corridor': [X0, -226, X1, -218], 'v': int(time.time())}, open(J, 'w'))
from PIL import Image
tm = lambda I: Image.fromarray((np.clip(I / 6, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
tm(F * k).save(os.path.join(os.path.dirname(os.path.abspath(A.scene)), 'floor.png')); tm((S0 * k / 4)[6]).resize((NX * 5, NZ * 5)).save(os.path.join(os.path.dirname(os.path.abspath(A.scene)), 'vol.png')); log('done')
