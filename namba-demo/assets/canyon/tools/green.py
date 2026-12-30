"""Pictures of real branches: takes leaves, twigs and whole small plants out of the scanned models and draws them flat (colour, coverage, normal, depth shade).
Used by pack_green.py."""
import json, os
import numpy as np
from PIL import Image
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

class Model:
    """parts: name -> dict(P, N, I, U, col, alpha, comp)"""
    def __init__(s, src, name):
        d = f'{src}/mod/{name}/'; j = json.load(open(d + name + '.gltf')); buf = open(d + os.path.basename(j['buffers'][0]['uri']), 'rb').read(); s.parts = []; s.name = name
        def acc(i):
            a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
            return np.frombuffer(buf, {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[a['componentType']], a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
        for n in j['nodes']:
            if 'mesh' not in n: continue
            for p in j['meshes'][n['mesh']]['primitives']:
                m = j['materials'][p['material']]; mn = m['name']; uri = j['images'][j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['uri']
                col = np.asarray(Image.open(d + uri).convert('RGB'), np.float32) / 255; af = f'{src}/alpha/{mn}.png'
                if not os.path.exists(af): af = f'{src}/alpha/{name}.png'
                al = np.asarray(Image.open(af).convert('L'), np.float32) / 255 if m.get('alphaMode') and os.path.exists(af) or mn in ('didelta_spinosa',) else None
                P, N, U = [acc(p['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')]
                s.parts.append(dict(node=n.get('name', ''), mat=mn, P=P.astype(np.float64), N=N, U=U, I=acc(p['indices']).reshape(-1, 3).astype(np.int64), col=col ** 2.2, al=al, off=np.array(n.get('translation', [0, 0, 0]))))
    def comps(s, p):      # which leaf a triangle belongs to
        if 'comp' not in p:
            _, inv = np.unique(np.round(p['P'], 5), axis=0, return_inverse=True); I = inv.reshape(-1)[p['I']]; n = inv.max() + 1
            g = coo_matrix((np.ones(len(I) * 2), (np.r_[I[:, 0], I[:, 1]], np.r_[I[:, 1], I[:, 2]])), (n, n)); k, lab = connected_components(g, False); c = lab[I[:, 0]]
            ctr = p['P'][p['I']].mean(1); w = np.bincount(c, minlength=k); p['comp'] = c; p['cc'] = np.stack([np.bincount(c, ctr[:, a], k) / np.maximum(w, 1) for a in range(3)], 1)
        return p['comp'], p['cc']

def tex(a, uv):
    h, w = a.shape[:2]; x = np.floor((uv[:, 0] % 1) * w).astype(int) % w; y = np.floor((uv[:, 1] % 1) * h).astype(int) % h; return a[y, x]

def draw(sets, X, Y, ctr, hw, hh, W, H, ss=3, ao=20, reach=.35, seed=0, tint=None):
    """sets: [(P (n,3), N, U, I, colour, alpha)]; X, Y: picture axes; returns rgba (linear colour, straight), normal (picture axes), shade"""
    rs = np.random.default_rng(seed); Z = np.cross(X, Y); V, NN, UU, src = [], [], [], []
    for k, (P, N, U, I, c, a) in enumerate(sets): V.append(P[I]); NN.append(N[I]); UU.append(U[I]); src.append(np.full(len(I), k))
    V, NN, UU, src = [np.concatenate(q) for q in (V, NN, UU, src)]; V32 = V.astype(np.float32); sc = rtcs.EmbreeScene(); TriangleMesh(sc, V32)
    n = W * H * ss * ss; gx = (np.arange(W * ss) + .5) / (W * ss) * 2 - 1; gy = (np.arange(H * ss) + .5) / (H * ss) * 2 - 1; gx, gy = np.meshgrid(gx, gy); far = 30.
    O = ctr + X * (gx.reshape(-1, 1) * hw) + Y * (gy.reshape(-1, 1) * hh) + Z * far
    def trace(O, D, tmax, marches=14):
        """first solid hit"""
        m = len(O); hit = np.full(m, -1); uv = np.zeros((m, 3)); pos = np.zeros((m, 3)); live = np.arange(m); o = O.copy(); left = np.broadcast_to(np.asarray(tmax, float), (m,)).copy()
        for _ in range(marches):
            if not len(live): break
            r = sc.run(o[live].astype(np.float32), D[live].astype(np.float32), query='INTERSECT', output=1); g = r['primID']; ok = (g >= 0) & (r['tfar'] < left[live]); live, g = live[ok], g[ok]
            if not len(live): break
            b = np.stack([1 - r['u'][ok] - r['v'][ok], r['u'][ok], r['v'][ok]], 1); t = r['tfar'][ok]; u = (UU[g] * b[..., None]).sum(1); solid = np.ones(len(g), bool)
            for k, S in enumerate(sets):
                q = src[g] == k
                if S[5] is not None and q.any(): solid[q] = tex(S[5], u[q]) > .5
            h = live[solid]; hit[h] = g[solid]; uv[h] = b[solid]; pos[h] = o[h] + D[h] * t[solid, None]
            live, t = live[~solid], t[~solid]; o[live] += D[live] * (t + 2e-4)[:, None]; left[live] -= t + 2e-4
        return hit, uv, pos
    D = np.broadcast_to(-Z, O.shape); hit, b, pos = trace(O, D, 1e9); q = hit >= 0; g = hit[q]; col = np.zeros((n, 3)); nor = np.zeros((n, 3)); sh = np.zeros(n)
    u = (UU[g] * b[q][..., None]).sum(1); c = np.zeros((len(g), 3))
    for k, S in enumerate(sets): w = src[g] == k; c[w] = tex(S[4], u[w]) * (S[6] if len(S) > 6 else 1)
    N = (NN[g] * b[q][..., None]).sum(1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; N *= np.where((N @ Z) < 0, -1, 1)[:, None]
    occ = np.zeros(len(g))
    for _ in range(ao):      # how much of the sky above and in front each point sees through the other leaves
        d = rs.normal(size=(len(g), 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); d = d + N * .6 + Y * .5; d /= np.linalg.norm(d, axis=1, keepdims=True); h, _, _ = trace(pos[q] + d * 3e-3, d, reach, 3); occ += h >= 0
    A = 1 - occ / max(ao, 1); col[q] = c; nor[q] = np.stack([N @ X, N @ Y, N @ Z], 1); sh[q] = A; cov = q.astype(float)
    f = lambda a: a.reshape(H, ss, W, ss, -1).mean((1, 3)); cv = f(cov); w = np.maximum(cv, 1e-6)
    return np.dstack([f(col) / w, cv])[::-1], (f(nor) / w)[::-1], (f(sh) / w)[::-1, :, 0]
