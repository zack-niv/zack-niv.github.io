#!/usr/bin/env python3
"""python pack_city.py <downloads dir> <humans dir> <out dir>: second set of props, for the shops of Namba CITY and Parks (sources: ../LICENSE.md).
Clothes: cut from our own dressed people (assets/humans/people): posed, then either a whole mannequin (hair off, skin painted) or one garment on its hanger."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); argv = sys.argv; sys.argv = [argv[0], argv[1], argv[3]]
exec(open(HERE + '/pack.py').read().split('# --- shoes: one geometry')[0].replace("__file__", "HERE + '/x'"))
sys.path.insert(0, argv[2] + '/tools'); import glb
from PIL import ImageDraw
HUM = argv[2] + '/people'
S = lambda *c: np.array(c, float)

def person(rig, name, clip='Idle_Neutral', t=.4, arms=0.):
    """one outfit in a pose: points, normals, uv, triangles, material per vertex"""
    j = rig.j; m = next(m for m in j['meshes'] if m['name'] == name); p = m['primitives'][0]; a = p['attributes']; W = rig.pose(clip, t)
    if arms:
        for side, s in (('L', 1), ('R', -1)):      # let the arms hang closer to the body
            c, q = np.cos(arms * s), np.sin(arms * s); Rz = np.array([[c, -q, 0, 0], [q, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.]]); o = W['UpperArm' + side][:3, 3].copy(); Ta = np.eye(4); Ta[:3, 3] = o; Tb = np.eye(4); Tb[:3, 3] = -o; X = Ta @ Rz @ Tb
            for n in rig.names:
                k = n
                while k and k != 'UpperArm' + side: k = rig.parent[k]
                if k: W[n] = X @ W[n]
    P = rig.acc(a['POSITION']).astype(float); N = rig.acc(a['NORMAL']).astype(float); U = rig.acc(a['TEXCOORD_0']).astype(float); J = rig.acc(a['JOINTS_0']).astype(int); w = rig.acc(a['WEIGHTS_0']).astype(float); w /= np.maximum(w.sum(1, keepdims=True), 1e-6)
    node = next(n for n in j['nodes'] if n.get('name') == name); P = P + [0, node['extras']['mid'], 0]      # stored around the middle of the body
    M = np.array([W[n] @ rig.ibm[i] for i, n in enumerate(rig.names)]); B = (M[J] * w[..., None, None]).sum(1)
    P4 = np.c_[P, np.ones(len(P))]; P = np.einsum('nij,nj->ni', B, P4)[:, :3]; N = np.einsum('nij,nj->ni', B[:, :3, :3], N); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
    return P, N, U, rig.acc(p['indices']).ravel().astype(np.uint32), rig.acc(a['_MAT'])[:, 0].astype(int), node['extras']
KEEP, SKIN, HAIR, TOP, BOTTOM, SHOES, INNER = range(7)
def cut(P, N, U, I, keep):
    q = I.reshape(-1, 3); q = q[keep[q].all(1)].ravel(); u, inv = np.unique(q, return_inverse=True); return P[u], N[u], U[u], inv.astype(np.uint32)
def painted(atlas, U, I, M, ex, tint, n=512):
    """the outfit's picture with its colours painted in; tint: material -> colour (0..255), None keeps the photo"""
    im = Image.open(f'{HUM}/{atlas}_1024.webp').convert('RGB'); a = np.asarray(im, float).copy(); q = I.reshape(-1, 3)
    for k, c in tint.items():
        ma = Image.new('L', im.size, 0); d = ImageDraw.Draw(ma)
        for t in q[(M[q] == k).all(1)]: d.polygon([tuple(x) for x in U[t] * im.size[0]], fill=255, outline=255)
        ma = np.asarray(ma.filter(ImageFilter.MaxFilter(9)), float)[..., None] / 255; g = np.asarray(im.convert('L'), float)
        if k == SKIN: v = np.array(c, float) * np.ones_like(a)                         # no face: a mannequin
        else: v = np.array(c, float) * np.clip(g / 178, 0, 1.35)[..., None]
        a = a * (1 - ma) + v * ma
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

F, Mm = glb.Rig(HUM + '/people_f.glb'), glb.Rig(HUM + '/people_m.glb')
# ---- dressed mannequins ----
for nm, rig, src, tint, clip in (('mq_coat', F, 'F_Jacket', {SKIN: (232, 230, 226), TOP: (186, 152, 112), BOTTOM: (44, 44, 48), SHOES: (40, 34, 30), INNER: (236, 232, 224)}, 'Idle_Neutral'),
                                 ('mq_skirt', F, 'F_Skirt', {SKIN: (232, 230, 226), TOP: (226, 222, 212), BOTTOM: (92, 58, 50), SHOES: (38, 32, 30), INNER: (30, 30, 32)}, 'Idle_Neutral'),
                                 ('mq_jacket', Mm, 'M_Jacket', {SKIN: (60, 60, 62), TOP: (58, 72, 62), BOTTOM: (70, 82, 104), SHOES: (216, 212, 204), INNER: (228, 224, 214)}, 'Idle_Neutral'),
                                 ('mq_casual', Mm, 'M_Casual', {SKIN: (60, 60, 62), TOP: (34, 46, 74), BOTTOM: (180, 164, 136), SHOES: (222, 220, 214), INNER: (228, 224, 214)}, 'Idle_Neutral')):
    P, N, U, I, M, ex = person(rig, src, clip, .4); off = tile(painted(ex['atlas'], U, I, M, ex, tint)); add(nm, *cut(P, N, U, I, M != HAIR), off, (3200, 900, 220), 1)
# ---- one garment on a hanger: flattened front to back; grey pictures, tinted in the game ----
def garment(nm, rig, src, mats, off, flat=.42, lods=(900, 260, 70), arms=0., turn=0):
    P, N, U, I, M, ex = person(rig, src, arms=arms); P, N, U, I = cut(P, N, U, I, np.isin(M, mats)); P[:, 2] = (P[:, 2] - P[:, 2].mean()) * flat; N[:, 2] /= flat; N /= np.linalg.norm(N, axis=1)[:, None]
# drawn from both sides in the game: cloth has an inside
    add(nm, P, N, U, I, off, lods, 1)
grey = lambda a: Image.eval(Image.open(f'{HUM}/{a}_1024.webp').convert('L').convert('RGB'), lambda v: min(255, int(v * 1.28)))
oj, os_, oc = tile(grey('f_jacket')), tile(grey('f_skirt')), tile(grey('m_casual')); om = tile(grey('m_suit'))
garment('g_jacket', F, 'F_Jacket', (TOP,), oj); garment('g_knit', F, 'F_Skirt', (TOP,), os_); garment('g_skirt', F, 'F_Skirt', (BOTTOM,), os_, .5, (400, 140, 50)); garment('g_tee', Mm, 'M_Casual', (TOP,), oc)
garment('g_jeans', Mm, 'M_Casual', (BOTTOM,), oc, .5, (600, 200, 60)); garment('g_suit', Mm, 'M_Suit', (TOP,), om)

# ---- made here: folded stacks, bags ----
rng = np.random.default_rng(5)
def noise(n, o=5):
    a = np.zeros((n, n))
    for k in range(o): m = 4 * 2 ** k; a += np.asarray(Image.fromarray(rng.random((m, m)).astype(np.float32)).resize((n, n), Image.BICUBIC)) / 2 ** k
    return (a - a.min()) / np.ptp(a)
def rbox(cx, cy, cz, sx, sy, sz, r, uv, n=3, puff=0.):
    """box with round edges; picture: uv = (u0, v0, u1, v1) on the sides, the top uses the same strip stretched"""
    g = np.linspace(-1, 1, 2 * n + 2); Ps, Us, Is, k = [], [], [], 0; h = np.array([sx, sy, sz]) / 2
    for ax in range(3):
        for s in (-1, 1):
            a, b = [(2, 1), (0, 2), (0, 1)][ax]; A, B = np.meshgrid(np.sign(g) * np.abs(g) ** .45, np.sign(g) * np.abs(g) ** .45, indexing='ij'); q = np.zeros((A.size, 3)); q[:, ax] = s; q[:, a] = A.ravel(); q[:, b] = B.ravel()
            c = np.clip(q * h, -(h - r), h - r); d = q * h - c; l = np.linalg.norm(d, axis=1, keepdims=True); p = c + np.where(l > 1e-9, d / np.maximum(l, 1e-9) * r, 0)
            if puff and ax == 1: p[:, 1] += puff * s * (1 - (p[:, 0] / h[0]) ** 2) * (1 - (p[:, 2] / h[2]) ** 2)
            m = len(g); i = (np.arange(m - 1)[:, None] * m + np.arange(m - 1)).ravel(); t = np.stack([i, i + m, i + 1, i + 1, i + m, i + m + 1], 1).reshape(-1, 3)
            f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]).sum(0); t = t if f[ax] * s > 0 else t[:, ::-1]
            u = np.stack([uv[0] + (uv[2] - uv[0]) * (A.ravel() + 1) / 2, uv[3] + (uv[1] - uv[3]) * (B.ravel() + 1) / 2], 1); Ps.append(p + [cx, cy, cz]); Us.append(u); Is.append(t + k); k += len(p)
    return np.concatenate(Ps), np.concatenate(Us), np.concatenate(Is)
def solid(parts):
    P, U, I, k = [], [], [], 0
    for p, u, i in parts: P.append(p); U.append(u); I.append(i + k); k += len(p)
    P, U, I = np.concatenate(P), np.concatenate(U), np.concatenate(I); f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); _, w = np.unique((P * 2e4).round(), axis=0, return_inverse=True); w = w.ravel(); N = np.zeros((w.max() + 1, 3)); [np.add.at(N, w[I[:, k]], f) for k in range(3)]; N = N[w]
    return P, N / np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None], U, I.ravel().astype(np.uint32)
n = 256; y, x = np.mgrid[0:n, 0:n] / n
knit = 205 + 22 * np.sin(x * 2 * np.pi * 64) * (.6 + .4 * np.sin(y * 2 * np.pi * 48)) + 26 * (noise(n, 6) - .5)
fold = np.where(y > .5, 1 - .55 * np.exp(-((y - .75) / .035) ** 2) - .3 * np.exp(-((y - .985) / .03) ** 2) - .3 * np.exp(-((y - .515) / .03) ** 2), 1)      # lower half: a folded edge
off = tile(Image.fromarray(np.clip(np.dstack([knit * fold] * 3), 0, 255).astype(np.uint8)), rgh=.9, half=True)
def stack(k, h, w=.27, d=.33):
    out, y0 = [], 0
    for i in range(k):
        q = h * (.9 + .2 * rng.random()); dx, dz = (rng.random(2) - .5) * .014; p, u, t = rbox(dx, y0 + q / 2, dz, w * (.97 + .05 * rng.random()), q, d, min(q * .48, .02), (0, .5, 1, 1), 2, .004); top = np.abs(np.gradient(u[:, 0])) < 0
        m = p[:, 1] > y0 + q * .92; u[m] = np.stack([(p[m, 0] / w + .5) * .96 + .02, (p[m, 2] / d + .5) * .46 + .02], 1); out.append((p, u, t)); y0 += q * .98
    return solid(out)
P, N, U, I = stack(5, .042); add('fold5', P, N, U, I, off, (900, 260, 60), 2, 256)
P, N, U, I = stack(3, .05); add('fold3', P, N, U, I, off, (560, 180, 40), 2, 256)
# leather: grain, stitched edges, a brass clasp; tinted in the game
g = noise(n, 7); lea = 196 + 40 * (g - .5) - 34 * np.clip(1 - np.abs(np.abs(x - .5) - .46) / .006, 0, 1) - 34 * np.clip(1 - np.abs(np.abs(y - .5) - .46) / .006, 0, 1); c = np.dstack([lea] * 3); c[(np.abs(x - .5) < .05) & (np.abs(y - .46) < .035)] = (236, 206, 140)
c[(np.abs(y - .42) < .004)] *= .55; off = tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), rgh=.45, half=True)
def handle(w, h, y0, z, r=.006, m=14):
    a = np.linspace(0, np.pi, m); C = np.stack([-np.cos(a) * w / 2, y0 + np.sin(a) ** .7 * h, np.full(m, z)], 1); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; B = np.array([0, 0, 1.]); Nn = np.cross(T, B); s = np.linspace(0, 2 * np.pi, 7)
    p = (C[:, None] + r * (np.cos(s)[None, :, None] * Nn[:, None] + np.sin(s)[None, :, None] * B)).reshape(-1, 3); i = (np.arange(m - 1)[:, None] * 7 + np.arange(6)).ravel(); t = np.stack([i, i + 1, i + 7, i + 7, i + 1, i + 8], 1).reshape(-1, 3); return p, np.full((len(p), 2), .2), t
def bag(w, h, d, hh, taper=.12, two=True):
    p, u, t = rbox(0, h / 2, 0, w, h, d, .02, (0, 0, 1, 1), 4); k = 1 - taper * (p[:, 1] / h); p[:, 0] *= k if taper < .3 else 1; p[:, 2] *= 1 - .45 * p[:, 1] / h
    return solid([(p, u, t)] + [handle(w * .5, hh, h - .012, s * d * .22) for s in ((-1, 1) if two else (0,))])
P, N, U, I = bag(.32, .25, .13, .13); add('bag_hand', P, N, U, I, off, (700, 220, 60), 2, 256)
P, N, U, I = bag(.36, .34, .11, .2, -.08); add('bag_tote', P, N, U, I, off, (700, 220, 60), 2, 256)
P, N, U, I = bag(.21, .15, .07, .24, .05, False); add('bag_small', P, N, U, I, off, (600, 180, 50), 2, 256)

# ---- scans (Poly Haven, CC0) ----
def ph(name, nm=None, lods=(900, 260, 70), size=None, half=True, only=None, shell=False):
    f = glob.glob(f'{SRC}/ph/{name}/*.gltf')[0]; j, acc, img = gltf(f); Q = {}
    for mi, M in mats(j):
        if only and not any(o in j['meshes'][mi].get('name', '') for o in only): continue
        for p in j['meshes'][mi]['primitives']:
            a = p['attributes']; P = acc(a['POSITION']) @ M[:3, :3].T + M[:3, 3]; N = acc(a['NORMAL']) @ np.linalg.inv(M[:3, :3]); N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]; e = Q.setdefault(p['material'], [[], [], [], [], 0]); e[0].append(P); e[1].append(N); e[2].append(acc(a['TEXCOORD_0'])); e[3].append(acc(p['indices']).ravel().astype(np.uint32) + e[4]); e[4] += len(P)
    k = max(Q, key=lambda k: sum(map(len, Q[k][3]))); P, N, U, I = (np.concatenate(v) for v in Q[k][:4]); m = j['materials'][k]['pbrMetallicRoughness']
    if shell:      # a vase: the inner wall would poke through the outer one once simplified
        q = I.reshape(-1, 3); c = P[q].mean(1); m0 = (P.min(0) + P.max(0)) / 2; r = (c - m0)[:, [0, 2]]; k0 = (N[q].mean(1)[:, [0, 2]] * r).sum(1) > -.2 * np.linalg.norm(r, axis=1); I = q[k0 | (c[:, 1] > P[:, 1].max() - .02 * np.ptp(P[:, 1]))].ravel()
    if size: P = P * size / np.ptp(P, 0).max()
    off = tile(img(m['baseColorTexture']['index']), half=half); add(nm or name, P, N, np.mod(U, 1.0001), I, off, lods, T=256 if half else T)
for v in ('ceramic_vase_01', 'ceramic_vase_02', 'ceramic_vase_03', 'ceramic_vase_04', 'antique_ceramic_vase_01', 'jug_01'): ph(v, lods=(800, 240, 60), shell=v != 'jug_01')
ph('wooden_bowl_01', lods=(500, 150, 40)); ph('tea_set_01', lods=(1600, 420, 110)); ph('throw_pillows_01', lods=(900, 260, 60)); ph('boombox', lods=(1200, 320, 80)); ph('gamepad', lods=(900, 220, 50))
ph('mantel_clock_01', 'mantel_clock', lods=(1000, 260, 70)); ph('wall_clock', lods=(600, 180, 50)); ph('digital_wrist_watch', 'watch', lods=(700, 200, 50)); ph('fishermans_hat', 'hat', lods=(700, 200, 50))
ph('pot_enamel_01', 'pot', lods=(700, 200, 50)); ph('planter_pot_clay', 'planter', lods=(400, 120, 40))
print('tiles used', slot, 'of 16')

exec('blob, meta' + open(HERE + '/pack.py').read().split('blob, meta', 1)[1].split("COL.save")[0])
COL.save(f'{SRC}/props_col.png')
if '--fast' not in argv: gputex.write(f'{OUT}/col', COL, True, 'bc7'); gputex.write(f'{OUT}/col', COL, True, 'astc', 1024)
