#!/usr/bin/env python3
"""python -I pack_green.py <downloads: mod/<poly haven id>/ (1k glTF), alpha/<material>.png> <out dir> [preview.png]
The plants of Namba Parks out of scanned ones (js/world/outdoor/greenery.js draws them):
  green_c / green_n  4 x 4 pictures of real branches and plants: colour + coverage; normal x, normal y, thinness (light comes through), shade
  green.json         three trees: simplified trunk (cm), places of the leaf clusters near and far, taken from where the leaves of the scan are"""
import gzip, importlib.util, json, os, struct, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import meshoptimizer as mo
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
from scipy.cluster.vq import kmeans2
from green import Model, draw
_s = importlib.util.spec_from_file_location('gputex', os.path.join(HERE, '..', '..', 'props', 'tools', 'gputex.py')); G = importlib.util.module_from_spec(_s); _s.loader.exec_module(G)
SRC, OUT = sys.argv[1:3]; T = 512; UP = np.array([0, 1., 0]); XX = np.array([1., 0, 0]); rs = np.random.default_rng(5)
C = np.zeros((4 * T, 4 * T, 4)); N = np.zeros((4 * T, 4 * T, 4)); N[..., :2] = .5; N[..., 2:] = 1
def put(i, r):
    rgba, n, s = r; y, x = i // 4 * T, i % 4 * T; C[y:y + T, x:x + T] = rgba; N[y:y + T, x:x + T] = np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip(s, 0, 1), np.clip(s, 0, 1)]); print('tile', i, 'cover', round(float(rgba[..., 3].mean()), 2), flush=True)
def rot(a, tilt=0, roll=0):
    c, s = np.cos(a), np.sin(a); R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); c, s = np.cos(tilt), np.sin(tilt); R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]]) @ R; c, s = np.cos(roll), np.sin(roll); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ R
def green(p, k=(1, 1, 1), keep=None):
    """the season is green: yellow and red leaves turn"""
    c = p['col'].copy(); 
    if keep is None: g = c[..., 1:2]; warm = np.clip((c[..., 0:1] / np.maximum(g, 1e-3) - .82) / .3, 0, 1); c = c * (1 - warm) + g * np.float32([.55, .92, .28]) * warm
    return c * np.float32(k)
def group(items, w, h, y0=0, ao=24, reach=.4, seed=0):
    """items: (parts, (x, y, z), scale, yaw, tilt, roll, tint)"""
    sets = []
    for ps, t, s, yaw, tilt, roll, col in items:
        R = rot(yaw, tilt, roll)
        for p in ps: sets.append(((p['P'] * s) @ R.T + t, p['N'] @ R.T, p['U'], p['I'], col(p) if col else p['col'], p['al']))
    return draw(sets, XX, UP, np.array([0, y0 + h / 2, 0]), w / 2, h / 2, T, T, 3, ao, reach, seed)
cut = lambda m, k: [p for p in m.parts if k in p['node']]

# ---- trees -------------------------------------------------------------------------------------------------------
TREES = {'keyaki': ('jacaranda_tree', 'leaves', ('branches',), ('trunk',), 1.75, (0, 1, 2), 10.5, 2.5, 104, 17, 640), 'kusu': ('island_tree_02', 'leaves', ('branches',), ('island_tree_02',), .62, (3, 4), 8.2, 1.9, 96, 15, 520), 'momiji': ('tree_small_02', 'leaves', ('branches',), ('trunk', 'branches'), .66, (5, 6), 5.6, 1.65, 74, 13, 560)}
out = {'trees': {}}
for kind, (name, leafk, twigk, woodk, r, tiles, height, card, near, far, tris) in TREES.items():
    m = Model(SRC, name); leaf = [p for p in m.parts if p['mat'].endswith(leafk)][0]; twig = [p for p in m.parts if p['mat'].endswith(twigk)]; wood = [p for p in m.parts if any(p['mat'] == k or p['mat'].endswith('_' + k) for k in woodk)]
    comp, cc = m.comps(leaf); g = green(leaf, (.82, 1, .72) if kind != 'momiji' else (.8, 1, .75)); mid = np.median(cc, 0); mid[1] = np.percentile(cc[:, 1], 40); d = cc - mid; R = np.linalg.norm(d * [1, 1.2, 1], axis=1)
    # pictures: a clump of the scan's own leaves with their twigs, seen from outside
    sel = np.argsort(-R)[:len(R) // 2]
    for q, t in enumerate(tiles):
        best = None
        for _ in range(60):
            c = cc[rs.choice(sel)]; o = c - mid; 
            if o[1] < -.1 * r: continue
            inn = np.linalg.norm(cc - c + o / np.linalg.norm(o) * r * .25, axis=1) < r; k = inn.sum()
            if best is None or k > best[0]: best = (k, c, o)
        _, c, o = best; o = o * [1, .35, 1]; o /= np.linalg.norm(o); X = np.cross(UP, o); X /= np.linalg.norm(X); Y = np.cross(o, X); sets = []; c = c - o * r * .25
        th = np.arctan2((cc - c) @ Y, (cc - c) @ X); lim = r * (.86 + .1 * np.sin(th * 3 + q) + .06 * np.sin(th * 7 + 2 * q)); ok = np.linalg.norm(cc - c, axis=1) < lim; tri = ok[comp]
        sets.append((leaf['P'], leaf['N'], leaf['U'], leaf['I'][tri], g, leaf['al']))
        for p in twig: ctr = p['P'][p['I']].mean(1); sets.append((p['P'], p['N'], p['U'], p['I'][np.linalg.norm(ctr - c, axis=1) < r * .72], p['col'], p['al']))
        put(t, draw(sets, X, Y, c, r, r, T, T, 3, 24, r * .7, q))
    # crown: where the leaves are; trunk: simplified
    lo = min(p['P'][:, 1].min() for p in wood); s = height / (cc[:, 1].max() - lo); base = np.concatenate([p['P'] for p in wood]); b = base[base[:, 1] < lo + .06 * np.ptp(base[:, 1])]; org = np.array([b[:, 0].mean(), lo + .01 * np.ptp(base[:, 1]), b[:, 2].mean()])
    pts = (cc - org) * s; pick = pts[rs.choice(len(pts), min(20000, len(pts)), False)]; M = (mid - org) * s
    def cards(n, size):
        k, lab = kmeans2(pick, n, minit='++', seed=3); w = np.bincount(lab, minlength=n); L = []; q = np.linalg.norm((k - M) * [1, 1.2, 1], axis=1); q = q / np.percentile(q, 95)
        for i in np.argsort(-q):
            if w[i] < 2: continue
            o = k[i] - M; o = o / (np.linalg.norm(o) + 1e-6); L.append([round(float(v), 3) for v in (*k[i], *o, np.clip(.42 + .62 * q[i], 0, 1.05), size * rs.uniform(.85, 1.15))] + [int(rs.choice(tiles))])
        return L
    P = np.concatenate([p['P'] for p in wood]); I = np.concatenate([p['I'] + o for p, o in zip(wood, np.cumsum([0] + [len(p['P']) for p in wood[:-1]]))]); P = ((P - org) * s).astype(np.float32)
    u, inv = np.unique(np.round(P, 4), axis=0, return_inverse=True); I = inv.reshape(-1)[I]; I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])].astype(np.uint32).reshape(-1).copy(); u = u.astype(np.float32).copy(); lods = []
    sc = rtcs.EmbreeScene(); lv = pts[rs.choice(len(pts), min(60000, len(pts)), False)].astype(np.float32); e = .11 * s ** .5; TriangleMesh(sc, np.stack([lv + [e, 0, 0], lv + [-e, 0, e], lv + [0, e, -e]], 1).astype(np.float32))
    for want in (tris, tris * 2 // 5):
        D = np.zeros_like(I); k = mo.simplify(D, I, u, target_index_count=want * 3, target_error=.5); J = D[:k]
        if k > want * 3.6: D = np.zeros_like(I); k = mo.simplify_sloppy(D, I, u, target_index_count=want * 3, target_error=1.); J = D[:k]
        v, J = np.unique(J, return_inverse=True); p = u[v]; J = J.reshape(-1, 3); fn = np.cross(p[J[:, 1]] - p[J[:, 0]], p[J[:, 2]] - p[J[:, 0]]); nn = np.zeros_like(p); [np.add.at(nn, J[:, a], fn) for a in range(3)]; flat = np.linalg.norm(nn, axis=1); big = np.zeros(len(p)); [np.add.at(big, J[:, b], np.linalg.norm(fn, axis=1)) for b in range(3)]; nn /= flat[:, None] + 1e-9
        for q in np.flatnonzero(flat <= .01 * big):      # a twig simplified to a flat sliver: its two sides cancel out, and a normal of length 0 is drawn as pure white. Take the side that looks up and out
            o = p[q] * [1, 0, 1]; o = o / (np.linalg.norm(o) + 1e-9) + UP; side = max(fn[(J == q).any(1)], key=lambda x: float(x @ o)); ln = np.linalg.norm(side); nn[q] = side / ln if ln > 1e-9 else UP
        a = np.zeros(len(p))
        for _ in range(48): d = rs.normal(size=p.shape); d = d / np.linalg.norm(d, axis=1, keepdims=True) + nn + UP * .4; d /= np.linalg.norm(d, axis=1, keepdims=True); a += sc.run((p + nn * .05).astype(np.float32), d.astype(np.float32)) < 0
        lods.append(dict(p=np.round(p * 100).astype(int).reshape(-1).tolist(), n=np.round(nn * 100).astype(int).reshape(-1).tolist(), a=np.round(35 + 65 * a / 48).astype(int).tolist(), i=J.reshape(-1).tolist())); print(kind, 'trunk', len(J), 'of', len(I) // 3)
    out['trees'][kind] = dict(h=height, near=cards(near, card), far=cards(far, card * 2.1), wood=lods); print(kind, 'crown', np.round(pts.min(0), 1), np.round(pts.max(0), 1), flush=True); del m, leaf, twig, wood

# ---- plants ------------------------------------------------------------------------------------------------------
m = Model(SRC, 'searsia_lucida'); L = lambda k: [p for p in cut(m, 'lucida_' + k)]; tn = lambda p: green(p, (.85, 1, .7)) if 'leaves' in p['mat'] else p['col']
put(7, group([(L('d'), (-.42, -.1, 0), .95, .3, 0, .12, tn), (L('e'), (.05, -.08, .15), 1.25, 2., 0, 0, tn), (L('d'), (.45, -.1, -.1), .95, 4., 0, -.12, tn), (L('c'), (0, -.12, -.3), .85, 1., 0, 0, tn), (L('e'), (-.62, -.1, .2), .9, 3.3, 0, .25, tn), (L('e'), (.66, -.1, .2), .9, 5.3, 0, -.25, tn), (L('f'), (.3, -.05, .35), 1.2, 0, 0, 0, tn), (L('f'), (-.25, -.05, .35), 1.2, 2, 0, 0, tn)], 1.9, 1.35))
put(8, group([(L('c'), (0, -.03, 0), 1, 0, 0, 0, tn), (L('b'), (.1, -.03, -.3), .82, 2, 0, 0, tn)], 1.6, 1.68)); m = Model(SRC, 'othonna_cerarioides'); L = lambda k: cut(m, 'rarioides_' + k); tn = lambda p: green(p, (.9, 1, .62)) if 'leaves' in p['mat'] else p['col']
put(9, group([(L('de'[i % 2]), (-.62 + .25 * i, -.12 - .06 * abs(i - 2.5), (i % 3) * .15 - .2), .92 + .1 * (i % 2), i * 1.3, 0, (2.5 - i) * .1, tn) for i in range(6)] + [(L('f'), (-.5 + .33 * i, -.08, .35), 1., i * 2.1, 0, (1.5 - i) * .12, tn) for i in range(4)], 1.75, 1.05)); m = Model(SRC, 'didelta_spinosa')
put(10, group([(cut(m, 'medium'), (0, 0, 0), .85, 0, 0, 0, lambda p: green(p, (.72, .95, .8), 1)), (cut(m, 'small'), (-.38, .02, -1.0), .8, 0, 0, .15, lambda p: green(p, (.72, .95, .8), 1)), (cut(m, 'small'), (.45, .02, -1.0), .8, .2, 0, -.15, lambda p: green(p, (.72, .95, .8), 1))], 1.4, 1.1)); m = Model(SRC, 'fern_02')
put(11, group([(cut(m, '_b'), (0, .02, 0), 1, 0, .25, 0, lambda p: green(p)), (cut(m, '_c'), (.08, .02, -.1), .95, 2, 0, 0, lambda p: green(p))], 1.05, .62)); m = Model(SRC, 'shrub_01'); p0 = m.parts[0]
# hanging strands: the shoots of a creeper, end to end, tips down
xs = p0['P'][:, 0]; comp, cc = m.comps(p0); edges = np.sort(xs); gap = np.where(np.diff(edges) > .03)[0]; bounds = [edges[0] - .01] + [(edges[i] + edges[i + 1]) / 2 for i in gap] + [edges[-1] + .01]; pieces = []
for a, b in zip(bounds[:-1], bounds[1:]):
    tri = (xs[p0['I']].mean(1) > a) & (xs[p0['I']].mean(1) < b)
    if tri.sum() < 300: continue
    q = dict(p0); q['I'] = p0['I'][tri]; v = p0['P'][q['I'].reshape(-1)]; q['P'] = p0['P'] - [v[:, 0].mean(), v[:, 1].min(), v[:, 2].mean()]; q['len'] = np.ptp(v[:, 1]); pieces.append(q)
print('shoots', len(pieces), [round(p['len'], 2) for p in pieces]); items = []
for k in range(11):
    x = -.62 + .124 * k + rs.uniform(-.04, .04); y = 1.9 + rs.uniform(-.02, .1); end = rs.uniform(0, 1.1) * (1 if k % 3 else .1)
    while y > end: q = pieces[rs.integers(len(pieces))]; s = rs.uniform(.8, 1.25) * (.55 + .45 * (y / 1.9)); items.append(([q], (x + rs.uniform(-.035, .035), y, rs.uniform(-.08, .08)), s, rs.uniform(0, 6), rs.uniform(-.3, .3), np.pi + rs.uniform(-.35, .35), lambda p: green(p, (.6, .82, .55)))); y -= q['len'] * s * .55
put(12, group(items, 1.45, 1.95)); m = Model(SRC, 'grass_medium_01'); K = ['tall_a', 'tall_b', 'tall_c', 'large_a', 'large_b', 'mid_a', 'tall_a', 'tall_c', 'tall_b', 'large_c', 'mid_b', 'tall_b', 'tall_a', 'mid_c', 'tall_c', 'tall_b']
put(13, group([(cut(m, k), (rs.uniform(-.26, .26), 0, rs.uniform(-.15, .15)), 2.6 if 'tall' in k else 2.9, i * 1.7, 0, 0, lambda p: green(p, (.75, 1, .6)) * 1.5) for i, k in enumerate(K * 2)], 1.0, .95)); m = Model(SRC, 'periwinkle_plant')
def pw(p):
    c = p['col'].copy(); y = np.clip((c[..., 0:1] / np.maximum(c[..., 1:2], 1e-3) - .9) / .3, 0, 1) * (c[..., 2:3] < c[..., 1:2] * .7); return c * (1 - y) + c[..., 1:2] * np.float32([.45, .75, .25]) * y
put(14, group([(cut(m, '0' + str(1 + i % 6)), (rs.uniform(-.34, .34), -.12, rs.uniform(-.2, .2)), 1.5, i * 1.9, rs.uniform(-.2, .2), rs.uniform(-.3, .3), pw) for i in range(30)], 1., .62)); m = Model(SRC, 'pachira_aquatica_01')
put(15, group([(cut(m, 'leaves_d') + cut(m, 'bark_d'), (0, 0, 0), 1, 0, 0, 0, lambda p: green(p, (1, 1.15, .9)) if 'leaves' in p['mat'] else p['col'])], 1.95, 1.95))

# ---- pictures ----------------------------------------------------------------------------------------------------
from scipy import ndimage as nd
if os.environ.get('KEEP'): np.savez(os.environ['KEEP'], C=C, N=N, out=json.dumps(out))      # for trying other colours without drawing again
A = C[..., 3]
for t in range(16):      # no dark rims: every empty pixel takes the colour of the nearest leaf of its own tile
    y, x = t // 4 * T, t % 4 * T; a = A[y:y + T, x:x + T]; ix = nd.distance_transform_edt(a < .35, return_distances=False, return_indices=True)
    for M in (C, N): b = M[y:y + T, x:x + T]; f = b[ix[0], ix[1]]; k = 3 if M is C else 4; b[..., :k] = f[..., :k]
C[..., :3] = np.clip(C[..., :3] * (.35 + .65 * N[..., 3:]), 0, 1) ** (1 / 2.2)      # leaves deep in a clump are darker
def chain(a, n, cover=False):
    if a.shape[0] % n: a = np.dstack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((n, n), Image.BOX)) for i in range(4)])
    k = a.shape[0] // n; a = a.reshape(n, k, n, k, -1).mean((1, 3)); L = [a]
    while a.shape[0] > 1: h = a.shape[0] // 2; a = a[:h * 2, :h * 2].reshape(h, 2, h, 2, -1).mean((1, 3)); L.append(a)
    if cover:      # small mips keep each tile's coverage, or trees thin out with distance
        tile = lambda m, t: m[t // 4 * (m.shape[0] // 4):(t // 4 + 1) * (m.shape[0] // 4), t % 4 * (m.shape[0] // 4):(t % 4 + 1) * (m.shape[0] // 4), 3]
        want = [(tile(L[0], t) > .42).mean() for t in range(16)]
        for m in L[1:]:
            if m.shape[0] < 16: break
            for t in range(16): b = tile(m, t); s = np.linspace(.6, 3, 60); c = [(np.clip(b * q, 0, 1) > .42).mean() for q in s]; b *= s[np.argmin(np.abs(np.array(c) - want[t]))]
    return [(np.clip(x, 0, 1) * 255 + .5).astype(np.uint8) for x in L]
c, p, n = chain(C, 1536, True), chain(C, 1024, True), chain(N, 512); os.makedirs(OUT, exist_ok=True)
def write(name, ms, size, kind):
    raw = b'NBTX' + struct.pack('<4I', size, size, len(ms), kind == 'astc') + b''.join(G.bc7(ms) if kind == 'bc7' else G.astc(ms, name == 'green_c')); z = gzip.compress(raw, 9, mtime=0); f = f'{OUT}/{name}.{kind}.bin'; open(f, 'wb').write(z); print(f, size, 'gpu', len(raw), 'file', len(z))
write('green_c', c, 1536, 'bc7'); write('green_n', n, 512, 'bc7'); write('green_c', p, 1024, 'astc')
json.dump(out, open(f'{OUT}/green.json', 'w'), separators=(',', ':')); print('json', os.path.getsize(f'{OUT}/green.json'))
if len(sys.argv) > 3: a = C[..., 3:]; Image.fromarray(np.uint8(255 * np.clip(C[..., :3] * a + .72 * (1 - a), 0, 1))[::2, ::2]).save(sys.argv[3])
