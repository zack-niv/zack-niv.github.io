"""Food and tableware made from nothing but numbers, for pack_dine.py.
Two ways: (a) a piece = a surface P(u, v) with crumbs and folds as real relief, its picture baked from that relief; (b) a dish = thousands of small parts (grains of rice, noodles, slices)
photographed from straight above by a small ray tracer: colour, soft shadow, gloss, height. In the game the dish is that height field, a few hundred triangles, with the photograph on it."""
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh

def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff) / 65535.
def noise(P, f, s=0):
    """smooth value noise 0..1 at points P (metres), f cells per metre"""
    q = np.asarray(P, float) * f + 1000.; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + _h(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c, s) * np.where(a, t[..., 0], 1 - t[..., 0]) * np.where(b, t[..., 1], 1 - t[..., 1]) * np.where(c, t[..., 2], 1 - t[..., 2])
    return o
def fbm(P, f, o=4, s=0): return sum(noise(P, f * 2 ** k, s + k) / 2 ** k for k in range(o)) / sum(1 / 2 ** k for k in range(o))
def blobs(P, f, s=0, r=.6):
    """round bumps, one per cell, of random size: bubbles and crumbs. 0..1"""
    q = np.asarray(P, float) * f + 1000.; i = np.floor(q).astype(np.int64); o = np.zeros(q.shape[:-1])
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                I, J, K = i[..., 0] + a, i[..., 1] + b, i[..., 2] + c; d2 = (q[..., 0] - I - _h(I, J, K, s)) ** 2 + (q[..., 1] - J - _h(I, J, K, s + 1)) ** 2 + (q[..., 2] - K - _h(I, J, K, s + 2)) ** 2
                R = r * (.35 + .65 * _h(I, J, K, s + 3)); o = np.maximum(o, np.sqrt(np.maximum(1 - d2 / R ** 2, 0)) * R / r)
    return o
mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
C = lambda *c: (np.array(c, float) / 255) ** 2.2
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def onb(n):
    s = np.where(n[:, 2] >= 0, 1., -1.); a = -1 / (s + n[:, 2]); b = n[:, 0] * n[:, 1] * a; return np.stack([1 + s * n[:, 0] ** 2 * a, s * b, -s * n[:, 0]], 1), np.stack([b, s + n[:, 1] ** 2 * a, -n[:, 1]], 1)
def ao(sc, P, N, rng, m=48, reach=.06, up=0.):
    """how much of the sky a point sees, cosine weighted"""
    t, b = onb(N); o = np.zeros(len(P)); O = (P + N * 2e-4).astype(np.float32)
    for i in range(m):
        u, v = (i + rng.random(len(P))) / m, (i * .618034 + rng.random(len(P))) % 1; r = np.sqrt(u); d = t * (r * np.cos(6.28319 * v))[:, None] + b * (r * np.sin(6.28319 * v))[:, None] + N * np.sqrt(1 - u)[:, None]
        o += sc.run(O, d.astype(np.float32), dists=np.full(len(P), reach, np.float32), query='OCCLUDED') == -1
    return o / m
def scene(V): s = rtcs.EmbreeScene(); TriangleMesh(s, V.astype(np.float32)); return s

# ---- (a) one piece ----------------------------------------------------------------------------------------------
def piece(f, n=256, seg=(256, 256), seed=0, floor=True, depth=.55, gloss=.12):
    """f(u, v) -> base point, colour function(P, N, relief) ; returns P, N, U, I (dense) and its picture"""
    w, h = seg; u, v = np.meshgrid(np.arange(w + 1) / w, np.arange(h + 1) / h); P, col = f(u, v); idx = np.arange((w + 1) * (h + 1)).reshape(h + 1, w + 1); a, b, c, d = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel()
    I = np.stack([a, c, b, b, c, d], 1).reshape(-1, 3); p = P.reshape(-1, 3); F = p[I]; fn = np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]); N = np.zeros_like(p); [np.add.at(N, I[:, k], fn) for k in range(3)]
    N = N.reshape(h + 1, w + 1, 3); s = N[:, 0] + N[:, -1]; N[:, 0] = N[:, -1] = s; N = unit(N); cen = p.mean(0)
    if (N.reshape(-1, 3) * (p - cen)).sum() < 0: I = I[:, ::-1]; N = -N
    rng = np.random.default_rng(seed); q = N.reshape(-1, 3); A = ao(scene(p[I]), p, q, rng, 40, .03).reshape(h + 1, w + 1)
    c = col * (1 - depth + depth * A)[..., None] ** 1.3 * 1.12; hl = np.clip((q @ unit(np.array([.35, .85, .4]))).reshape(h + 1, w + 1), 0, 1) ** 24 * gloss; c = c + hl[..., None] * A[..., None]
    im = Image.fromarray((np.clip(c[:h, :w], 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((n, n), Image.LANCZOS)
    return P.reshape(-1, 3), q, np.stack([u.ravel(), v.ravel()], 1), I.ravel().astype(np.uint32), im
def batter(P, N, amp=.0032, s=0, thin=None):
    """relief and colour of a tempura coat: frothy, crisp beads, darker where it stands up into the hot oil. thin 0..1: where the food shines through"""
    e = .6 * fbm(P, 90, 3, s) + .4 * fbm(P, 260, 3, s + 9); b = blobs(P, 170, s + 20, .75) ** .8; b2 = blobs(P, 420, s + 30, .7); g = blobs(P, 75, s + 50, .55) * (noise(P, 30, s + 60) > .45)
    r = (e - .5) * 1.1 + b * .75 + b2 * .32 + g * 1.1; k = np.clip((r - .15) / 1.5, 0, 1); q = fbm(P, 45, 3, s + 70)
    c = mix(C(252, 208, 118), C(232, 160, 58), .15 + (q - .42) * 2.2); c = mix(c, C(204, 118, 30), np.clip((q - .56) * 4, 0, .75)); c = mix(c, C(255, 230, 160), b2 * k * .9); c = mix(c, C(178, 104, 36), np.clip(g - .55, 0, 1) * .9)
    c = c * (.74 + .5 * k)[..., None]; t = None if thin is None else np.clip(thin, 0, 1) * np.clip(1.15 - k * 1.5, 0, 1); return P + N * (r * amp)[..., None] * (1 if thin is None else (1 - .45 * np.clip(thin, 0, 1)))[..., None] if thin is not None else P + N * (r * amp)[..., None], c, t
def tube(u, v, axis, rad, flat=1.):
    """closed body along x: axis(v) -> (x, y, z), rad(v)"""
    a = u * 2 * np.pi; c = np.stack(axis(v), -1); dv = 1e-3; t = unit(np.stack(axis(np.clip(v + dv, 0, 1)), -1) - np.stack(axis(np.clip(v - dv, 0, 1)), -1)); up = np.zeros_like(t); up[..., 1] = 1; s = unit(np.cross(up, t)); w = np.cross(t, s)
    r = rad(v); n = s * np.cos(a)[..., None] + w * (np.sin(a) * flat)[..., None]; return c + n * r[..., None], unit(n)
end = lambda v, p=.5: np.clip(1 - np.abs(2 * v - 1) ** 6, 0, 1) ** p

def ebi(seed=0):
    def f(u, v):
        bend = .012 * (1 + .4 * seed); ax = lambda t: ((t - .5) * .125, .011 + .004 * np.sin(t * 3.1), bend * np.sin(t * np.pi)); rd = lambda t: (.0135 - .0055 * t) * end(np.clip(t * 1.02, 0, 1), .45) * (1 + .12 * np.sin(t * 22 + seed))
        P, N = tube(u, v, ax, rd, .85); P, c, _ = batter(P, N, .0034, 11 * seed); return P, c
    return piece(f, 256, (200, 260), seed)
def tail(seed=0):      # the red fan at the end of the prawn
    def f(u, v):
        s = np.where(u < .5, -1., 1.); q = np.where(u < .5, u * 2, u * 2 - 1); L = .03 * v; w = .0125 * np.sin(np.pi * np.clip(v * .82 + .1, 0, 1)) ** .8; a = (q * 2 - 1); x = L * .94; z = s * (.002 + L * .42) + a * w; y = .012 + .012 * v + .0022 * (1 - a * a) + .001 * np.sin(a * 9)
        P = np.stack([x, y, z], -1); r = np.abs(np.sin(a * 7)); return P, mix(C(214, 72, 34), C(244, 140, 84), r * .5 + .35 * (1 - v)) * (.75 + .3 * noise(P, 900, seed))[..., None]
    return piece(f, 128, (60, 40), seed, gloss=.3)
def kisu(seed=0):
    def f(u, v):
        ax = lambda t: ((t - .5) * .115, .009 + .006 * np.sin(t * 3.2), .004 * np.sin(t * 6)); rd = lambda t: .024 * np.sin(np.pi * np.clip(t * .86 + .08, 0, 1)) ** .7 * end(t, .6); P, N = tube(u, v, ax, rd, .3); P, c, _ = batter(P, N, .003, 5 + seed); return P, c
    return piece(f, 256, (220, 240), seed)
def slab(u, v, R, h, edge=.004):
    """a disc with a round edge, as a closed surface: v 0 bottom centre .. 1 top centre; R(angle)"""
    a = u * 2 * np.pi; r = R(a); t = np.clip(v, 0, 1); k = np.where(t < .42, t / .42, np.where(t > .58, (1 - t) / .42, 1)); m = np.clip((t - .42) / .16, 0, 1); q = np.sin(np.pi * m); rr = np.where((t < .42) | (t > .58), k * (r - edge), r - edge + edge * q); y = np.where(t < .42, 0, np.where(t > .58, h, h * (1 - np.cos(np.pi * m)) / 2))
    P = np.stack([rr * np.cos(a), y, rr * np.sin(a)], -1); N = np.stack([np.cos(a) * q, np.where(t < .42, -1., np.where(t > .58, 1., -np.cos(np.pi * m))), np.sin(a) * q], -1); return P, unit(N + 1e-6)
def veg(kind, seed=0):
    def f(u, v):
        top = v > .5
        if kind == 'kabocha':
            a = (u - .5) * 2.1; q = v * 2 * np.pi; r = .046 + .0165 * np.cos(q) * (1 - (np.abs(u * 2 - 1)) ** 3) ** .5; y = .0065 + .0055 * np.sin(q) * (1 - np.abs(u * 2 - 1) ** 6); P = np.stack([r * np.sin(a), y, r * np.cos(a) - .04], -1); N = unit(np.stack([np.cos(q) * np.sin(a), np.sin(q) * 1.4, np.cos(q) * np.cos(a)], -1)); food = mix(C(238, 158, 38), C(34, 74, 34), (r - .0585) * 400); thin = .78 + .3 * (noise(P, 60, 2) - .5)
        elif kind == 'renkon':
            P, N = slab(u, v, lambda a: .034 + .0022 * np.cos(a * 9), .009); r = np.hypot(P[..., 0], P[..., 2]); a = np.arctan2(P[..., 2], P[..., 0]); hole = np.zeros_like(r)
            for i in range(9): b = i * 2 * np.pi / 9; hole = np.maximum(hole, 1 - np.hypot(P[..., 0] - .021 * np.cos(b), (P[..., 2] - .021 * np.sin(b))) / (.0052 if i % 2 else .0062))
            hole = np.maximum(hole, 1 - r / .004); P = P - N * (np.clip(hole * 3, 0, 1) * .0042 * np.abs(N[..., 1]))[..., None]; food = mix(C(244, 222, 168), C(92, 50, 18), hole * 4); thin = np.clip(.62 + hole * 3, 0, 1)
        elif kind == 'imo':
            P, N = slab(u, v, lambda a: .031 + .0015 * np.cos(a * 2 + 1), .009); r = np.hypot(P[..., 0], P[..., 2]); food = mix(C(248, 210, 96), C(112, 24, 62), (r - .0275) * 900); thin = .72 + .4 * (noise(P, 60, 4) - .5)
        else:      # nasu: half an aubergine cut into a fan
            P, N = slab(u, v, lambda a: .03 + .02 * np.clip(np.cos(a), 0, 1) ** 2, .010); s = np.abs(np.sin(np.arctan2(P[..., 2], P[..., 0] + .03) * 11)); food = mix(C(236, 214, 158), C(42, 18, 58), np.clip((.35 - s) * 6, 0, 1) + np.clip((np.hypot(P[..., 0], P[..., 2]) - .034) * 200, 0, 1)); thin = .8 + 0 * s
        P, c, t = batter(P, N, .0024, 31 + seed, thin); return P, mix(c, food, t * .9)
    return piece(f, 256, (240, 220), seed)
def shiso(seed=0):
    def f(u, v):
        a = u * 2 - 1; L = v * .078; w = .031 * np.sin(np.pi * v ** .8) ** .75 * (1 + .1 * np.abs(((v * 11) % 1) * 2 - 1)); x = L - .039; z = a * w; y = .004 + .010 * a * a + .006 * np.sin(v * 5 + a * 2) + .0012 * np.sin(v * 40) * np.abs(a); P = np.stack([x, y, z], -1)
        vein = np.maximum(np.clip(1 - np.abs(a) * 22, 0, 1), np.clip(1 - np.abs(((v * 7 - np.abs(a) * 1.3) % 1) - .5) * 16, 0, 1) * .6); N = np.zeros_like(P); N[..., 1] = 1; c = mix(C(38, 84, 26), C(86, 132, 48), vein * .8 + .25 * noise(P, 300, 1)); Q, b, _ = batter(P, N, .0016, 41); k = np.clip((fbm(P, 55, 3, 43) - .5) * 7 + np.clip(np.abs(a) - .72, 0, 1) * 5, 0, 1); return P * (1 - k[..., None]) + Q * k[..., None], mix(c, b, k * .92)
    return piece(f, 256, (120, 160), seed, gloss=.2)
def shishito(seed=0):
    def f(u, v):
        ax = lambda t: ((t - .5) * .085, .0085 + .002 * np.sin(t * 4), .008 * np.sin(t * 2.6)); rd = lambda t: (.0088 - .003 * t) * end(t, .4) * (1 + .08 * np.sin(t * 30)); P, N = tube(u, v, ax, rd); Q, b, _ = batter(P, N, .0022, 51); g = mix(C(58, 104, 30), C(104, 148, 48), noise(P, 120, 3)); k = np.clip((fbm(P, 38, 3, 53) - .47) * 9, 0, 1); return P * (1 - k[..., None]) + Q * k[..., None], mix(g, b, k)
    return piece(f, 128, (90, 160), seed, gloss=.35)

# ---- (b) dishes, photographed from above ------------------------------------------------------------------------------------
class Dish:
    def __init__(s, seed=0): s.V, s.C, s.G = [], [], []; s.rng = np.random.default_rng(seed)
    def add(s, V, col, gloss=.1): V = np.asarray(V, float).reshape(-1, 3, 3); s.V.append(V); s.C.append(np.broadcast_to(np.asarray(col, float).reshape(-1, 3), (len(V), 3)).copy() if np.asarray(col).ndim < 3 else col.mean(1)); s.G.append(np.full(len(V), gloss))
    def grid(s, P, col, gloss=.1):
        a, b, c, d = P[:-1, :-1], P[:-1, 1:], P[1:, :-1], P[1:, 1:]; V = np.stack([np.stack([a, c, b], -2), np.stack([b, c, d], -2)], 2).reshape(-1, 3, 3); n = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])[:, 1].sum(); V = V if n > 0 else V[:, ::-1]
        if np.ndim(col) == 3: q = (col[:-1, :-1] + col[1:, 1:]) / 2; col = np.repeat(q.reshape(-1, 3), 2, 0)
        s.add(V, col, gloss)
    def lathe(s, prof, col, gloss=.3, x=0, z=0, seg=96, sq=0):
        r, y = np.array(prof, float).T; a = np.linspace(0, 2 * np.pi, seg + 1); k = 1 if not sq else 1 / (np.abs(np.cos(a)) ** sq + np.abs(np.sin(a)) ** sq) ** (1 / sq); s.grid(np.stack([x + r[:, None] * np.cos(a) * k, y[:, None] * np.ones_like(a), z + r[:, None] * np.sin(a) * k], -1), col, gloss)
    def ball(s, p, r, col, gloss=.1, rot=None, n=(10, 7)):
        """many ellipsoids at once: p (m,3), r (m,3) radii, rot (m,3,3)"""
        p = np.atleast_2d(p).astype(float); m = len(p); r = np.broadcast_to(r, (m, 3)); a, b = np.meshgrid(np.linspace(0, 2 * np.pi, n[0] + 1), np.linspace(0, np.pi, n[1] + 1)); q = np.stack([np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a)], -1)
        A, B, D, E = q[:-1, :-1], q[:-1, 1:], q[1:, :-1], q[1:, 1:]; T = np.stack([np.stack([A, B, D], -2), np.stack([B, E, D], -2)], 2).reshape(-1, 3, 3); W = T[None] * r[:, None, None]
        if rot is not None: W = np.einsum('mtvk,mlk->mtvl', W, rot)
        s.add((W + p[:, None, None]).reshape(-1, 3, 3), np.repeat(np.broadcast_to(col, (m, 3)), len(T), 0), gloss)
    def rope(s, P, r, col, gloss=.15, n=7, flat=1.):
        """a noodle or stick through the points P (k,3)"""
        P = np.asarray(P, float); t = unit(np.gradient(P, axis=0)); up = np.tile([0, 1., 0], (len(P), 1)); sd = unit(np.cross(up, t) + 1e-6); w = np.cross(t, sd); a = np.linspace(0, 2 * np.pi, n + 1); r = np.broadcast_to(r, len(P)); Q = P[:, None] + (sd[:, None] * np.cos(a)[None, :, None] + w[:, None] * np.sin(a)[None, :, None] * flat) * r[:, None, None]; s.grid(Q[:, ::-1], col, gloss)
    def rots(s, m, tilt=.5):
        a, b, c = s.rng.random(m) * 6.283, (s.rng.random(m) - .5) * 2 * tilt, (s.rng.random(m) - .5) * 2 * tilt; ca, sa, cb, sb, cc, sc = np.cos(a), np.sin(a), np.cos(b), np.sin(b), np.cos(c), np.sin(c); o = np.zeros(m); e = np.ones(m)
        Y = np.stack([np.stack([ca, o, sa], 1), np.stack([o, e, o], 1), np.stack([-sa, o, ca], 1)], 1); X = np.stack([np.stack([e, o, o], 1), np.stack([o, cb, -sb], 1), np.stack([o, sb, cb], 1)], 1); Z = np.stack([np.stack([cc, -sc, o], 1), np.stack([sc, cc, o], 1), np.stack([o, o, e], 1)], 1); return Y @ X @ Z
    def disc(s, R, n): a = s.rng.random(n) * 6.283; r = np.sqrt(s.rng.random(n)) * R; return r * np.cos(a), r * np.sin(a)
    # parts of dishes
    def rice(s, x, z, R, y, dome, n, col=(255, 250, 236)):
        a, b = s.disc(R, n); h = y + dome * np.sqrt(np.maximum(1 - (a * a + b * b) / R ** 2, 0)) + (s.rng.random(n) - .7) * .003; s.ball(np.stack([x + a, h, z + b], 1), [.0036, .0015, .0015], C(*col) * (.93 + .1 * s.rng.random((n, 1))), .12, s.rots(n, .6), (7, 4)); g = np.linspace(-1, 1, 24); X, Z = np.meshgrid(g, g); X, Z = X * np.sqrt(1 - Z * Z / 2), Z * np.sqrt(1 - X * X / 2); s.grid(np.stack([x + X * R, y - .003 + dome * np.sqrt(np.maximum(1 - X * X - Z * Z, 0)), z + Z * R], -1), C(*col) * .9)
    def noodles(s, R, y, n, r, col, wave=1., heap=.012):
        for k in range(n):
            t0 = s.rng.random() * 6.283; o = np.array(s.disc(R * .55, 1)).ravel(); L = np.linspace(-1, 1, 60); w = wave * .006; X = L * R * 1.05; Z = o[1] + w * np.sin(L * (9 + 5 * s.rng.random()) + s.rng.random() * 6) + .012 * np.sin(L * 3 + s.rng.random() * 6); q = np.clip(1 - (X ** 2 + Z ** 2) / (R * 1.02) ** 2, 0, 1); Y = y - .008 + (heap + .006 * s.rng.random()) * q ** .5 + .0025 * np.sin(L * 14 + s.rng.random() * 6); c, i = np.cos(t0), np.sin(t0); m = q > 0
            if m.sum() > 6: s.rope(np.stack([X * c - Z * i, Y, X * i + Z * c], 1)[m], r, C(*col) * (.9 + .15 * s.rng.random()), .25, 6)
    def soup(s, R, y, col, gloss=.9, fat=0):
        g = np.linspace(-1, 1, 60); X, Z = np.meshgrid(g, g); X, Z = X * np.sqrt(1 - Z * Z / 2), Z * np.sqrt(1 - X * X / 2); P = np.stack([X * R, np.full_like(X, y), Z * R], -1); s.grid(P, mix(C(*col), C(*col) * .6, fbm(P, 40, 3, 7)), gloss)
        if fat: a, b = s.disc(R * .95, fat); k = .0008 + .0035 * s.rng.random(fat) ** 2; s.ball(np.stack([a, np.full(fat, y), b], 1), np.stack([k, k * 0 + .0003, k], 1), C(*col) * 1.35, 1., None, (10, 4))
    def scallion(s, x, z, R, y, n, hf=lambda a, b: 0):
        a, b = s.disc(R, n)
        for i in range(n):
            r = .0022 + .0022 * s.rng.random(); q = s.rots(1, .5)[0]; t = np.linspace(0, 6.283, 13); g = s.rng.random(); c = mix(C(60, 118, 36), C(196, 220, 140), np.array(g))
            for k0, k1, h, cc in ((1, .62, .0012, c), (.62, .62, 0, c * .8)): R0 = np.stack([r * k0 * np.cos(t), np.full(13, .0012), r * k0 * np.sin(t)], 1); R1 = np.stack([r * k1 * np.cos(t), np.full(13, .0012 if h else -.0012), r * k1 * np.sin(t)], 1); s.grid(np.stack([R0, R1]) @ q.T + [x + a[i], y + .0015 + hf(a[i], b[i]), z + b[i]], cc, .15)
            R0 = np.stack([r * np.cos(t), np.full(13, .0012), r * np.sin(t)], 1); s.grid(np.stack([R0 - [0, .0024, 0], R0]) @ q.T + [x + a[i], y + .0015 + hf(a[i], b[i]), z + b[i]], c * .8, .15)
    def slice(s, P, col, th=.003, gloss=.2):
        """a slice: grid of points, with an edge below"""
        s.grid(P, col, gloss); q = P.copy(); q[..., 1] -= th
        for e in ((0, slice(None)), (-1, slice(None)), (slice(None), 0), (slice(None), -1)): s.grid(np.stack([P[e], q[e]]), np.asarray(col).reshape(-1, 3).mean(0) * .8, gloss); s.grid(np.stack([q[e], P[e]]), np.asarray(col).reshape(-1, 3).mean(0) * .8, gloss)
    # the photograph
    def shoot(s, R, n=256, ss=3, h=48, reach=.05, bright=1.):
        V, Cc, G = np.concatenate(s.V), np.concatenate(s.C), np.concatenate(s.G); m = n * ss; g = (np.arange(m) + .5) / m * 2 - 1; X, Z = np.meshgrid(g * R, g * R); sc = scene(V); O = np.stack([X.ravel(), np.full(m * m, .5), Z.ravel()], 1).astype(np.float32); D = np.tile(np.float32([0, -1, 0]), (m * m, 1)); r = sc.run(O, D, output=1); t = r['primID']; hit = t >= 0
        fn = unit(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])); fn = np.where(fn[:, 1:2] < 0, -fn, fn); P = O[hit] + D[hit] * r['tfar'][hit, None]; T = t[hit]; N = fn[T]
        N = N + .22 * (np.stack([noise(P, 700, 1), noise(P, 700, 2) * 0 + .5, noise(P, 700, 3)], 1) - .5) * (G[T, None] < .8); N = unit(N); A = np.concatenate([ao(sc, p, q, s.rng, h, reach) for p, q in zip(np.array_split(P, 8), np.array_split(N, 8))])
        alb = Cc[T] * (.9 + .2 * fbm(P, 350, 3, 5))[:, None]; key = np.clip(N @ unit(np.array([-.4, .8, -.45])), 0, 1); sh = A * (.72 + .36 * key); sh3 = np.stack([sh ** (1 - .30 * alb[:, k]) for k in range(3)], 1); H = unit(np.array([-.25, 1., -.35])); sp = np.clip(N @ H, 0, 1); c = alb * sh3 * 1.12 * bright + (G[T] * (.55 * sp ** 60 + .10 * sp ** 8) * A)[:, None]
        im = np.zeros((m * m, 3)); im[hit] = c; y = np.zeros(m * m); y[hit] = P[:, 1]; a = hit.astype(float); f = lambda q: q.reshape(n, ss, n, ss, -1).mean((1, 3)); al = f(a); im = f(im) / np.maximum(al, 1e-3); y = (f(y) / np.maximum(al, 1e-3))[..., 0]; return np.clip(im, 0, 1), y, al[..., 0]
