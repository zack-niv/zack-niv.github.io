#!/usr/bin/env python3
"""Builds the textured people (people_m.glb, people_f.glb + one atlas per person) out of CC0 MakeHuman data.
See README.md in this folder. Usage:
  python -I build.py --anny DIR --mh DIR --node-modules DIR --old DIR --out DIR [--work DIR] [--only NAME]"""
from scipy.spatial import cKDTree
import argparse, glob, gzip, json, os, struct, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from PIL import Image
import xatlas, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
import glb as G
from people import *

ap = argparse.ArgumentParser()
for a in ('anny', 'mh', 'node-modules', 'old', 'out'): ap.add_argument('--' + a, required=True)
ap.add_argument('--work', default='/tmp/people-work'); ap.add_argument('--png', help='also write the atlases as lossless PNG here (source for GPU-native compression)'); ap.add_argument('--rigs', default='mf'); ap.add_argument('--only'); ap.add_argument('--res', type=int, default=1024)
A = ap.parse_args(); os.makedirs(A.work, exist_ok=True); os.makedirs(A.out, exist_ok=True)
D = A.anny + '/data/mpfb2/'
rng = np.random.default_rng(7)
norm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
def log(*a): print(f'[{time.time()-T0:6.1f}]', *a, flush=True)
T0 = time.time()

# ------------------------------------------------------------------ files
def obj(p, groups=False):
    v, t, f, ft, g, cur = [], [], [], [], [], ''
    for l in open(p, errors='ignore'):
        s = l.split()
        if not s: continue
        if s[0] == 'v': v.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt': t.append([float(x) for x in s[1:3]])
        elif s[0] == 'g': cur = s[1]
        elif s[0] == 'f':
            q = [x.split('/') for x in s[1:]]
            a, b = [int(x[0]) - 1 for x in q], [int(x[1]) - 1 for x in q]
            for k in range(1, len(a) - 1): f.append((a[0], a[k], a[k + 1])); ft.append((b[0], b[k], b[k + 1])); g.append(cur)
    return np.array(v), np.array(t), np.array(f), np.array(ft), np.array(g)
BASE_V, BASE_T, BASE_F, BASE_FT, BASE_G = obj(D + '3dobjs/base.obj')
JOINT = {}
for l in open(D + '3dobjs/base.obj'):
    s = l.split()
    if s and s[0] == 'g': cur = s[1]
    elif s and s[0] == 'f' and cur.startswith('joint-'): JOINT.setdefault(cur, set()).update(int(x.split('/')[0]) - 1 for x in s[1:])

def target(p):
    d = np.zeros_like(BASE_V)
    with gzip.open(p, 'rt') as fh:
        for l in fh:
            s = l.split()
            if len(s) == 4 and s[0][0] != '#': d[int(s[0])] = [float(x) for x in s[1:]]
    return d
def body(P):
    v = BASE_V.copy(); g = {'m': 'male', 'f': 'female'}[P['g']]; T = D + 'targets/'
    ages = {'young': 1 - P['age'], 'old': P['age']}
    mus = {'minmuscle': max(0, 1 - 2 * P['muscle']), 'maxmuscle': max(0, 2 * P['muscle'] - 1)}; mus['averagemuscle'] = 1 - sum(mus.values())
    wei = {'minweight': max(0, 1 - 2 * P['weight']), 'maxweight': max(0, 2 * P['weight'] - 1)}; wei['averageweight'] = 1 - sum(wei.values())
    def add(p, w):
        nonlocal v
        if w <= 1e-4: return
        if os.path.exists(p): v = v + w * target(p)
        else: assert 'cup' in p or 'proportions' in p, p
    for a, wa in ages.items():
        add(f'{T}macrodetails/asian-{g}-{a}.target.gz', wa)
        for m, wm in mus.items():
            for w, ww in wei.items():
                n = f'{g}-{a}-{m}-{w}'; k = wa * wm * ww
                add(f'{T}macrodetails/universal-{n}.target.gz', k)
                add(f'{T}macrodetails/proportions/{n}-idealproportions.target.gz', k * .35)
                if g == 'female': add(f'{T}breast/{n}-mincup-averagefirmness.target.gz', k * .9)
    faces = dict(FACE) | (FACE_F if g == 'female' else {})
    for f, w in P.get('face', {}).items(): faces[f] = faces.get(f, 0) + w
    for f, w in faces.items():
        hits = glob.glob(T + f + '.target.gz'); assert hits, f
        for h in hits: v = v + w * target(h)
    return v

def shape(S):   # a face shape as offsets of the base mesh
    d = np.zeros_like(BASE_V)
    for f, w in S.items():
        hits = glob.glob(D + 'targets/' + f + '.target.gz'); assert hits, f
        for h in hits: d = d + w * target(h)
    return d
W_JSON = json.load(open(D + 'rigs/standard/weights.game_engine.json'))['weights']
# MakeHuman game-engine bone -> our bone, MakeHuman joint of our bone
BMAP = {'pelvis': 'Hips', 'spine_01': 'Abdomen', 'spine_02': 'Torso', 'spine_03': 'Chest', 'neck_01': 'Neck', 'head': 'Head'}
JMAP = {'Hips': 'joint-pelvis', 'Abdomen': 'joint-spine-4', 'Torso': 'joint-spine-2', 'Chest': 'joint-neck', 'Neck': 'joint-neck', 'Head': 'joint-head'}
for s, S in (('l', 'L'), ('r', 'R')):
    BMAP |= {f'clavicle_{s}': 'Shoulder' + S, f'upperarm_{s}': 'UpperArm' + S, f'lowerarm_{s}': 'LowerArm' + S, f'hand_{s}': 'Wrist' + S,
             f'thigh_{s}': 'UpperLeg' + S, f'calf_{s}': 'LowerLeg' + S, f'foot_{s}': 'Foot' + S, f'ball_{s}': 'Foot' + S}
    JMAP |= {'Shoulder' + S: f'joint-{s}-clavicle', 'UpperArm' + S: f'joint-{s}-shoulder', 'LowerArm' + S: f'joint-{s}-elbow', 'Wrist' + S: f'joint-{s}-hand',
             'UpperLeg' + S: f'joint-{s}-upper-leg', 'LowerLeg' + S: f'joint-{s}-knee', 'Foot' + S: f'joint-{s}-ankle'}
    for i, (a, B) in enumerate((('index', 'Index'), ('middle', 'Middle'), ('ring', 'Ring'), ('pinky', 'Pinky'))):
        for k in (1, 2, 3): BMAP[f'{a}_0{k}_{s}'] = f'{B}{k+1}{S}'; JMAP[f'{B}{k+1}{S}'] = f'joint-{s}-finger-{i+2}-{k}'
    for k in (1, 2, 3): BMAP[f'thumb_0{k}_{s}'] = f'Thumb{k}{S}'; JMAP[f'Thumb{k}{S}'] = f'joint-{s}-finger-1-{k}'

def mhclo(p):
    sc, ref, dele, mode = {}, [], [], ''
    for l in open(p, errors='ignore'):
        s = l.split()
        if not s or s[0][0] == '#': continue
        if s[0] in ('x_scale', 'y_scale', 'z_scale'): sc[s[0][0]] = (int(s[1]), int(s[2]), float(s[3]))
        elif s[0] == 'verts': mode = 'v'
        elif s[0] == 'delete_verts': mode = 'd'
        elif mode == 'v' and (s[0].isdigit()):
            ref.append(([int(s[0])] * 3, [1, 0, 0], [0, 0, 0]) if len(s) == 1 else ([int(x) for x in s[:3]], [float(x) for x in s[3:6]], [float(x) for x in s[6:9]]))
        elif mode == 'd' and (s[0].isdigit() or s[0] == '-'):
            i = 0
            while i < len(s):
                if i + 2 < len(s) and s[i + 1] == '-': dele += range(int(s[i]), int(s[i + 2]) + 1); i += 3
                else: dele.append(int(s[i])); i += 1
        elif mode == 'd': mode = ''
    return sc, [np.array(x) for x in zip(*ref)], dele

# ------------------------------------------------------------------ one person's pieces in MakeHuman's own A pose
class Piece:
    def __init__(s, name, v, t, f, ft, W, cls, tex, dens, **k): s.name, s.v, s.t, s.f, s.ft, s.W, s.cls, s.tex, s.dens = name, v, t, f, ft, W, cls, tex, dens; s.__dict__.update(k)
def image(p, mode='RGBA'): return np.asarray(Image.open(p).convert(mode)).astype(np.float32) / 255
def comps(n, f):
    P = np.arange(n)
    while True:
        m = P[f].min(1); Q = P.copy(); np.minimum.at(Q, f.ravel(), np.repeat(m, 3)); Q = Q[Q]
        if (Q == P).all(): return P
        P = Q

def fringe(h, body, bf, eye):
    """a light fringe: tapered strips from the crown's edge down the forehead to the brows, cut from the ragged ends of the hair's own picture"""
    r_ = np.random.default_rng(11); c = np.array([0, 0, eye[2] - .085]); sk = RayMeshIntersector(trimesh.Trimesh(body, bf, process=False)); hr = RayMeshIntersector(trimesh.Trimesh(h.v, h.f, process=False))
    def rad(I, th, y):
        d = np.stack([np.sin(th), 0 * th, np.cos(th)], -1); o = c + d * .5 + np.stack([0 * y, y, 0 * y], -1); loc, ri, _ = I.intersects_location(o, -d, multiple_hits=False); r = np.zeros(len(th)); r[ri] = .5 - np.linalg.norm(loc - o[ri], axis=1); return r
    # a rounder crown than the source's tent: every direction is pushed out to one egg, all layers of the hair by the same factor
    o_ = np.array([0, eye[1] + .015, c[2] + .005]); up = h.v[:, 1] > o_[1]; q_ = h.v - o_; ax = np.array([np.abs(q_[up & (q_[:, 1] < .04), 0]).max() * 1.0, q_[:, 1].max() * 1.02, np.abs(q_[up & (q_[:, 1] < .05), 2]).max() * .97]); r = np.linalg.norm(q_, axis=1); dr = q_ / r[:, None]; Re = 1 / np.sqrt(((dr / ax) ** 2).sum(1))
    nb = cKDTree(dr[up]).query_ball_point(dr, .16); Ro = np.array([r[up][n].max() if len(n) else 1. for n in nb]); k_ = np.clip(Re / Ro, 1, 1.25); k_ = 1 + (k_ - 1) * np.clip(q_[:, 1] / .05, 0, 1); h.v[:] = o_ + q_ * k_[:, None]; print('crown', ax.round(3), 'pushed up to', k_.max().round(3))
    hr = RayMeshIntersector(trimesh.Trimesh(h.v, h.f, process=False)); y0, y1 = eye[1] + .108, eye[1] + .013; S = 8; t = np.linspace(0, 1, S); V, T, F = [], [], []; h.nf0 = len(h.f)
    for layer, n in ((0, 22), (1, 17)):
        for i in range(n):
            th0 = np.radians(np.interp(i, [0, n - 1], [-60, 60])) + r_.uniform(-.03, .03); side = np.clip(abs(th0) / 1.04, 0, 1); end = y1 - .060 * side ** 3 + r_.uniform(-.004, .010) - .002 * layer; wd = r_.uniform(.10, .17) * (1 - .3 * layer); u0 = r_.uniform(.04, .24); bend = np.sign(th0) * (.05 + .10 * side) + r_.uniform(-.04, .04)
            yt = y0 + r_.uniform(-.014, .008) - .012 * side; y = yt + (end - yt) * t; mid = th0 * (.82 + .18 * t) + bend * t ** 2; w = wd * (1 - .88 * t ** 2.4) * np.interp(t, [0, .35], [.12, 1]) / 2; o = len(h.v) + sum(map(len, V)); ot = len(h.t) + sum(map(len, T)); P_ = []; U_ = []
            for s in (-1, 1):
                th = mid + s * w; r = np.maximum(rad(sk, th, y) + .0035 + .003 * layer + .004 * np.sin(np.pi * t), np.where(t < .55, rad(hr, th, y) + np.interp(t, [0, .2], [-.004, .0015]) + .0015 * layer, 0)); P_.append(np.stack([np.sin(th) * r, y, c[2] + np.cos(th) * r], -1)); U_.append(np.stack([np.full(S, u0 + (s + 1) / 2 * .045), 1 - (.50 + .482 * t)], -1))
            V.append(np.concatenate(P_)); T.append(np.concatenate(U_)); a = np.arange(S - 1); q = np.concatenate([np.stack([a, a + 1, a + S], 1), np.stack([a + 1, a + S + 1, a + S], 1)]); F.append((q + o, q + ot))
    k = sum(map(len, V)); h.v = np.concatenate([h.v] + V); h.t = np.concatenate([h.t] + T); h.f = np.concatenate([h.f] + [f for f, _ in F]); h.ft = np.concatenate([h.ft] + [f for _, f in F]); h.W = np.concatenate([h.W, np.zeros((k, h.W.shape[1]))])
def load_person(P, names):
    v = body(P); B = len(names); idx = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(v), B))
    for b, L in W_JSON.items():
        if b in BMAP and L: a = np.array(L); W[a[:, 0].astype(int), idx[BMAP[b]]] += a[:, 1]
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    J = {b: v[sorted(JOINT[j])].mean(0) for b, j in JMAP.items()}
    # the old rig's Chest sits high (bags and straps are placed from it): put ours there and share the ribcage between Torso and Chest
    J['Chest'] = J['Neck'] + (J['Torso'] - J['Neck']) * .42; a = np.clip((v[:, 1] - J['Torso'][1]) / (J['Chest'][1] - J['Torso'][1]) - .1, 0, 1); a = a * a * (3 - 2 * a)
    c, t = idx['Chest'], idx['Torso']; W[:, t], W[:, c] = W[:, t] * .5 + W[:, c] * (1 - a), W[:, c] * a; W[:, idx['Abdomen']] += np.maximum(0, 1 - W.sum(1)) * (W.sum(1) > .01)
    isbody = BASE_G == 'body'; bv = np.unique(BASE_F[isbody]); y0, y1 = v[bv, 1].min(), v[bv, 1].max()
    k = STATURE / (y1 - y0); off = np.array([0, y0, J['Neck'][2] * .5 + J['Hips'][2] * .5])
    fix = lambda q: (q - off) * k + [0, lift, 0]
    pieces, dele = [], set(); lift = 0.; hd = P.get('hd'); SH = np.stack([shape(SMILE), shape(CLOSED)], 1) * k if hd else None   # (vertex, shape, xyz)
    def fit(folder, kind, cls, dens, tex=None, **kw):
        d = f'{A.mh}/{kind}/{folder}/'; pc = glob.glob(d + '*.mhclo')[0]; sc, (r, w, o), de = mhclo(pc)
        cv, ct, cf, cft, _ = obj(d + [l.split()[1] for l in open(pc) if l.startswith('obj_file')][0])
        S = np.array([abs(v[sc[a][0], i] - v[sc[a][1], i]) / sc[a][2] if a in sc else 1 for i, a in enumerate('xyz')])
        p = np.einsum('ij,ijk->ik', w, v[r]) + o * S
        cw = np.maximum(np.einsum('ij,ijk->ik', w, W[r]), 0); cw /= np.maximum(cw.sum(1, keepdims=True), 1e-6)
        dele.update(de); tx = tex if tex is not None else image(sorted(glob.glob(d + '*diffuse*.png') + glob.glob(d + '*[0-9].png'))[0])
        ao, nm = glob.glob(d + '*_ao.png'), glob.glob(d + '*_normal.png')
        pieces.append(Piece(folder, fix(p), ct, cf, cft, cw, cls, tx, dens, ao=image(ao[0], 'L') if ao else None, nm=image(nm[0], 'RGB') if nm else None, **kw))
        if hd and kind == 'eyelashes': pieces[-1].d = np.einsum('ij,ijsk->isk', w, SH[r])
        return pieces[-1]
    for folder, cls, contrast in P['clothes']:
        c = fit(folder, 'clothes', None, 1.0, contrast=contrast)
        r = comps(len(c.v), c.f)[c.f[:, 0]]; u, n = np.unique(r, return_counts=True); order = u[np.argsort(-n)]
        c.cls = np.array([cls[min(list(order).index(x), len(cls) - 1)] for x in r])
        if 'skirt' in P.get('name', '').lower():   # a skirt hangs from both legs: blend left / right smoothly across the middle
            sk = np.unique(c.f[c.cls == BOTTOM]); x = c.v[sk, 0]; a = np.clip(x / .18 + .5, 0, 1); a = a * a * (3 - 2 * a)
            hp = np.array([v2 for v2 in fix(np.array([J['UpperLegL']]))])[0, 1]; leg = np.clip((hp + .06 - c.v[sk, 1]) / .16, 0, 1); hem = c.v[sk, 1].min(); axis = [fix(J[n + S][None])[0] for S in 'LR' for n in ('UpperLeg', 'LowerLeg')]
            w = np.zeros((len(sk), B)); w[:, idx['Hips']] = 1 - leg; w[:, idx['UpperLegL']] = leg * a; w[:, idx['UpperLegR']] = leg * (1 - a)
            t = np.clip((c.v[sk, 1] - hp) / .12, 0, 1)[:, None]; c.W[sk] = w * (1 - t) + c.W[sk] * t
    fit(P['shoes'], 'clothes', SHOES, .8, contrast=1.0)
    h = fit(P['hair'], 'hair', HAIR, 1.25)
    if P.get('fringe'): fringe(h, fix(v), BASE_F[isbody], fix(v[sorted(JOINT['joint-l-eye'])]).mean(0))
    hy = fix(J['Head'][None])[0, 1]; a = np.clip((h.v[:, 1] - (hy - .10)) / .12, 0, 1); h.W[:] = 0; h.W[:, idx['Head']] = a; h.W[:, idx['Chest']] = (1 - a) * .8; h.W[:, idx['Neck']] = (1 - a) * .2
    if P.get('blush') is not None:   # long hair lies on the jacket's back instead of sinking into it
        import scipy.spatial as sp
        g = pieces[0]; N = np.zeros_like(g.v); fn = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]])
        for i_ in range(3): np.add.at(N, g.f[:, i_], fn)
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); low = np.where(h.v[:, 1] < hy + .02)[0]; T = sp.cKDTree(g.v); base = h.v[low].copy()
        q = h.v[low]; o_ = q * [1, 1, 0] + [0, 0, -.5]   # the outermost cloth behind each point
        for r_ in range(len(q)):
            m_ = T.query_ball_point(q[r_], .14); m_ = [x for x in m_ if abs(g.v[x, 0] - q[r_, 0]) < .03 and abs(g.v[x, 1] - q[r_, 1]) < .03 and N[x, 2] < -.2]
            if m_ and q[r_, 2] < .0: q[r_, 2] = min(q[r_, 2], g.v[m_, 2].min() - .012)
        dz = q[:, 2] - base[:, 2]; K = sp.cKDTree(base); near_ = K.query(base, 9)[1]; h.v[low, 2] = base[:, 2] + np.minimum(dz, dz[near_].mean(1))   # keep neighbouring strands together
    lift = -min(p.v[:, 1].min() for p in pieces); hy += lift   # stand on the shoe soles
    for p in pieces: p.v[:, 1] += lift
    e = fit('low-poly', 'eyes', KEEP, 2.2, tex=image(A.mh + '/eyes/materials/brown_eye.png'))
    e.W[:] = 0; e.W[:, idx['Head']] = 1
    if P.get('lashes'): e = fit(P['lashes'], 'eyelashes', KEEP, 5.0); e.W[:] = 0; e.W[:, idx['Head']] = 1; e.lash = True
    brow = fit(P['brow'], 'eyebrows', None, 1); pieces.pop()
    keepv = np.ones(len(v), bool); keepv[sorted(dele)] = False
    m = isbody & keepv[BASE_F].any(1)
    sk = glob.glob(f"{A.mh}/skins/{P['skin']}/*diffuse*.png")[0]
    pieces.insert(0, Piece('skin', fix(v), BASE_T, BASE_F[m], BASE_FT[m], W, SKIN, image(sk), 1.0, ao=None, nm=None))
    if hd: pieces[0].d = SH
    if 'skirt' in P.get('name', '').lower():   # legs under a skirt: nothing far above the hem, and slimmer near it so that a stride does not push through
        s = pieces[0]; hem += lift
        n = s.v[:, 1]; k_ = 1 - .16 * np.clip((n - hem + .07) / .10, 0, 1); leg_ = (W[:, [idx[b + S] for S in 'LR' for b in ('UpperLeg', 'LowerLeg')]].sum(1) > .5)
        for i_, S in enumerate('LR'):
            a_, b_ = axis[i_ * 2] + [0, lift, 0], axis[i_ * 2 + 1] + [0, lift, 0]; m_ = leg_ & ((s.v[:, 0] > 0) == (S == 'L')); t_ = (s.v[m_, 1] - a_[1]) / (b_[1] - a_[1]); c_ = a_ + t_[:, None] * (b_ - a_)
            s.v[m_] = np.where(np.array([1, 0, 1], bool), c_ + (s.v[m_] - c_) * k_[m_, None], s.v[m_])
        g_ = s.v[s.f][..., 1].min(1); keep_ = ~((g_ > hem + .10) & leg_[s.f].all(1)); s.f, s.ft = s.f[keep_], s.ft[keep_]
    return dict(P=P, pieces=pieces, J={b: fix(j[None])[0] for b, j in J.items()}, brow=brow, hy=hy)

# ------------------------------------------------------------------ skeleton + clips
def minrot(a, b):
    a, b = norm(a), norm(b); c = np.cross(a, b); d = a @ b
    if d > .999999: return np.eye(3)
    K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); return np.eye(3) + K + K @ K / (1 + d)
def minrot_axis(a, t):
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
def arm_of(s, S): return [n for n in s.names if n[-1] == S and n[:4] in ('Uppe', 'Lowe', 'Wris', 'Inde', 'Midd', 'Ring', 'Pink', 'Thum') and 'Leg' not in n]
def quat(m):
    w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    if w > 1e-3: return np.array([(m[2, 1] - m[1, 2]) / (4 * w), (m[0, 2] - m[2, 0]) / (4 * w), (m[1, 0] - m[0, 1]) / (4 * w), w])
    i = np.argmax(np.diag(m)); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2
    q = np.zeros(4); q[i] = s / 4; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; q[3] = (m[k, j] - m[j, k]) / s; return q
ortho = lambda m: np.stack([norm(m[:, 0]), norm(m[:, 1]), norm(np.cross(norm(m[:, 0]), norm(m[:, 1])))], 1)

class NewRig:
    def __init__(s, old, J, g):
        s.old = old; s.names = [n for n in old.names if not n.startswith('PT')]; B = old.bind; s.g = g
        J = dict(J)
        for S in 'LR':   # metacarpal roots: at the wrist, like the old rig
            for f in ('Index', 'Middle', 'Ring', 'Pinky'): J[f'{f}1{S}'] = J['Wrist' + S] * .85 + J[f'{f}2{S}'] * .15
        J['Root'] = np.array([0, 0, 0.]); J['Body'] = np.array([0, (J['UpperLegL'][1] + J['UpperLegR'][1]) / 2 - .099, J['UpperLegL'][2]])
        s.J = J; s.R = {n: ortho(B[n][:3, :3]) for n in s.names}
        def al(n, c): return minrot(B[c][:3, 3] - B[n][:3, 3], J[c] - J[n])
        def frame(d, side): d = norm(d); u = norm(np.cross(d, side)); return np.stack([d, np.cross(u, d), u], 1)
        for S in 'LR':
            for n, c in (('UpperArm', 'LowerArm'), ('LowerArm', 'Wrist'), ('UpperLeg', 'LowerLeg'), ('LowerLeg', 'Foot')): s.R[n + S] = al(n + S, c + S) @ s.R[n + S]
            fr = lambda P: frame(P('Middle2' + S) - P('Wrist' + S), P('Index2' + S) - P('Pinky2' + S))
            H = fr(lambda n: J[n]) @ fr(lambda n: B[n][:3, 3]).T
            for n in ['Wrist'] + [f + '1' for f in ('Index', 'Middle', 'Ring', 'Pinky')]: s.R[n + S] = H @ s.R[n + S]
            for f in ('Index', 'Middle', 'Ring', 'Pinky', 'Thumb'):
                L = (2, 3, 4) if f != 'Thumb' else (1, 2, 3)
                for a, b in zip(L, L[1:]):
                    q = minrot(H @ (B[f'{f}{b}{S}'][:3, 3] - B[f'{f}{a}{S}'][:3, 3]), J[f'{f}{b}{S}'] - J[f'{f}{a}{S}']) @ H; s.R[f'{f}{a}{S}'] = q @ s.R[f'{f}{a}{S}']
                s.R[f'{f}{L[2]}{S}'] = q @ s.R[f'{f}{L[2]}{S}']
        s.parent = old.parent
        s.off = {n: (s.R[p].T @ (J[n] - J[p]) if (p := s.parent[n]) else J[n]) for n in s.names}
        s.step = {'m': (.105, .075), 'f': (.085, .055)}[g]
    def bind(s): return np.stack([np.block([[s.R[n], s.J[n][:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]) for n in s.names])
    def frame(s, clip, t):
        """world rotations / positions of the new skeleton for the old clip at time t: same bone rotations, legs re-solved"""
        o = s.old; W = o.pose(clip, t); B = o.bind; J = s.J
        leg = J['UpperLegL'][1]; k = leg / B['UpperLegL'][1, 3]
        R = {n: ortho(W[n][:3, :3]) for n in s.names}; P = {}
        for n in s.names:
            p = s.parent[n]
            P[n] = P[p] + R[p] @ s.off[n] if p and n not in ('Body', 'FootL', 'FootR') else J[n]
            if n == 'Body': P[n] = J['Body'] + k * (W['Body'][:3, 3] - B['Body'][:3, 3])
        # the old bodies were bulky, so their arms hang well clear of the hips: bring ours in (whole arm turned about the shoulder)
        a = np.radians({'m': 9, 'f': 11}[s.g])
        for S, sx in (('L', 1), ('R', -1)):
            c, d = np.cos(a * sx), np.sin(a * sx); Z = np.array([[c, d, 0], [-d, c, 0], [0, 0, 1]]); arm = arm_of(s, S)
            if clip == 'Walk':   # commuters swing their arms less than a game hero
                d_ = P['LowerArm' + S] - P['UpperArm' + S]; Z = minrot_axis(np.array([1., 0, 0]), .4 * np.arctan2(d_[2], -d_[1])) @ Z
            for n in arm: R[n] = Z @ R[n]
            for n in arm:
                if n != 'UpperArm' + S: P[n] = P[s.parent[n]] + R[s.parent[n]] @ s.off[n]
        for S, sx in (('L', 1), ('R', -1)):   # relaxed hands: fingers a little curled, forearms turned in while walking or chatting
            if clip in ('Wave',): continue
            chain = lambda n: [m for m in s.names if m == n or (m[:4] == n[:4] and m[-1] == S and len(n) == len(m) and n[-2].isdigit() and m[-2] > n[-2])]
            if clip in ('Walk', 'Idle'):
                ax = norm(P['Wrist' + S] - P['LowerArm' + S]); th = np.radians(32) * -sx
                for part, n0 in ((.4, 'LowerArm'), (.6, 'Wrist')):
                    q = minrot_axis(ax, th * part); todo = [m for m in arm_of(s, S) if n0 == 'LowerArm' and not m.startswith('Upper') or n0 == 'Wrist' and not m.startswith(('Upper', 'Lower'))]
                    for m in todo: R[m] = q @ R[m]
                for m in arm_of(s, S):
                    if not m.startswith('Upper'): P[m] = P[s.parent[m]] + R[s.parent[m]] @ s.off[m]
            fd = norm(P['Middle2' + S] - P['Wrist' + S]); palm = np.cross(fd, norm(P['Index2' + S] - P['Pinky2' + S])) * -sx
            for f, m in (('Index', .7), ('Middle', .9), ('Ring', 1.05), ('Pinky', 1.15), ('Thumb', .45)):
                for k_, ang in (((2, 15), (3, 20), (4, 12)) if f != 'Thumb' else ((2, 12), (3, 16))):
                    n = f'{f}{k_}{S}'; tip = R[n] @ s.R[n].T @ norm(s.J[n] - s.J[s.parent[n]]); ax = np.cross(tip, palm)
                    if np.linalg.norm(ax) < 1e-3: continue
                    q = minrot_axis(norm(ax), np.radians(ang * m))
                    for c_ in chain(n): R[c_] = q @ R[c_]
        moving = clip in ('Walk', 'Run'); over = 0
        for S, sx in (('L', 1), ('R', -1)):
            sole = np.array([sx * s.step[moving], 0, J['Foot' + S][2]]); d = R['Foot' + S] @ s.R['Foot' + S].T
            ank = sole + k * (W['Foot' + S][:3, 3] - B['Foot' + S][:3, 3]) * [.5 if moving else 1, 1, 1] + d @ np.array([0, J['Foot' + S][1], 0])
            hip = P['UpperLeg' + S]; l1 = np.linalg.norm(J['LowerLeg' + S] - J['UpperLeg' + S]); l2 = np.linalg.norm(J['Foot' + S] - J['LowerLeg' + S])
            h0, k0, f0 = (W[n + S][:3, 3] for n in ('UpperLeg', 'LowerLeg', 'Foot'))
            ax = ank - hip; D = np.linalg.norm(ax); over = max(over, D - (l1 + l2) * .9995); D = min(D, (l1 + l2) * .9995); ax = norm(ax)
            pole = k0 - h0; pole = pole - ax * (pole @ ax); pole = norm(pole + np.array([0, 0, .02])); pole = norm(pole - ax * (pole @ ax))
            c = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D); kn = hip + ax * l1 * c + pole * l1 * np.sqrt(max(0, 1 - c * c)); ank = hip + ax * D
            oldax = lambda n, c: R[n + S] @ s.R[n + S].T @ (J[c + S] - J[n + S])
            R['UpperLeg' + S] = minrot(oldax('UpperLeg', 'LowerLeg'), kn - hip) @ R['UpperLeg' + S]
            R['LowerLeg' + S] = minrot(oldax('LowerLeg', 'Foot'), ank - kn) @ R['LowerLeg' + S]
            P['LowerLeg' + S] = kn; P['Foot' + S] = ank
        s.over = max(getattr(s, 'over', 0), over)
        return R, P
    def clips(s, fps=20):
        out = {}
        for name, tr in s.old.anims.items():
            dur = max(float(v[0][-1]) for v in tr.values()); n = max(8, round(dur * fps)); ts = np.linspace(0, dur, n + 1)
            q = {b: np.zeros((n + 1, 4)) for b in s.names}; p = {b: np.zeros((n + 1, 3)) for b in ('Body', 'FootL', 'FootR')}
            for i, t in enumerate(ts):
                R, P = s.frame(name, t)
                for b in s.names:
                    pa = s.parent[b]; x = quat(R[pa].T @ R[b] if pa else R[b]); q[b][i] = -x if i and x @ q[b][i - 1] < 0 else x
                    if b in p: p[b][i] = R[pa].T @ (P[b] - P[pa])
            out[name] = (ts, q, p)
        return out

# ------------------------------------------------------------------ helpers on triangle soups
def rays(tm, o, d, n=None):
    return RayMeshIntersector(tm) if tm is not None else None
def hemi(n, count):
    u, a = (np.arange(count) + .5) / count, np.arange(count) * 2.399963; r = np.sqrt(u); L = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - u)], 1)
    t = norm(np.cross(n, np.where(np.abs(n[:, :1]) < .9, [[1., 0, 0]], [[0, 1., 0]]))); b = np.cross(n, t); return np.einsum('kj,ijl->ikl', L, np.stack([t, b, n], 1))
def bilinear(im, uv):
    h, w = im.shape[:2]; x = (uv[:, 0] % 1) * w - .5; y = (1 - uv[:, 1] % 1) * h - .5; x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = (x - x0)[:, None]; fy = (y - y0)[:, None]
    g = lambda a, b: im[np.clip(b, 0, h - 1), np.clip(a, 0, w - 1)].reshape(len(uv), -1)
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy
def vnormals(v, f):
    n = np.zeros_like(v); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return norm(n)
def simplify(items):
    """items: list of (pos, nor, uv, idx, targetTris, opts) -> list of idx (vertices are kept)"""
    with open(A.work + f'/{A.rigs}.in', 'wb') as fh:
        fh.write(struct.pack('<I', len(items)))
        for p, n, u, f, t, sl in items: fh.write(struct.pack('<IIII', len(p), len(f) * 3, int(t), sl)); fh.write(np.hstack([p, n, u]).astype('<f4').tobytes()); fh.write(f.astype('<u4').tobytes())
    subprocess.run(['node', HERE + '/simplify.mjs', A.node_modules, A.work + f'/{A.rigs}.in', A.work + f'/{A.rigs}.out'], check=True)
    b = np.fromfile(A.work + f'/{A.rigs}.out', '<u4'); out = []; o = 0
    for _ in items: n = b[o]; out.append(b[o + 1:o + 1 + n].reshape(-1, 3).astype(int)); o += 1 + n
    return out

# ------------------------------------------------------------------ person -> corner-split mesh, atlas, LODs
def build(name, H, rig, old):
    P, pcs = H['P'], H['pieces']; res = A.res; names = rig.names; hd = P.get('hd'); lash = lambda p: getattr(p, 'lash', False)
    # warp this body onto the shared joints of its rig (they differ by a centimetre or two)
    dJ = np.stack([rig.J[n] - H['J'][n] if n in H['J'] else np.zeros(3) for n in names])
    for p in pcs: p.v = p.v + p.W @ dJ
    H['brow'].v = H['brow'].v + H['brow'].W @ dJ
    # shoe soles on the floor
    sh = next(p for p in pcs if np.isscalar(p.cls) and p.cls == SHOES); dy = sh.v[:, 1].min()
    for p in pcs: p.v[:, 1] -= dy * np.clip((.45 - p.v[:, 1]) / .3, 0, 1)
    log(name, 'sole shift %.3f' % dy)
    for p in pcs:
        p.n = vnormals(p.v, p.f)
        if hd and np.isscalar(p.cls) and p.cls == HAIR:   # the crown is shaded as one smooth form, not strip by strip
            c = H['J']['Head'] + [0, .075, .0]; r = norm((p.v - c) * [1, 1, .85]); t = (.75 * np.clip((p.v[:, 1] - c[1] + .06) / .08, 0, 1))[:, None]; s_ = np.sign((p.n * r).sum(1, keepdims=True)); p.n = norm(p.n * (1 - t) + r * np.where(s_ == 0, 1, s_) * t)
        p.cl = np.full(len(p.f), p.cls) if np.isscalar(p.cls) else p.cls
    if hd: q = pcs[1].v; y_ = H['J']['Neck'][1] + .022; q[:, 1] = np.where(q[:, 1] > y_, y_ + (q[:, 1] - y_) * .25, q[:, 1])   # a corner of the collar stood up beside her neck like a loose scrap
    if hd:   # where her eyes are (left one; the other is its mirror image) and how big: the game draws them
        e = next(p for p in pcs if p.name == 'low-poly').v; q = e[e[:, 0] > 0]; H['eye'] = [*((q.min(0) + q.max(0)) / 2), (q.max(0) - q.min(0)).max() / 2]; s = pcs[0].v; m_ = np.argsort(-np.abs(pcs[0].d[:, 0, 0]))[:30]; H['mouth'] = s[m_].mean(0); log(name, 'eye', np.round(H['eye'], 4), 'mouth', H['mouth'].round(4))
        s = pcs[0]; m_ = H['mouth']; X = np.linspace(-.027, .027, 10); new = []   # something behind the lips: they never quite touch, and the light came through
        for x in X: c_ = np.where((np.abs(s.v[:, 0] - x) < .003) & (np.abs(s.v[:, 1] - m_[1] + .002) < .007) & (s.v[:, 2] > m_[2] - .03) & np.isin(np.arange(len(s.v)), s.f))[0]; new.append(c_[s.v[c_, 2].argmax()])
        new = np.array(new); o, ot, n_ = len(s.v), len(s.t), len(X); zb = s.v[new, 2] - .008 - .003 * (np.abs(X) / .027) ** 2; ys = m_[1] - .001 - .0040 * np.clip(1 - (X / .02) ** 2, 0, 1)
        s.v = np.concatenate([s.v, *(np.stack([X, ys + dy, zb], 1) for dy in (-.0045, .0045))]); s.t = np.concatenate([s.t, *(np.stack([.9 + X, np.full(n_, .9 + dy)], 1) for dy in (-.0045, .0045))]); s.W = np.concatenate([s.W, s.W[new], s.W[new]]); s.d = np.concatenate([s.d, s.d[new], s.d[new]])
        a = np.arange(n_ - 1); q = np.concatenate([np.stack([a, a + 1, a + n_], 1), np.stack([a + 1, a + n_ + 1, a + n_], 1)]); s.f = np.concatenate([s.f, q + o]); s.ft = np.concatenate([s.ft, q + ot]); s.cl = np.full(len(s.f), SKIN); s.n = vnormals(s.v, s.f); H['behind'] = (X, zb)
    mask, cap = face_mask(H, pcs, names), cap_fit(H, pcs)
    # hair: transparent card corners must not hide the scalp
    solid = []
    for p in pcs:
        if lash(p): continue
        a = np.ones(len(p.f)) if p.name in ('skin', 'low-poly') else bilinear(p.tex[..., 3:], p.t[p.ft].mean(1))[:, 0]
        solid.append(p.v[p.f[a > .9]] if not (np.isscalar(p.cls) and p.cls == HAIR) else p.v[p.f[a > .95]])
    soup = np.concatenate(solid); occ = RayMeshIntersector(trimesh.Trimesh(soup.reshape(-1, 3), np.arange(len(soup) * 3).reshape(-1, 3), process=False))
    # drop what nobody can see (skin under clothes, linings, scalp under hair, mouth cavity)
    for p in pcs:
        c = p.v[p.f]; fn = norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])); vis = np.zeros(len(p.f))
        for bc in ((.34, .33, .33), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8)):
            o = np.einsum('k,ikj->ij', bc, c) + fn * 6e-4; d = hemi(fn, 40); hit = occ.intersects_any(np.repeat(o, 40, 0), d.reshape(-1, 3)); vis = np.maximum(vis, 1 - hit.reshape(-1, 40).mean(1))
        k = vis > (.03 if p.name != 'skin' else .05)
        if p.name == 'skin': k |= (vis > 0) & (c[..., 1].mean(1) > H['hy'] - .06) & (c[..., 2].mean(1) > H['J']['Head'][2] + .03)   # never cut holes in the face, whatever the fringe
        if P.get('hd') and p.name == 'low-poly': k[:] = p.n[p.f].mean(1)[:, 2] > -.2   # the whole ball: the corners of the lids reach further than the part one sees from the front
        if lash(p): k[:] = p.v[p.f][..., 1].mean(1) > H['eye'][1]   # the upper ones: lower lashes are single pixels at a metre
        if hd and p.name == 'skin':   # the lips meet over a real mouth, not over a gap: keep what lies up to 15 mm behind them
            lip = p.v[p.f[(np.abs(c[..., 0]).max(1) < .012) & (np.abs(c[..., 1].mean(1) - H['mouth'][1]) < .012)]][..., 2].max(); k |= (np.abs(c[..., 0]).max(1) < .042) & (np.abs(c[..., 1].mean(1) - H['mouth'][1]) < .03) & (c[..., 2].mean(1) > lip - .028)
        if p.name == 'skin' and (~k).any():   # a stray hidden triangle is not worth a hole in the neck
            fr = p.f[~k]; r = comps(len(p.v), fr)[fr[:, 0]]; u, i_, n_ = np.unique(r, return_inverse=True, return_counts=True); k[np.where(~k)[0][n_[i_] < 60]] = True
        if hasattr(p, 'nf0'): p.scalp = np.where(np.arange(len(p.f))[k] < p.nf0)[0]   # (the fringe casts no hairline shade)
        p.f, p.ft, p.cl = p.f[k], p.ft[k], p.cl[k]; p.kept = k.mean()
    log(name, 'visible', {p.name: f'{len(p.f)}/{p.kept:.2f}' for p in pcs})
    # near LOD: simplify every piece on its own, seams kept
    budget = {'skin': 2500, 'hair': 3300 if hd else 1400, 'eye': 900 if hd else 90, 'lash': 400, 'shoe': 700, 'cloth': 2900}
    M = []
    for p in pcs:
        key = p.f.astype(np.int64) * (len(p.t) + 1) + p.ft; u, inv = np.unique(key, return_inverse=True); vi, ti = u // (len(p.t) + 1), u % (len(p.t) + 1); inv = inv.reshape(-1, 3)
        M.append([p, vi, ti, inv])
    kind = lambda p: 'lash' if lash(p) else 'skin' if p.name == 'skin' else 'eye' if p.name == 'low-poly' else 'hair' if np.isscalar(p.cls) and p.cls == HAIR else 'shoe' if np.isscalar(p.cls) else 'cloth'
    items = []; ref = []
    for m in M:
        p, vi, ti, f = m; K = kind(p); parts = [np.ones(len(f), bool)]; bud = [budget[K]]; opts = [0, 0, 0]
        if K == 'skin':   # the face gets most of the skin budget, hands the rest
            y = p.v[vi][f][:, :, 1].mean(1); z = p.v[vi][f][:, :, 2].mean(1); x = np.abs(p.v[vi][f][:, :, 0].mean(1)); hd = (y > H['hy'] - .30) & (x < .2)   # split below the collar: separate parts do not share their border vertices
            hand = x > .3; parts = [hd, hand & ~hd, ~hd & ~hand]; n = [q.sum() for q in parts]; bud = [3000 if P.get('hd') else 1580, 860, 200 if n[2] else 0]
            if P.get('hd'):   # the mouth keeps every triangle (reduced, the lips tear open), the face around it keeps its edge
                mth = hd & (x < .033) & (np.abs(y - H['mouth'][1] + .002) < .015) & (z > H['mouth'][2] - .035); parts = [hd & ~mth, mth] + parts[1:]; bud = [2700, int(mth.sum())] + bud[1:]; opts = [3, 4, 0, 0]
        if K == 'cloth': bud = [budget[K]]
        for q, b, sl in zip(parts, bud, opts):
            if q.any(): items.append((p.v[vi], p.n[vi], p.t[ti], f[q], b, sl)); ref.append(m)
    res_ = simplify(items); near = {}
    for m, f in zip(ref, res_): near.setdefault(id(m), []).append(f)
    verts = []; o = 0; F = []; FC = []
    for m in M:
        p, vi, ti, f0 = m; f = np.concatenate(near[id(m)]); pc = M.index(m)
        cls = np.full(len(p.v), -1); cls[p.f.ravel()] = np.repeat(p.cl, 3)
        verts.append((p.v[vi], p.n[vi], p.t[ti], p.W[vi], cls[vi], np.full(len(vi), pc), (p.d[vi] if hasattr(p, 'd') else np.zeros((len(vi), 2, 3))))); F.append(f + o); o += len(vi)
    V, N, UV, Wt, CL, PC, DS = (np.concatenate(x) for x in zip(*verts)); F = np.concatenate(F)
    log(name, 'near tris', len(F), {p.name: int((PC[F[:, 0]] == i).sum()) for i, p in enumerate(pcs)})
    # ---- atlas: every UV island keeps its shape, scaled to a common texel density (the face gets more)
    cid = comps(len(V), F); dens = np.ones(len(F)); a3 = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 2
    d1, d2 = UV[F[:, 1]] - UV[F[:, 0]], UV[F[:, 2]] - UV[F[:, 0]]; a2 = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / 2
    fp = PC[F[:, 0]]; scl = np.ones(len(F)); fc = cid[F[:, 0]]
    ctr = V[F].mean(1); sk = fp == 0; face = sk & (ctr[:, 1] > H['hy'] - .06) & (N[F].mean(1)[:, 2] > -.1)
    for c in np.unique(fc):
        q = fc == c; p = pcs[fp[q][0]]; k = p.dens * ((P.get('hd') or 2.0) if (face & q).sum() > .3 * q.sum() else 1); scl[q] = k * np.sqrt(a3[q].sum() / max(a2[q].sum(), 1e-12))
    vs = np.ones(len(V)); vs[F.ravel()] = np.repeat(scl, 3); uvm = (UV * vs[:, None]).astype(np.float32)
    used = np.unique(F); mp = np.full(len(V), -1); mp[used] = np.arange(len(used))
    def pack(tpu):
        a = xatlas.Atlas(); a.add_uv_mesh((uvm[used] * 1000).astype(np.float32), mp[F].astype(np.uint32)); co = xatlas.ChartOptions(); co.use_input_mesh_uvs = True; po = xatlas.PackOptions(); po.resolution = res; po.padding = 8; po.texels_per_unit = tpu / 1000; po.rotate_charts = True; po.bruteForce = False; po.bilinear = True
        a.generate(co, po); return a
    lo, hi = 50., 2500.
    for _ in range(11):
        mid = np.sqrt(lo * hi); a = pack(mid)
        if a.atlas_count == 1 and max(a.width, a.height) <= res: lo = mid
        else: hi = mid
    a = pack(lo); vm, fi, au = a[0]; log(name, 'atlas px/m %.0f' % lo, 'util %.2f' % a.utilization, 'charts', a.chart_count, a.width, a.height)
    # rebuild vertices after packing; keep 8x8 px in the last corner for the untextured accessories
    src = used[vm]; V, N, UV, Wt, CL, PC, CH = V[src], N[src], UV[src], Wt[src], CL[src], PC[src], cid[src]; DS = DS[src]; F = fi.astype(int); AT = au * [a.width / res, a.height / res]
    # ---- bake
    ha = np.ones(len(F)); hp = [i for i, p in enumerate(pcs) if np.isscalar(p.cls) and p.cls == HAIR][0]; q = PC[F[:, 0]] == hp; ha[q] = bilinear(pcs[hp].tex[..., 3:], UV[F[q]].mean(1))[:, 0]
    F2 = F[(ha > .8) & ~np.isin(PC[F[:, 0]], [i for i, p in enumerate(pcs) if lash(p)])]; occ = RayMeshIntersector(trimesh.Trimesh(V[F2].reshape(-1, 3), np.arange(len(F2) * 3).reshape(-1, 3), process=False))
    atlas, mats = bake(name, H, pcs, V, N, UV, AT, F, PC, CL, occ, res)
    # ---- LODs 1, 2: weld by position, simplify, then take the texture coordinates back from the near mesh island by island
    lods = [dict(V=V, N=N, AT=AT, W=Wt, CL=CL, F=F)]
    il = [i for i, p in enumerate(pcs) if lash(p)]
    lods += far_lods(name, V, N, AT, Wt, CL, F[(ha > .5) & ~np.isin(PC[F[:, 0]], il)], PC)
    if P.get('hd'): lods[0]['D'] = DS; lods[0]['CL'] = np.where(np.isin(PC, il), HAIR, CL)   # lashes take the hair's colour
    for L, m in zip(lods, mask + [None]):
        L['PT'] = np.zeros(len(L['V']), np.uint8)
        if m is None: continue
        o = len(L['V']); mv, mn, mw, mf = m; L.update(D=np.concatenate([L['D'], np.zeros((len(mv), 2, 3))])) if 'D' in L else 0; L['F'] = np.concatenate([L['F'], mf + o]); L['V'] = np.concatenate([L['V'], mv]); L['N'] = np.concatenate([L['N'], mn]); L['W'] = np.concatenate([L['W'], mw])
        L['AT'] = np.concatenate([L['AT'], np.zeros((len(mv), 2))]); L['CL'] = np.concatenate([L['CL'], np.zeros(len(mv), int)]); L['PT'] = np.concatenate([L['PT'], np.full(len(mv), MASK_PART, np.uint8)])
    return dict(name=name, lods=lods, mats=mats, atlas=atlas, cap=cap, eye=H.get('eye'))

MASK_PART = 20   # looks.js BIT.MASK + 1: the crowd shows it per person
def face_mask(H, pcs, names):
    """a cloth face mask draped over this person's own face (grid, ray cast from the front), with ear loops: [near, mid]"""
    p = pcs[0]; v = p.v; ey = next(q for q in pcs if q.name == 'low-poly').v[:, 1].mean(); q = (np.abs(v[:, 0]) < .012) & (v[:, 1] > ey - .075) & (v[:, 1] < ey - .025); tip = v[q][v[q][:, 2].argmax()]
    skin = RayMeshIntersector(trimesh.Trimesh(v, p.f, process=False)); W = np.zeros((1, len(names))); W[0, names.index('Head')] = 1; ear = H['J']['Head'][2] - .002; out = []
    for nx, ny, off in ((13, 9, .007), (7, 5, .009)):
        u, t = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(0, 1, ny)); half = np.interp(t, [0, .3, .7, 1], [.040, .060, .060, .040]); w = np.stack([u * half, tip[1] + .020 - t * .094, np.full(u.shape, tip[2] + .1)], -1)
        loc, ri, _ = skin.intersects_location(w.reshape(-1, 3), np.tile([0, 0, -1.], (nx * ny, 1)), multiple_hits=True); z = np.full(nx * ny, -9.); np.maximum.at(z, ri, loc[:, 2]); z = z.reshape(ny, nx)
        for k in range(1, ny): z[k] = np.where(z[k] < z[k - 1] - .022, z[k - 1] - .008, z[k])   # past the jaw: hang on instead of falling onto the neck
        z0 = z.copy()
        for _ in range(12):   # cloth spans the hollows but never sinks into the face
            e = np.pad(z, 1, mode='edge'); a = (e[:-2, 1:-1] + e[2:, 1:-1] + e[1:-1, :-2] + e[1:-1, 2:]) / 4; z = np.where((np.abs(u) == 1), z, np.maximum(z0, a))
        w[..., 2] = z + np.where(np.abs(u) == 1, .009, off); i = np.arange(nx * ny).reshape(ny, nx); a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel()
        V, F = [w.reshape(-1, 3)], [np.concatenate([np.stack([a, c, b], 1), np.stack([b, c, d], 1)])]; o = nx * ny
        if nx > 9:
            for sx, col in ((-1, 0), (1, nx - 1)):
                for row in (1, ny - 2):
                    s = w[row, col]; P = []
                    for t_ in np.linspace(0, 1, 5):
                        y, z_ = s[1] + (tip[1] + .008 - s[1]) * t_ * .7, s[2] + (ear - s[2]) * t_; loc, _, _ = skin.intersects_location([[0, y, z_]], [[float(sx), 0, 0]], multiple_hits=True); x = np.abs(loc[:, 0]).max() if len(loc) and t_ else abs(s[0]); P.append([sx * (x + .002), y, z_])
                    P = np.array(P); V.append(np.concatenate([P + [0, .0013, 0], P - [0, .0013, 0]])); q = np.concatenate([[[i_, i_ + 1, i_ + 5], [i_ + 1, i_ + 6, i_ + 5]] for i_ in range(4)]); F.append((q if sx < 0 else q[:, ::-1]) + o); o += 10
        V, F = np.concatenate(V), np.concatenate(F); out.append((V, vnormals(V, F), np.repeat(W, len(V), 0), F))
    return out
def cap_fit(H, pcs):
    pts = np.concatenate([p.v[np.unique(p.f)] for p in pcs if p.name == 'skin' or (np.isscalar(p.cls) and p.cls == HAIR)]); y = np.percentile(pts[pts[:, 1] > H['hy']][:, 1], 99.5); b = y - .088; q = pts[(pts[:, 1] > b - .004) & (pts[:, 1] < y)]; J = H['J']['Head']
    x = np.percentile(np.abs(q[:, 0]), 98); z0, z1 = np.percentile(q[:, 2], [2, 98]); return [b - J[1], y - b, x, (z1 - z0) / 2, (z0 + z1) / 2 - J[2]]

def far_lods(name, V, N, AT, Wt, CL, F, PC):
    key = np.round(V * 2e4).astype(np.int64); key = np.hstack([key, CL[:, None]]); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    v, w, cl = V[first], Wt[first], CL[first]; f = inv[F]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; n = vnormals(v, f)
    isle = comps(len(V), F)[F[:, 0]]; tc = V[F].mean(1); tn = norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])); tcl = CL[F[:, 0]]
    out = []
    for target, sl in ((1500, 1), (420, 2)):
        share = {SKIN: .2, HAIR: .14, TOP: .3, BOTTOM: .22, SHOES: .1, INNER: .03, KEEP: .01}; have = {c: s for c, s in share.items() if (cl[f[:, 0]] == c).any() and not (c in (KEEP, INNER) and sl == 2)}
        tot = sum(have.values()); it = [(v, n, np.zeros((len(v), 2)), f[cl[f[:, 0]] == c], target * s / tot, sl) for c, s in have.items()]
        g = np.concatenate(simplify(it)); c = v[g]; gc = c.mean(1); gn = norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])); gcl = cl[g[:, 0]]
        rows = {}; NF = np.zeros_like(g); L = []
        for i in range(len(g)):
            cand = np.where(tcl == gcl[i])[0]; d = ((tc[cand] - gc[i]) ** 2).sum(1) + .004 * (1 - tn[cand] @ gn[i]); t = cand[np.argmin(d)]; I = isle[t]; ti = np.where(isle == I)[0]
            for k in range(3):
                key2 = (g[i, k], I)
                if key2 not in rows: rows[key2] = len(L); L.append((g[i, k], closest_uv(v[g[i, k]], V, F[ti], AT)))
                NF[i, k] = rows[key2]
        s = np.array([x[0] for x in L]); vn = vnormals(v, g)
        out.append(dict(V=v[s], N=norm(n[s] * .6 + vn[s] * .4), AT=np.array([x[1] for x in L]), W=w[s], CL=cl[s], F=NF)); log(name, 'lod', len(NF), 'tris', len(s), 'verts')
    return out
def closest_uv(p, V, f, AT):
    a, b, c = V[f[:, 0]], V[f[:, 1]], V[f[:, 2]]; ab, ac, ap_ = b - a, c - a, p - a
    d00, d01, d11 = (ab * ab).sum(1), (ab * ac).sum(1), (ac * ac).sum(1); d20, d21 = (ap_ * ab).sum(1), (ap_ * ac).sum(1); den = np.maximum(d00 * d11 - d01 * d01, 1e-14)
    y, z = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den; bc = np.maximum(np.stack([1 - y - z, y, z], 1), 0); bc /= bc.sum(1, keepdims=True)
    q = np.einsum('ik,ikj->ij', bc, V[f]); i = np.argmin(((q - p) ** 2).sum(1)); return bc[i] @ AT[f[i]]

exec(open(HERE + '/bake.py').read())
exec(open(HERE + '/write.py').read())
main()
