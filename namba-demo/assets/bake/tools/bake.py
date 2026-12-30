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
ap.add_argument('--ceilcell', type=float, default=.2)
A = ap.parse_args(); D = json.load(open(A.scene)); SITE = D.get('site', {})
for k in ('floor', 'cell', 'celly', 'height', 'shop', 'ceilcell'):      # the site's own settings win over the defaults (tools/sites.json)
    if k in SITE: setattr(A, k, SITE[k])
if 'box' in SITE: A.box = ','.join(map(str, SITE['box']))
LEVEL, AXIS = SITE.get('level', 'B1'), SITE.get('axis', 'x'); CORR = SITE.get('corridor', [44, -226, 76, -218]); MID, HALF = SITE.get('mid', 0), SITE.get('half', 5); BIN = np.memmap(os.path.join(os.path.dirname(os.path.abspath(A.scene)), 'scene.bin'), np.uint8, 'r')
arr = lambda o, k: np.frombuffer(BIN[o[k]:o[k] + o['n'] * (36 if k == 'tri' else 12)].tobytes(), np.float32)
X0, Z0, X1, Z1 = map(float, A.box.split(','))
Y0 = D['y']
t0 = time.time()
def log(*a): print(f'[{time.time()-t0:6.1f}s]', *a, flush=True)

# --- geometry ----------------------------------------------------------------------------------------------
GUESS = {'ballast_st': .16, 'floor_st_platform': .37, 'floor_st': .39, 'wall_st_stone': .6, 'floor_shopwood': .27, 'env_print': .42, 'env_poster': .42, 'env_wood': .45, 'env_tile': .75, 'transit': .4, 'env_shutter': .5, 'arch_kit': .45, 'props': .35}
# --- under the open sky (sites.json: open) ---------------------------------------------------------------------
# What a ray sees when it hits nothing is the sky, and the sun shines on what it reaches. Stored: sky light and everything bounced (sun included);
# the direct sun stays out of it (desktops shadow it live), except in the phones' floor map. vol1.a then holds how much of the sun each cell sees.
OPEN = SITE.get('open'); ALB = SITE.get('albedo', {}); LEAFY = tuple(SITE.get('leafy', [])); BOX2 = SITE.get('box2')
if OPEN:
    SUND = np.array(D['sun']['dir'], np.float32); SUNE = np.array(D['sun']['E'], np.float32); SKYE = np.array(D['sun']['sky'], np.float32)
def sky(d):
    """pi * radiance of the sky: paler and brighter towards the horizon, the same light on an open floor as the game's nbSky"""
    h = np.clip(d[:, 1], 0, 1)[:, None]; k = (1 - h) ** 3; up = SKYE * (np.float32([.86, .97, 1.1]) * (1 - k) * .93 + np.float32([1.12, 1.06, 1.]) * k * 1.62)
    return np.where(d[:, 1:2] > 0, up, SKYE * .22).astype(np.float32)
V, C, EM, DS = [], [], [], []
for o in D['out']:
    if o['n'] == 0 or o['transparent'] or o['name'] in ('glass', 'arch_wear') or o['name'].startswith(tuple(SITE.get('skip', ()))): continue
    # the fixtures themselves are represented by the light list: letting them block their own light would be wrong
    if o['name'] in ('nb_fixture', 'env_glow') or o['name'].startswith('light_'): continue
    t = arr(o, 'tri').reshape(-1, 3, 3)
    c = arr(o, 'col').reshape(-1, 3) * np.asarray(o['color'], np.float32)
    k = o.get('mapKey')
    if k and k in D['fam']: c = c * np.asarray(D['fam'][k], np.float32)
    elif o['hasMap']:
        c = c * next((v for n, v in GUESS.items() if o['name'].startswith(n)), .5)
    a = next((v for n, v in ALB.items() if o['name'].startswith(n)), None)
    if a is not None: c = arr(o, 'col').reshape(-1, 3) * np.asarray(a, np.float32)
    if LEAFY and o['name'].startswith(LEAFY):      # pictures of leaves with holes in them: as much leaf as there is, in the middle of the card
        q = t[:len(t) // 2 * 2].reshape(-1, 6, 3); m = (q[:, 0] + q[:, 2])[:, None] / 2; t = (m + (q - m) * .58).reshape(-1, 3, 3); c = c[:len(t)]
    V.append(t); C.append(np.clip(c, 0.02, 0.88)); DS.append(np.full(len(t), bool(o.get('ds'))))
V = np.concatenate(V); C = np.concatenate(C); DS = np.concatenate(DS)
e1, e2 = V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]
N = np.cross(e1, e2); area = np.linalg.norm(N, axis=1); ok = area > 1e-9
V, C, DS, N, area = V[ok], C[ok], DS[ok], N[ok] / area[ok][:, None], area[ok] * .5
SC = rtcs.EmbreeScene(); TriangleMesh(SC, V)
log('triangles', len(V))

# --- lights -------------------------------------------------------------------------------------------------
L = [l for l in D['L'] if l['level'] == LEVEL]
# small lamps the running game does not list (it lights a shop with one panel): baked only, so they cost nothing at play time.  [shop front x at a = 0, z at d = 0, [a, y, d, da, dd, power, reach]...], see js/world/env/bakery.js, shoeshop.js
for ox, oz, lamps, *q in [] if SITE.get('lamps') is False else json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lamps.json'))):
    sg, tone = (q[0], q[1]) if q else (-1, [1, .82, .58])      # which way a and d run in the world (-1: front to the south), colour
    for a, y, d, da, dd, p, rg in lamps:
        v = np.array([sg * da, -1., sg * dd]); v /= np.linalg.norm(v); L.append(dict(x=ox + sg * a, y=Y0 + y, z=oz + sg * d, r=p * tone[0], g=p * tone[1], b=p * tone[2], dir=v.tolist(), k=2.5, range=rg, kind='lamp', size=.06, fallback=False))
# every small light fitting drawn in the shops becomes a real lamp (world/env/citykit.js draws them, the game itself lights a shop with one panel): spots on their track lean to the wall beside them, LED lines glow along their length
if SITE.get('glow'):
    n0 = len(L)
    for o in D['out']:
        if o['name'] != 'env_glow' or not o['n']: continue
        t = arr(o, 'tri').reshape(-1, 3, 3); c = arr(o, 'col').reshape(-1, 3); nn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); i = 0
        while i < len(t) - 1:
            q = t[i:i + 2].reshape(-1, 3); lo, hi = q.min(0), q.max(0); w, h, d = hi - lo
            if h > .002 or nn[i, 1] >= 0 or nn[i + 1, 1] >= 0 or w * d > .2 * max(w, d): i += 1; continue      # not a flat pair facing down
            i += 2; m = (lo + hi) / 2; tone = c[i - 1] / max(c[i - 1].max(), 1e-6); y = m[1] - Y0; hall = abs(m[0] - MID) < HALF + .05; out_ = np.sign(m[0] - MID)
            if hall and not SITE.get('hallglow'): continue
            def lamp(x, z, p, rg, k, dr=(0, -1, 0), size=.04, half=0, ax='x'): dr = np.array(dr, float); dr /= np.linalg.norm(dr); L.append(dict(x=float(x), y=float(m[1]) - .01, z=float(z), r=p * tone[0], g=p * tone[1], b=p * tone[2], dir=dr.tolist(), k=k, range=rg, kind='led' if half else 'lamp', size=size, fallback=False, half=half, ax=ax, own=True))
            if hall:      # hallglow: what hangs on the fronts. Over the name: a line that leans to the board; under the eave: spots that lean to the curtain; in a food case: bright; under a lantern: soft
                ln = max(w, d); k = max(1, round(ln / 1.3)); ax = 'x' if w > d else 'z'
                for j in range(k): e = ((j + .5) / k - .5) * ln; g_ = (4.2 * ln / k / 1.3, 3.0, 1.0, (out_ * .9, -1, 0)) if y > 3.2 else (1.3 * ln / k, 1.4, .8, (out_ * .25, -1, 0)) if ln > .15 else (2.6, 4.5, 1.6, (out_ * .45, -1, 0)) if y > 2.5 else (1.5, 3.5, 1.0, (0, -1, 0)); lamp(m[0] + (e if ax == 'x' and ln > .15 else 0), m[2] + (e if ax == 'z' and ln > .15 else 0), g_[0], g_[1], g_[2], g_[3], half=ln / k / 2 if ln > .15 else 0, ax=ax)
            elif max(w, d) < .15 and y > 3: lamp(m[0], m[2], 5.0, 5.5, 2.5, (0, -1, 0))
            elif max(w, d) < .15: lamp(m[0], m[2], 2.2, 4, 2)
            elif y > 3:                                       # a line of light on the ceiling
                ax = 'x' if w > d else 'z'; ln = max(w, d); k = max(1, round(ln / 1.5))
                for j in range(k): e = ((j + .5) / k - .5) * ln; lamp(m[0] + (e if ax == 'x' else 0), m[2] + (e if ax == 'z' else 0), 5.0 * ln / k / 1.5, 5.5, 1.2, half=ln / k / 2, ax=ax)
            else:                                             # under a shelf, in a case, over the threshold
                ax = 'x' if w > d else 'z'; ln = max(w, d); k = max(1, round(ln / 1.3))
                for j in range(k): e = ((j + .5) / k - .5) * ln; lamp(m[0] + (e if ax == 'x' else 0), m[2] + (e if ax == 'z' else 0), (.32 if y < 2.4 else .8) * ln / k / 1.2, 1.5 if y < 2.4 else 3.0, 1, half=ln / k / 2, ax=ax)
    # spots lean towards the nearest side wall of their shop
    for l in L[n0:]:
        if l['half'] or l['r'] < 3 or abs(l['x'] - MID) < HALF + .05: continue
        for sh in D['shops']:
            r = sh['rect']
            if r[0] < l['x'] < r[2] and r[1] < l['z'] < r[3]:
                a, b = l['z'] - r[1], r[3] - l['z']; s_ = -1 if a < b else 1; v = np.array([0, -1., s_ * (.55 if min(a, b) < 2.6 else .15)]); l['dir'] = (v / np.linalg.norm(v)).tolist()
    log('fittings as lamps', len(L) - n0)
for x0, z0, x1, z1, k_ in SITE.get('boost', []):      # one shop brighter than its neighbours
    for l in L:
        if x0 < l['x'] < x1 and z0 < l['z'] < z1: l['r'] *= k_; l['g'] *= k_; l['b'] *= k_
LP = np.array([[l['x'], l['y'], l['z']] for l in L], np.float32)
LC = np.array([[l['r'], l['g'], l['b']] for l in L], np.float32) * SITE.get('bulb', 1)
LD = np.array([l['dir'] for l in L], np.float32); LK = np.array([l['k'] for l in L], np.float32)
LR = np.array([l['range'] for l in L], np.float32)
# some lights are declared a few centimetres above the ceiling that carries them: seat them just below it
_o = np.stack([LP[:, 0], np.full(len(LP), Y0 + 2.3), LP[:, 2]], 1).astype(np.float32)
_c = SC.run(_o, np.tile(np.float32([0, 1, 0]), (len(LP), 1)), query='DISTANCE'); _h = (_c > 0) & (_c < 1.6) & (LP[:, 1] > Y0 + 2.3 + _c - .04); LP[_h, 1] = Y0 + 2.3 + _c[_h] - .04
log('lights seated under their ceiling', int(_h.sum()), 'of', len(LP))
STRIP = np.array([l['kind'] == 'strip' for l in L]); LS = np.array([l['size'] * (2 if l['fallback'] and l['kind'] == 'panel' else 1) for l in L], np.float32)   # invented ceiling panels: broad and soft
LX = np.array([l.get('half') or (4.6 if l['kind'] == 'strip' else 0) for l in L], np.float32); LONG = LX > 0; AXZ = np.array([(l.get('ax') or AXIS) == 'z' for l in L]); LS = np.where(LONG, np.where(STRIP, .06, .012), LS)
EXT = np.stack([np.where(LONG & ~AXZ, LX, LS), np.zeros(len(L)), np.where(LONG & AXZ, LX, LS)], 1).astype(np.float32)   # half extents of the glowing area
SHOP = np.any([(LP[:, 0] > r[0]) & (LP[:, 0] < r[2]) & (LP[:, 2] > r[1]) & (LP[:, 2] < r[3]) for r in (q['rect'] for q in D['shops'])], 0); OWN = np.array([bool(l.get('own')) for l in L]); FB = np.array([bool(l['fallback']) for l in L]); LC[SHOP & ~OWN] *= A.shop; LC[OWN] *= SITE.get('lamp', 1)
if 'fill' in SITE: LC[FB & ~SHOP] *= SITE['fill']; LC[FB & SHOP] *= SITE['shopfill']      # lamps the game invented to fill the dark: with real bounced light only a little of them is needed
LUM = np.array([.2126, .7152, .0722], np.float32)
# daylight (stations with a glass roof): "sky": [from above, from the side] = what comes in along a ray that meets nothing; "sun": [direction to it, strength]. Glazing is drawn in light_* materials, which are not in the scene, so both pass through it
SKY = np.array(SITE['sky'], np.float32) if 'sky' in SITE else None; SUN = SITE.get('sun')
if SUN: SUND = np.array(SUN[0], np.float32); SUND /= np.linalg.norm(SUND); SUNC = np.array(SUN[1], np.float32)

def occluded(o, d, dist):
    return SC.run(o.astype(np.float32), d.astype(np.float32), dists=dist.astype(np.float32), query='OCCLUDED') != -1

def direct(P, Nn, rng, spp, vol=False):
    """irradiance at P with normal Nn, or (vol) the fluence and the first moment"""
    n = len(P); E = np.zeros((n, 3), np.float32); M = np.zeros((n, 3), np.float32)
    lo, hi = P.min(0), P.max(0); RE = LR + LX; near_ = np.where((np.maximum(np.maximum(lo - LP, LP - hi), 0) ** 2).sum(1) < RE * RE)[0]
    for i in near_:
        reach = RE[i]
        dc = P - LP[i]; near = np.where((dc * dc).sum(1) < reach * reach)[0]
        if not len(near): continue
        for s in range(spp):
            u = (rng.random((len(near), 3), np.float32) * 2 - 1)
            u[:, 2 if AXZ[i] and LONG[i] else 0] = ((s + rng.random(len(near))) / spp) * 2 - 1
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
    if SUN:
        q = 1 if spp == 1 and not vol else 32; j = np.float32([.3, .2, .3]) if vol else np.float32([A.floor, 0, A.floor]) * (q > 1)      # spread over the texel: straight, clean edges and frame lines instead of ragged ones
        for s in range(q):
            d = SUND + (rng.random((n, 3), np.float32) - .5) * .02; d /= np.linalg.norm(d, axis=1)[:, None]; f = np.ones(n, np.float32) if vol else np.maximum((d * Nn).sum(1), 0); v = np.where(f > 0)[0]
            if not len(v): continue
            v = v[~occluded(P[v] + (0 if vol else Nn[v] * .01) + (rng.random((len(v), 3), np.float32) - .5) * j, d[v], np.full(len(v), 1e3))]; F = f[v, None] * SUNC / q; E[v] += F
            if vol: M[v] += (F @ LUM)[:, None] * d[v]
    return (E, M) if vol else E

def sunlit(P, Nn, rng, spp, spread=.006):
    """share of the sun reaching P (times the cosine to Nn, if given)"""
    v = np.zeros(len(P), np.float32); w = np.maximum(Nn @ SUND, 0) if Nn is not None else np.ones(len(P), np.float32); j = np.where(w > 0)[0]
    for _ in range(spp):
        d = SUND + rng.normal(size=(len(j), 3)).astype(np.float32) * spread; o = P[j] + (Nn[j] * .02 if Nn is not None else (rng.random((len(j), 3), np.float32) - .5) * np.float32([A.cell, A.celly, A.cell])); v[j] += ~occluded(o, d / np.linalg.norm(d, axis=1, keepdims=True), np.full(len(j), 300., np.float32))
    return v * w / spp
def _sun_job(a): return sunlit(a[0], a[1], np.random.default_rng(a[2]), a[3])
def _sunv_job(a): return sunlit(a[0], None, np.random.default_rng(a[1]), a[2])
def onb(n):
    s = np.where(n[:, 2] >= 0, 1., -1.); a = -1 / (s + n[:, 2]); b = n[:, 0] * n[:, 1] * a
    return np.stack([1 + s * n[:, 0] ** 2 * a, s * b, -s * n[:, 0]], 1), np.stack([b, s + n[:, 1] ** 2 * a, -n[:, 1]], 1)
def cosdirs(n, rng, i, m):
    u1 = (i + rng.random(len(n))) / m; u2 = (i * .61803398875 + rng.random(len(n)) ) % 1
    r = np.sqrt(u1); ph = 2 * np.pi * u2; t, b = onb(n)
    return (t * (r * np.cos(ph))[:, None] + b * (r * np.sin(ph))[:, None] + n * np.sqrt(np.maximum(1 - u1, 0))[:, None]).astype(np.float32)

# --- radiosity cache: outgoing light per (20 cm voxel, facing direction) --------------------------------------
VX = SITE.get('voxel', .2); O = V.reshape(-1, 3).min(0) - 1; DIM = np.ceil((V.reshape(-1, 3).max(0) + 1 - O) / VX).astype(np.int64)
def key(p, n):
    c = np.clip(((p + n * .02 - O) / VX).astype(np.int64), 0, DIM - 1); a = np.abs(n).argmax(1); f = a * 2 + (n[np.arange(len(n)), a] < 0)
    return ((c[:, 0] * DIM[1] + c[:, 1]) * DIM[2] + c[:, 2]) * 6 + f
KEYS = RAD = None
def shade(o, d):
    """radiance / pi coming back along rays (o, d)"""
    r = SC.run(o.astype(np.float32), d.astype(np.float32), output=1)
    tri = r['primID']; hit = tri >= 0; out = np.zeros((len(o), 3), np.float32); back = np.zeros(len(o), bool)
    h = np.where(hit)[0]; t = tri[h]; p = o[h] + d[h] * r['tfar'][h, None]; n = N[t]
    flip = (n * d[h]).sum(1) > 0; n = np.where(flip[:, None], -n, n); back[h] = flip & ~DS[t] if OPEN else flip
    if OPEN: out[~hit] = sky(d[~hit])
    k = np.searchsorted(KEYS, key(p, n)); k = np.minimum(k, len(KEYS) - 1); good = KEYS[k] == key(p, n)
    out[h] = np.where(good[:, None], RAD[k] * C[t], 0)
    if SKY is not None: m = ~hit & (d[:, 1] > 0); w = np.clip(d[m, 1:2] * 2, 0, 1); out[m] = SKY[1] + (SKY[0] - SKY[1]) * w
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
n = SITE.get('samples', 1500000); T = rng.choice(len(V), n, p=area / area.sum())
a, b = rng.random(n), rng.random(n); s = a + b > 1; a[s], b[s] = 1 - a[s], 1 - b[s]
P = (V[T, 0] + (V[T, 1] - V[T, 0]) * a[:, None] + (V[T, 2] - V[T, 0]) * b[:, None]).astype(np.float32); Nn = N[T].astype(np.float32)
# both sides: many quads are seen from behind by rays only when they really are visible, so cache the two of them
_o = np.argsort(np.floor(P[:, 2] / 3) * 1e3 + np.floor(P[:, 0] / 3)); P, Nn = P[_o], Nn[_o]      # neighbours together: each job then only looks at the lamps near it
P = np.concatenate([P, P]); Nn = np.concatenate([Nn, -Nn])
K = key(P, Nn); KEYS, first, inv = np.unique(K, return_index=True, return_inverse=True); cnt = np.bincount(inv).astype(np.float32)
def avg(E): return np.stack([np.bincount(inv, E[:, c]) for c in range(3)], 1).astype(np.float32) / cnt[:, None]
E0 = avg(np.concatenate(pmap(_direct_job, [P, Nn], (1, False))) + (np.concatenate(pmap(_sun_job, [P, Nn], (1,)))[:, None] * SUNE if OPEN else 0)); RAD = E0.copy()
CP, CN = P[first], Nn[first]
log('cache', len(KEYS), 'direct mean', E0.mean())
for bn in range(A.bounces):
    RAD = E0 + np.concatenate(pmap(_gather_job, [CP, CN], (64,))); log('bounce', bn + 1, 'mean', RAD.mean())

# --- floor -----------------------------------------------------------------------------------------------------
# a second box (box2) lies on its side in the same pictures, one metre beside the first, with half a metre of margin all round: u = z, v = x
AW, AL = (X1 - X0, Z1 - Z0) if not BOX2 else (X1 - X0 + 2 + BOX2[3] - BOX2[1], max(Z1 - Z0, BOX2[2] - BOX2[0] + 1)); U2 = X1 - X0 + 1.5
def plan(cell):
    us, vs = np.meshgrid((np.arange(round(AW / cell)) + .5) * cell, (np.arange(round(AL / cell)) + .5) * cell); x, z = X0 + us, Z0 + vs
    if BOX2: q = us > X1 - X0 + 1; x, z = np.where(q, BOX2[0] + vs - .5, x), np.where(q, BOX2[1] + us - U2, z)
    return x, z
FW, FH = round(AW / A.floor), round(AL / A.floor)
G = np.stack(plan(A.floor), -1).reshape(-1, 2)
FP = np.stack([G[:, 0], np.full(len(G), Y0 + .012), G[:, 1]], 1).astype(np.float32); UP = np.tile(np.float32([0, 1, 0]), (len(FP), 1))
Fd = np.concatenate(pmap(_direct_job, [FP, UP], (A.spp, False))).reshape(FH, FW, 3); log('floor direct', Fd.mean())
if OPEN: Fs = np.concatenate(pmap(_sun_job, [FP, UP], (16,))).reshape(FH, FW)[..., None] * SUNE; log('floor sun', Fs.mean())
s = 2   # indirect at half resolution, then smoothed: it varies slowly
IP = FP.reshape(FH, FW, 3)[::s, ::s].reshape(-1, 3)
Fi = np.concatenate(pmap(_gather_job, [IP, UP[:len(IP)]], (A.gather,))).reshape((FH + s - 1) // s, (FW + s - 1) // s, 3)
def blur(I, r):
    k = np.exp(-.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2); k /= k.sum()
    for ax in (0, 1): I = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 3 * r, mode='edge'), k, 'valid'), ax, I)
    return I
# points inside a hollow column or a closed base (walls within 0.9 m on all four sides): black, and blurred outwards they would draw dark blots around it
def boxed(p, y):
    if not SITE.get('halls'): return np.zeros(len(p), bool)
    o = p.copy(); o[:, 1] = y; r = np.ones(len(p), bool)
    for d in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1)): h = SC.run(o, np.tile(np.float32(d), (len(o), 1)), query='DISTANCE'); r &= (h > 0) & (h < .9)
    return r
def blur_in(I, m, r):      # blur that leaves the points in m out and fills them from around
    if not m.any(): return blur(I, r)
    w = (~m)[..., None].astype(np.float32); a, q = blur(I * w, r), blur(w, r); return np.where(q > .02, a / np.maximum(q, .02), I)
Fi = blur_in(Fi, boxed(IP, Y0 + .3).reshape(Fi.shape[:2]), 1).repeat(s, 0).repeat(s, 1)[:FH, :FW]; Fi = blur(Fi, 1); log('floor indirect', Fi.mean())
# texels inside furniture are black; spread their neighbours in so that filtering does not draw dark outlines
F = Fd + Fi
if OPEN: F = np.concatenate([F, Fs], -1)
inside = SC.run(FP, UP, query='DISTANCE').reshape(FH, FW) < .03
inside |= boxed(FP, Y0 + .3).reshape(FH, FW)
for _ in range(4 if SITE.get('halls') else 3):
    S = np.zeros_like(F); W = np.zeros(F.shape[:2]); g = ~inside      # (six channels under the open sky: the last three are the direct sun)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gg = np.roll(g, (dy, dx), (0, 1)); S += np.roll(F, (dy, dx), (0, 1)) * gg[..., None]; W += gg
    f = inside & (W > 0); F[f] = S[f] / W[f][:, None]; inside = inside & ~f

# --- ceiling: lit only by bounced light, so it gets its own coarse map (the volume is too crude next to the fixtures) ---
if OPEN: Fs = F[..., 3:]; F = F[..., :3]
CW, CH = round(AW / A.ceilcell), round(AL / A.ceilcell)
G = np.stack(plan(A.ceilcell), -1).reshape(-1, 2)
QP = np.stack([G[:, 0], np.full(len(G), Y0 + 2.75), G[:, 1]], 1).astype(np.float32)
up = SC.run(QP, np.tile(np.float32([0, 1, 0]), (len(QP), 1)), query='DISTANCE'); up = np.where((up > 0) & (up < (SITE.get('ceiling') or 1.5)), up, .55)
QP[:, 1] += up - .03; DN = np.tile(np.float32([0, -1, 0]), (len(QP), 1))
CE = np.concatenate(pmap(_gather_job, [QP, DN], (A.gather * 3,))).reshape(CH, CW, 3)
CE = blur_in(CE, boxed(QP, QP[:, 1] - .1).reshape(CH, CW), 1) * SITE.get('up', A.ceil); log('ceiling', CE.mean())

# --- volume -----------------------------------------------------------------------------------------------------
NX, NZ, NY = round(AW / A.cell), round(AL / A.cell), round(A.height / A.celly)
gx, gz = plan(A.cell); gy = np.broadcast_to((Y0 + (np.arange(NY) + .5) * A.celly)[:, None, None], (NY, NZ, NX)); gx, gz = np.broadcast_to(gx, gy.shape), np.broadcast_to(gz, gy.shape)
VP = np.stack([gx, gy, gz], -1).reshape(-1, 3).astype(np.float32)
R = pmap(_direct_job, [VP, VP], (6, True)); S0 = np.concatenate([r[0] for r in R]); S1 = np.concatenate([r[1] for r in R]); log('volume direct', S0.mean() / 4)
R = pmap(_vol_job, [VP], (A.gather * 3,)); S0 += np.concatenate([r[0] for r in R]); S1 += np.concatenate([r[1] for r in R]); bad = np.concatenate([r[2] for r in R]) > .3
S0 = S0.reshape(NY, NZ, NX, 3); S1 = S1.reshape(NY, NZ, NX, 3); g = ~bad.reshape(NY, NZ, NX); log('volume', S0.mean() / 4, 'inside solids', bad.mean())
for _ in range(3):
    s0, s1, W = np.zeros_like(S0), np.zeros_like(S1), np.zeros(g.shape)
    for d in ((0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0), (1, 0, 0), (-1, 0, 0)):
        gg = np.roll(g, d, (0, 1, 2)); s0 += np.roll(S0, d, (0, 1, 2)) * gg[..., None]; s1 += np.roll(S1, d, (0, 1, 2)) * gg[..., None]; W += gg
    f = ~g & (W > 0); S0[f] = s0[f] / W[f][:, None]; S1[f] = s1[f] / W[f][:, None]; g = g | f

if SITE.get('halls'):      # cells just behind a wall, in a closed space without light: they would show as dark smudges on its lit side, so they take over what the lit side has
    for _ in range(2):
        lu = S0 @ LUM; bst = np.zeros_like(lu); src = np.zeros(lu.shape, np.int8); D6 = [(0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0), (0, 1, 1), (0, 1, -1), (0, -1, 1), (0, -1, -1)]; VQ = VP.reshape(NY, NZ, NX, 3)
        for i_, d in enumerate(D6):
            nb = np.roll(lu, [-v for v in d], (0, 1, 2)); c = np.where((lu < .35 * nb) & (nb > bst)); 
            if not len(c[0]): continue
            o = VQ[c]; v = np.array([d[2], d[0], d[1]], np.float32) * A.cell; ln = float(np.linalg.norm(v)); b_ = occluded(o, np.tile(v / ln, (len(o), 1)), np.full(len(o), ln)); q = tuple(x[b_] for x in c); bst[q] = nb[q]; src[q] = i_ + 1
        n0, n1 = S0.copy(), S1.copy()
        for i_, d in enumerate(D6):
            q = np.where(src == i_ + 1); p_ = tuple((q[k] + d[k]) % lu.shape[k] for k in range(3)); n0[q] = S0[p_]; n1[q] = S1[p_]
        S0, S1 = n0, n1; log('dark cells behind walls', int((src > 0).sum()))
    bad = bad | (S0 @ LUM < .05 * np.median((S0 @ LUM)[g])).reshape(-1)

# fireflies: a cell far brighter than the 27 around it is chance (one ray found a small lamp), and shows as a blob on the nearest wall
lu = S0 @ LUM; med = np.median(np.stack([np.roll(lu, (a, b, c), (0, 1, 2)) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1)]), 0); cut = np.minimum(1, 1.45 * med / np.maximum(lu, 1e-6)); S0 *= cut[..., None]; S1 *= cut[..., None]; log('fireflies cut', int((cut < .98).sum()), 'of', cut.size)

if 'calm' in SITE:      # [z0, z1, from height]: cells high on a wall washed by lamps are too coarse for their pools and show as smudges: spread along x
    z0, z1, h0 = SITE['calm']; a, b, h = int((z0 - Z0) / A.cell), int(np.ceil((z1 - Z0) / A.cell)), int(h0 / A.celly); kn = np.exp(-.5 * (np.arange(-9, 10) / 3.) ** 2); kn /= kn.sum()
    for S in (S0, S1): S[h:, a:b] = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 9, mode='edge'), kn, 'valid'), 2, S[h:, a:b])
# --- match the game's own light level, so exposure and the seams at the ends stay put -----------------------------
SUNV = np.concatenate(pmap(_sunv_job, [VP], (24,))).reshape(NY, NZ, NX) if OPEN else None
if OPEN: k = 1.; log('sun reaches', round(float(SUNV.mean()), 3), 'of the volume')
else: gr = np.array([r for r in D['grid'] if r[2] and X0 < r[0] < X1 and CORR[0] + .5 < r[0] < CORR[2] - .5 and CORR[1] + .5 < r[1] < CORR[3] - .5]); ix = ((gr[:, 0] - X0) / A.floor).astype(int); iz = ((gr[:, 1] - Z0) / A.floor).astype(int)
if not OPEN: mine = np.array([F[max(z - 9, 0):z + 10, max(x - 9, 0):x + 10].mean((0, 1)) for x, z in zip(ix, iz)]); k = float((gr[:, 3:6].mean(0) @ LUM) / (mine.mean(0) @ LUM)) * SITE.get('gain', 1)
if not OPEN and 'tone' in SITE: k = k * np.array(SITE['tone'], np.float32)      # colour of the finished light: the shader's white balance leans to blue, right for warm lamps, too cold for daylight
if not OPEN: log('corridor floor: game', gr[:, 3:6].mean(0), 'bake', mine.mean(0), 'gain', k)

if AXIS == 'z' and not OPEN:      # walls of the corridor: lamps close to them leave ragged patches in cells this large, so smooth along the wall
    xs_ = X0 + (np.arange(NX) + .5) * A.cell; w_ = np.where((np.abs(np.abs(xs_ - MID) - HALF + .2) < .7))[0]
    sh_ = np.where(np.abs(xs_ - MID) > HALF + .2)[0]      # and in the shops, one step in every direction, never through a wall
    ok_ = ~bad.reshape(NY, NZ, NX); w0 = ok_[..., None].astype(np.float32)
    for a_ in (S0, S1):
        b_ = a_ * w0; c_ = w0.copy()
        for ax in (0, 1, 2): b_, c_ = [x + .5 * (np.roll(x, 1, ax) + np.roll(x, -1, ax)) for x in (b_, c_)]
        b_ = np.where(ok_[..., None], b_ / np.maximum(c_, 1e-6), a_); a_[:, :, sh_] = b_[:, :, sh_]
    for a_ in (S0, S1):
        for _ in range(2): a_[:, 1:-1, w_] = (a_[:, :-2, w_] + 2 * a_[:, 1:-1, w_] + a_[:, 2:, w_]) / 4
def edge_fill(S0, S1, n=2):      # cells against the end walls that lie inside a show case or a pier are dark: they take over what their neighbours along the wall have
    kn = np.exp(-.5 * (np.arange(-8, 9) / 2.5) ** 2)
    for side in range(4):
        for d in range(n):
            s = (slice(None), slice(None), d if side == 0 else -1 - d) if side < 2 else (slice(None), d if side == 2 else -1 - d); a, b = S0[s].copy(), S1[s].copy(); l = a @ LUM
            w = np.pad(l, ((0, 0), (8, 8)), mode='edge'); ref = np.percentile(np.stack([w[:, i:i + l.shape[1]] for i in range(17)]), 60, axis=0); ok = np.clip((l / np.maximum(ref, 1e-6) - .55) / .3, 0, 1)[..., None]
            cv = lambda x: np.apply_along_axis(lambda v: np.convolve(np.pad(v, 8, mode='edge'), kn, 'valid'), 1, x); q = np.maximum(cv(ok), 1e-3); S0[s] = a * ok + cv(a * ok) / q * (1 - ok); S1[s] = b * ok + cv(b * ok) / q * (1 - ok)
if 'pad' in SITE and not OPEN:      # [x, z] m: the edge of every map repeated outwards, so that the light fades out (render/lighting/slice.js) behind the end walls and not on them
    edge_fill(S0, S1); px, pz = SITE['pad']; nf, nc, nv = [(round(pz / q), round(px / q)) for q in (A.floor, A.ceilcell, A.cell)]
    ep = lambda a, n: np.pad(a, [(0, 0)] * (a.ndim - 3) + [(n[0], n[0]), (n[1], n[1]), (0, 0)], mode='edge')
    F, CE, S0, S1 = ep(F, nf), ep(CE, nc), ep(S0, nv), ep(S1, nv); g = ep(g[..., None], nv)[..., 0]
    X0, Z0, X1, Z1 = X0 - px, Z0 - pz, X1 + px, Z1 + pz; FH, FW = F.shape[:2]; CH, CW = CE.shape[:2]; NZ, NX = S0.shape[1:3]
BITS = SITE.get('bits', 0)      # long stretches: the last bits are only noise, and noise does not compress
def rgb9e5(c):
    c = np.clip(c, 0, 65408.); m = np.maximum(c.max(-1), 1e-9); e = np.maximum(-16, np.floor(np.log2(m))) + 16
    d = 2. ** (e - 24); mm = np.floor(m / d + .5); e = np.where(mm == 512, e + 1, e); d = 2. ** (e - 24)
    q = np.floor(c / d[..., None] + .5).astype(np.uint32); q = np.minimum(((q + (1 << BITS >> 1)) >> BITS) << BITS, 511) if BITS else q; return (q[..., 0] | q[..., 1] << 9 | q[..., 2] << 18 | e.astype(np.uint32) << 27).astype('<u4')
os.makedirs(A.out, exist_ok=True)
def put(n, a):
    if BITS and a.dtype == np.uint8: a = (((a.astype(np.uint16) + 2) >> 2) << 2).clip(0, 255).astype(np.uint8)
    b = gzip.compress(a.tobytes(), 9, mtime=0); open(os.path.join(A.out, n), 'wb').write(b); log(n, a.nbytes, '->', len(b))
put('floor.bin', rgb9e5(F * k)); put('ceil.bin', rgb9e5(CE * k)); put('vol0.bin', rgb9e5(S0 * k / 4))
r = S1 / np.maximum(S0 @ LUM, 1e-5)[..., None]; q = np.concatenate([np.clip(r * .5 + .5, 0, 1), (SUNV if OPEN else g)[..., None]], -1); put('vol1.bin', (q * 255 + .5).astype(np.uint8))
small = {}
if SITE.get('small'):      # phones: every 2 x 2 texels / 2 x 2 cells averaged
    h2 = lambda a: (lambda b: (b[:, ::2] + b[:, 1::2]) / 2)((lambda c: (c[::2] + c[1::2]) / 2)(a[:a.shape[0] // 2 * 2, :a.shape[1] // 2 * 2]))
    v2 = lambda a: np.stack([h2(x) for x in a]); f_, c_ = h2(F + Fs if OPEN else F), h2(CE); s0, s1 = v2(S0), v2(S1); g_ = v2(g[..., None].astype(np.float32))[..., 0] > .5; g_ = v2(SUNV[..., None])[..., 0] if OPEN else g_
    put('s_floor.bin', rgb9e5(f_ * k)); put('s_ceil.bin', rgb9e5(c_ * k)); put('s_vol0.bin', rgb9e5(s0 * k / 4)); r = s1 / np.maximum(s0 @ LUM, 1e-5)[..., None]; put('s_vol1.bin', (np.concatenate([np.clip(r * .5 + .5, 0, 1), g_[..., None]], -1) * 255 + .5).astype(np.uint8))
    small = {'small': {'floor': [f_.shape[1], f_.shape[0]], 'ceil': [c_.shape[1], c_.shape[0]], 'vol': [s0.shape[2], s0.shape[1], s0.shape[0]]}}
J = os.path.join(A.out, 'bake.json'); old = json.load(open(J)) if os.path.exists(J) else {}
json.dump({**{k: old[k] for k in ('probes', 'cubes', 'hall') if k in old}, 'level': LEVEL, 'axis': AXIS, 'box': [X0, Z0, X1, Z1], 'y': Y0, 'h': A.height, 'floor': [FW, FH], 'ceil': [CW, CH], 'vol': [NX, NZ, NY], **small, **({'top': SITE.get('mirror', 4.0)} if AXIS == 'z' or 'mirror' in SITE else {}), **({'open': 1, 'box2': BOX2, 'atlas': [AW, AL], 'u2': U2, 'sky': float(SKYE[1]), 'off': A.cell * .8} if OPEN else {}), **({'pool': SITE['pool']} if 'pool' in SITE else {}), **({'hole': SITE['hole']} if 'hole' in SITE else {}), **({'reach': SITE['reach']} if 'reach' in SITE else {}), **({'pit': 1} if SITE.get('pit') else {}), **{q: SITE[q] for q in ('far', 'grace') if q in SITE}, 'gain': float(np.mean(k)), 'corridor': CORR, 'v': int(time.time())}, open(J, 'w'), separators=(',', ':'))
from PIL import Image
tm = lambda I: Image.fromarray((np.clip(I / 6, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
tm(F * k).save(os.path.join(os.path.dirname(os.path.abspath(A.scene)), 'floor.png')); tm((S0 * k / 4)[6]).resize((NX * 5, NZ * 5)).save(os.path.join(os.path.dirname(os.path.abspath(A.scene)), 'vol.png')); log('done')
