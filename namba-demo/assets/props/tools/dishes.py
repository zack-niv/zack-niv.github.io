"""The menu of the restaurant floor: every dish as a list of parts for food.Dish (metres, y up, seen from above). python -I dishes.py <folder>: contact sheet"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import food
from food import C, Dish, fbm, noise, blobs, mix, unit
_pc = {}
def put(d, name, x, y, z, yaw=0, tilt=0, roll=0, sc=1., gloss=.12):
    """a tempura piece into a dish"""
    if name not in _pc: k = name.split(':'); a = int(k[1]) if len(k) > 1 else 0; _pc[name] = {'ebi': food.ebi, 'tail': food.tail, 'kisu': food.kisu, 'shiso': food.shiso, 'shishito': food.shishito}[k[0]](a) if k[0] in ('ebi', 'tail', 'kisu', 'shiso', 'shishito') else food.veg(k[0], a)
    P, N, U, I, im = _pc[name]; a = np.asarray(im, float) / 255; h = a.shape[0]; T = I.reshape(-1, 3); uv = U[T].mean(1); c = a[(uv[:, 1] * (h - 1)).astype(int), (uv[:, 0] * (h - 1)).astype(int)] ** 2.2
    cy, sy, ct, st, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(tilt), np.sin(tilt), np.cos(roll), np.sin(roll); R = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[ct, -st, 0], [st, ct, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cr, -sr], [0, sr, cr]]); d.add(((P * sc) @ R.T + [x, y, z])[T], c, gloss)
def prawn(d, k, x, y, z, yaw, tilt=0, sc=1.):
    put(d, f'ebi:{k}', x, y, z, yaw, tilt, 0, sc); c, s, ct, st = np.cos(yaw), np.sin(yaw), np.cos(tilt), np.sin(tilt); u = .057 * sc; put(d, 'tail', x + c * u * ct, y + u * st, z - s * u * ct, yaw, tilt, 0, sc, .3)
def bowl(d, R, H, inside, rim=None, foot=.45, gloss=.5):
    p = [(R, H), (R * .97, H - .002), (R * .93, H * .8), (R * .8, H * .42), (R * .55, H * .17), (0.0001, H * .1)]; d.lathe(p, inside, gloss); d.lathe([(R * 1.02, H - .001), (R * 1.01, H + .001), (R * .985, H + .0008), (R * .97, H - .002)], inside if rim is None else rim, gloss)
def plate(d, R, H, col, rim=None, gloss=.5, sq=0): d.lathe([(R, H), (R * .985, H + .0012), (R * .96, H - .001), (R * .78, H * .42), (R * .7, H * .32), (.0001, H * .3)], col, gloss, sq=sq); rim is not None and d.lathe([(R * 1.002, H + .0004), (R * .985, H + .0016), (R * .968, H + .0002)], rim, gloss, sq=sq)
def rect(d, a, b, y, col, gloss=.3, edge=.004, h=.008, n=40):
    X, Z = np.meshgrid(np.linspace(-a, a, n), np.linspace(-b, b, n)); q = np.minimum(a - np.abs(X), b - np.abs(Z)); d.grid(np.stack([X, y + np.where(q < edge, h, 0), Z], -1), col, gloss)
def patch(cx, cz, a, b, yaw, y, n=30, bend=lambda u, v: 0):
    """a bent rectangular sheet as a grid"""
    u, v = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n)); X, Z = u * a, v * b; c, s = np.cos(yaw), np.sin(yaw); return np.stack([cx + X * c + Z * s, y + bend(u, v) + 0 * u, cz - X * s + Z * c], -1), u, v
def paper(d, y, a=.082, yaw=.12):
    P, u, v = patch(0, 0, a, a * .92, yaw, y, 60, lambda u, v: .0012 * np.sin(u * 3 + v * 2) + .004 * np.maximum(np.abs(u) - .8, 0) * 5 * .3); d.slice(P, C(250, 248, 240) * (.96 + .05 * fbm(P, 300, 2))[..., None], .0006, .02); P, u, v = patch(.006, -.004, a * .96, a * .9, yaw + .16, y + .0016, 60, lambda u, v: .0012 * np.sin(u * 2 - v * 3)); d.slice(P, C(252, 250, 243) * (.96 + .05 * fbm(P, 300, 2))[..., None], .0006, .02)
def oroshi(d, x, z, y, r=.016):      # a cone of grated radish, a dot of ginger
    a, b = d.disc(r, 500); q = np.hypot(a, b) / r; d.ball(np.stack([x + a, y + .016 * (1 - q) ** .7, z + b], 1), [.0026, .0011, .0011], C(246, 246, 238), .5, d.rots(500, .7), (6, 4)); a, b = d.disc(r * .32, 90); d.ball(np.stack([x + a, y + .0165 + .002 * d.rng.random(90), z + b], 1), [.0018, .001, .001], C(226, 188, 84), .4, d.rots(90, .7), (6, 4))
def shreds(d, x, z, a, b, y, n, col, r=.0008, h=.012):
    for _ in range(n):
        t = np.linspace(-1, 1, 14); w = d.rng.random() * 6.3; L = .018 + .02 * d.rng.random(); o = d.rng.random(2) * 2 - 1; k = d.rng.random() * 6; X = x + o[0] * a + np.cos(w) * t * L; Z = z + o[1] * b + np.sin(w) * t * L; d.rope(np.stack([X, y + h * d.rng.random() * (1 - (o ** 2).mean()) + .003 * np.sin(t * 4 + k), Z + .004 * np.sin(t * 5 + k)], 1), r, C(*col) * (.9 + .15 * d.rng.random()), .3, 5)
def broccoli(d, x, z, y, r=.016):
    d.ball([[x, y, z]], [r * .4, r * .9, r * .4], C(150, 180, 96)); n = 420; q = unit(d.rng.normal(size=(n, 3))); q[:, 1] = np.abs(q[:, 1]); d.ball(np.array([x, y + r * .55, z]) + q * [r, r * .75, r], .0016 + .0012 * d.rng.random((n, 1)), C(48, 98, 34) * (.7 + .6 * d.rng.random((n, 1))), .15, None, (6, 4))
def tempura(d, y): put(d, 'kabocha', -.03, y + .006, .032, 2.6, .12); put(d, 'renkon', .038, y + .004, .036, .4, .1); put(d, 'shiso', -.052, y + .004, -.012, 1.7, .25); put(d, 'kisu:0', -.012, y + .010, -.022, .5, .10); prawn(d, 0, .006, y + .012, .006, .42, .16); prawn(d, 1, .024, y + .022, -.012, .72, .2); put(d, 'shishito', .046, y + .008, -.03, 1.1, .1); put(d, 'imo', -.004, y + .006, .046, 0, .3)
GL = dict(ash=C(214, 210, 198), navy=C(24, 36, 66), black=C(20, 18, 18), red=C(120, 16, 12), white=C(240, 240, 236), brown=C(74, 46, 30), celadon=C(168, 190, 172), sand=C(186, 160, 122))
def speck(d, R, col, n=1): return col
# name -> (radius of the picture, outline 'o' round / 'r' rectangle, outer colour, height of the foot, builder)
def m_tempura(d): plate(d, .118, .016, GL['ash'], C(92, 74, 56)); paper(d, .0072); tempura(d, .009); oroshi(d, .07, .005, .0085, .013)
def m_tendon(d): bowl(d, .082, .062, GL['black'], GL['red']); d.rice(0, 0, .07, .045, .012, 1500); put(d, 'kabocha', -.03, .06, .03, 2.4, .25); put(d, 'renkon', .034, .058, .034, .4, .2); prawn(d, 0, -.012, .066, -.006, .5, .16, 1.05); prawn(d, 1, .014, .072, -.022, .62, .18, 1.05); put(d, 'shishito', .04, .066, .012, 1.3, .1); put(d, 'shiso', -.045, .062, -.03, 1.2, .3)
def m_ramen(d):
    bowl(d, .1, .07, GL['white'], C(150, 28, 24)); d.noodles(.082, .052, 60, .0011, (246, 216, 140), 1.6, .010); d.soup(.0925, .0525, (222, 184, 126), .8, 160)
    for x, z, a in ((-.036, .03, .3), (-.004, .046, 1.2)):
        P, u, v = patch(0, 0, .026, .026, 0, 0, 40); r = np.hypot(u, v); X, Z = u * np.sqrt(1 - v * v / 2) * .027, v * np.sqrt(1 - u * u / 2) * .025; P = np.stack([x + X, .0575 + .002 * np.sin(u * 3 + a), z + Z], -1); t = np.arctan2(v, u); c = mix(C(196, 142, 104), C(244, 222, 194), np.clip(np.sin(np.hypot(u, v) * 13 + t + 2 * fbm(P, 60, 2)) * 1.6 - .5, 0, 1)); c = mix(c, C(112, 58, 30), np.clip((np.maximum(np.abs(u), np.abs(v)) - .86) * 8, 0, 1)); d.slice(P, c, .003, .35)
    for x, z in ((.036, .026), (.05, -.006)): d.ball([[x, .0525, z]], [.021, .0075, .0165], C(250, 246, 236), .4, d.rots(1, 0), (24, 14)); d.ball([[x, .0560, z]], [.0115, .0048, .0105], C(238, 138, 26), .7, None, (20, 12))
    d.scallion(-.012, -.014, .024, .056, 110); P, u, v = patch(-.055, -.05, .03, .038, .7, .066, 20, lambda u, v: .014 * v); d.slice(P, C(18, 30, 20) * (.7 + .6 * fbm(P, 500, 2))[..., None], .0006, .2)
    for i in range(6): d.rope([[.02 + .006 * i, .058, -.05 + .003 * i], [.03 + .006 * i, .0605, -.032], [.035 + .005 * i, .058, -.018]], .0035, C(190, 132, 66), .4, 6, .5)
def m_udon(d):
    bowl(d, .098, .066, GL['navy'], GL['white']); d.noodles(.08, .05, 44, .0021, (250, 244, 226), 1.2, .011); d.soup(.09, .05, (196, 146, 76), .9, 40); P, u, v = patch(-.025, .018, .034, .034, .5, .0585, 40, lambda u, v: .003 * np.cos(u * 2) * np.cos(v * 2)); d.slice(P, mix(C(206, 142, 62), C(158, 94, 34), fbm(P, 120, 3) * 1.3 - .2) * (.8 + .4 * blobs(P, 260))[..., None], .006, .5)
    for i in range(2): d.ball([[.036 + .008 * i, .056, .03 - .024 * i]], [.017, .003, .013], C(250, 246, 242), .4, None, (22, 10)); d.ball([[.036 + .008 * i, .0565, .03 - .024 * i]], [.0188, .0024, .0145], C(236, 120, 140), .4, None, (22, 10))
    d.scallion(.012, -.036, .024, .055, 100)
def katsu(d, x, z, yaw, y, n=6, L=.055):
    c, s = np.cos(yaw), np.sin(yaw)
    for i in range(n):
        o = (i - (n - 1) / 2) * .0165; w = L * (.62 + .38 * np.sin(np.pi * (i + .8) / (n + .6))); g = np.linspace(0, 1, 60); U, V = np.meshgrid(g * 2 - 1, np.linspace(0, np.pi, 26)); P = np.stack([o + .0076 * np.cos(V) * (1 - .3 * U ** 8), y + .017 * np.sin(V) ** .55 * (1 - U ** 10) ** .5, U * w * .5], -1); cr = blobs(P, 330, 3 + i); b = fbm(P, 90, 3, i); N = np.zeros_like(P); N[..., 1] = np.sin(V); N[..., 0] = np.cos(V); P = P + N * (cr * .0022)[..., None]; col = mix(C(214, 146, 62), C(150, 82, 26), b * 1.6 - .35) * (.6 + .6 * cr)[..., None]; col = np.where((np.cos(V) > .55)[..., None] * (np.sin(V) < .8)[..., None], mix(C(236, 206, 180), C(222, 178, 150), fbm(P, 200, 2)), col); d.grid(np.stack([x + P[..., 0] * c + P[..., 2] * s, P[..., 1], z - P[..., 0] * s + P[..., 2] * c], -1), col, .1)
def sauce(d, x, z, a, b, y, col, gloss=.9, seed=0, h=.003):
    P, u, v = patch(0, 0, 1, 1, 0, 0, 70); t = np.arctan2(v, u); r = np.minimum(np.hypot(u, v), 1); k = 1 + .16 * np.sin(t * 3 + seed) + .1 * np.sin(t * 5 + 2 * seed); m = np.maximum(np.abs(u), np.abs(v)); R = np.where(m > 0, m, 1); X, Z = np.cos(t) * R * k * a, np.sin(t) * R * k * b; Q = np.stack([x + X, y + h * np.sqrt(np.clip(1 - R ** 4, 0, 1)) + .0008 * fbm(np.stack([X, X * 0, Z], -1), 90, 2), z + Z], -1); d.grid(Q, mix(C(*col), C(*col) * .55, fbm(Q, 60, 3)), gloss)
def m_curry(d):
    plate(d, .125, .02, GL['white']); d.rice(-.034, 0, .056, .008, .022, 2200); sauce(d, .045, 0, .062, .078, .0085, (112, 60, 20), .9, 1, .006); katsu(d, .004, .002, .25, .02, 7, .062); r = d.rng
    for _ in range(9): d.ball([[.045 + .05 * (r.random() - .5), .013, .1 * (r.random() - .5)]], [.009, .005, .007], C(*((216, 112, 32) if r.random() < .5 else (206, 164, 84))) * .7, .7, d.rots(1, .3)); 
    a, b = d.disc(.011, 60); d.ball(np.stack([-.07 + a, .024 + .004 * r.random(60), -.052 + b], 1), [.004, .0018, .0014], C(176, 30, 20), .7, d.rots(60, .5), (6, 4))
def m_omurice(d):
    plate(d, .125, .02, GL['white']); u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 120), np.linspace(0, np.pi / 2, 50)); X, Y, Z = .078 * np.cos(u) * np.sin(v), .036 * np.cos(v) ** .8, .043 * np.sin(u) * np.sin(v); P = np.stack([X, .007 + Y, Z], -1); w = fbm(P * [1, 1, 2.4], 34, 3); P[..., 1] += .005 * (w - .5); d.grid(P, mix(C(250, 208, 74), C(238, 172, 44), w * 2 - .6), .45); sauce(d, .004, .012, .05, .03, .0415, (92, 34, 14), .9, 2, .003); sauce(d, 0, .05, .07, .026, .009, (92, 34, 14), .9, 4, .004); broccoli(d, -.075, -.052, .012); broccoli(d, -.052, -.07, .012, .013)
    a, b = d.disc(.02, 70); d.ball(np.stack([a, .046 + 0 * a, .008 + b], 1), [.0012, .0004, .0009], C(58, 112, 34), .2, d.rots(70), (5, 3))
def m_hamburg(d):
    plate(d, .125, .016, GL['black'], None, .3); u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 140), np.linspace(0, np.pi / 2, 50)); X, Y, Z = .058 * np.cos(u) * np.sin(v) ** .7, .028 * np.cos(v) ** .5, .042 * np.sin(u) * np.sin(v) ** .7; P = np.stack([X - .01, .006 + Y, Z + .012], -1); q = blobs(P, 130, 4); w = fbm(P, 60, 3); P[..., 1] += .003 * q; d.grid(P, mix(C(126, 70, 38), C(58, 28, 16), w * 2 - .5) * (.7 + .5 * q)[..., None], .4); sauce(d, 0, .018, .056, .03, .034, (84, 34, 16), 1., 1, .003); sauce(d, .02, .05, .06, .022, .0065, (84, 34, 16), 1., 5, .003)
    for i in range(7): a = d.rng.random() * 1.2 - .6; p = np.array([-.05 + .018 * i, .012 + .005 * (i % 3), -.066 + .006 * (i % 2)]); e = np.array([np.sin(a) * .024, .002, np.cos(a) * .024]); d.rope([p - e, p, p + e], .0052, C(236, 186, 88) * (.85 + .2 * d.rng.random()), .15, 4)
    broccoli(d, .08, -.036, .01); d.ball([[.066, .012, -.062]], [.011, .008, .022], C(226, 104, 28), .5, d.rots(1, .1), (14, 9)); d.ball([[.086, .011, -.006]], [.010, .007, .018], C(226, 104, 28), .5, d.rots(1, .1), (14, 9))
def fish(d, x, z, yaw, y, kind, a=.021, b=.0125, tilt=.35):
    P, u, v = patch(x, z, a, b, yaw, y, 34, lambda u, v: tilt * v * .012 + .0016 * np.cos(u * 1.5)); s = np.abs(((v * 1.6 + u * .5 + .15 * fbm(P, 90, 2)) * 2.2 % 1) * 2 - 1)
    if kind == 'tuna': c = mix(C(176, 26, 34), C(206, 70, 68), np.clip(s * 4 - 3.2, 0, 1) * .6 + .3 * fbm(P, 200, 2) - .1)
    elif kind == 'salmon': c = mix(C(246, 122, 62), C(255, 206, 172), np.clip(s * 5 - 3.8, 0, 1))
    elif kind == 'white': c = mix(C(246, 240, 232), C(236, 172, 160), np.clip(v * 2.4 - 1.5 + fbm(P, 80, 2) * .5, 0, 1))
    elif kind == 'prawn': c = mix(C(250, 238, 226), C(236, 108, 62), np.clip(np.sin(u * 13) * 1.4 - .1, 0, 1) * np.clip(np.abs(v) * 1.8, .3, 1))
    elif kind == 'egg': c = mix(C(250, 212, 92), C(236, 178, 60), fbm(P * [1, 1, 6], 160, 2))
    else: c = mix(C(250, 246, 238), C(255, 255, 252), s)
    d.slice(P, c, .0045, .55)
def m_sashimi(d):
    plate(d, .12, .012, GL['navy'], None, .5); shreds(d, -.01, -.052, .055, .018, .006, 130, (250, 250, 246)); put(d, 'shiso', -.05, .018, -.03, .4, .2, 0, .001); L = C(44, 96, 30)
    for x, z, a in ((-.062, -.018, 2.2), (.01, -.03, 1.4), (.06, -.02, .9)): P, u, v = patch(x, z, .03, .028, a, .014, 26, lambda u, v: .008 * v * v + .006 * v); w = 1 - (np.abs(u) + .1 * np.abs(((v * 6) % 1) - .5)); d.slice(P, L * (.75 + .5 * fbm(P, 200, 2) + .5 * np.clip(1 - np.abs(u) * 18, 0, 1))[..., None], .0006, .2)
    for i in range(5): fish(d, -.062 + .009 * i, .012 + .003 * i, 1.35, .016 + .0025 * i, 'tuna', .023, .0125, .9)
    for i in range(5): fish(d, .006 + .009 * i, .01 + .003 * i, 1.35, .016 + .0025 * i, 'salmon', .023, .0125, .9)
    for i in range(4): fish(d, .064 + .008 * i, .02 + .003 * i, 1.35, .015 + .0025 * i, 'white', .02, .012, .9)
    d.ball([[-.03, .014, .066]], [.011, .010, .010], C(150, 180, 84), .2, None, (16, 10)); 
def nigiri(d, x, z, yaw, y, kind):
    n = 300; q = unit(d.rng.normal(size=(n, 3))); c, s = np.cos(yaw), np.sin(yaw); e = q * [.024, .0105, .0115]; d.ball(np.stack([x + e[:, 0] * c + e[:, 2] * s, y + .0105 + e[:, 1], z - e[:, 0] * s + e[:, 2] * c], 1), [.0034, .0015, .0015], C(250, 247, 238), .2, d.rots(n, .7), (6, 4)); d.ball([[x, y + .0105, z]], [.0225, .0098, .0112], C(236, 232, 220), .1, np.array([[[c, 0, s], [0, 1, 0], [-s, 0, c]]]), (16, 10))
    if kind == 'ikura':
        n = 60; a, b = d.disc(1, n); d.ball(np.stack([x + a * .019 * c + b * .010 * s, y + .0235 + .002 * d.rng.random(n), z - a * .019 * s + b * .010 * c], 1), .0029, C(238, 84, 24), 1., None, (10, 7)); t = np.linspace(0, 6.283, 40); X, Z = .024 * np.cos(t), .0135 * np.sin(t); d.grid(np.stack([np.stack([x + X * c + Z * s, np.full(40, y + k), z - X * s + Z * c], 1) for k in (.001, .025)]), C(16, 28, 18), .2); return
    P, u, v = patch(x, z, .031, .0145, yaw, y + .0235, 34, lambda u, v: -.0062 * u ** 4 - .0055 * v ** 2); s_ = np.abs(((v * 1.2 + u * .9 + .15 * fbm(P, 90, 2)) * 2.4 % 1) * 2 - 1)
    col = {'tuna': lambda: mix(C(178, 24, 32), C(210, 80, 74), np.clip(s_ * 4 - 3.2, 0, 1) * .6), 'salmon': lambda: mix(C(246, 122, 62), C(255, 210, 178), np.clip(s_ * 5 - 3.7, 0, 1)), 'white': lambda: mix(C(247, 241, 234), C(238, 178, 166), np.clip(v * 2.4 - 1.4, 0, 1)), 'prawn': lambda: mix(C(250, 236, 224), C(236, 104, 58), np.clip(np.sin(u * 12) * 1.4 - .1, 0, 1) * np.clip(np.abs(v) * 1.9, .3, 1)), 'egg': lambda: mix(C(251, 214, 96), C(238, 180, 62), fbm(P * [1, 1, 6], 160, 2)), 'squid': lambda: C(250, 248, 244) * np.ones_like(P)}[kind](); d.slice(P, col, .005, .6)
    if kind == 'egg': X = np.linspace(-.016, .016, 8); d.rope(np.stack([x + X * s, y + .0275 - 22 * X ** 2, z + X * c], 1), .004, C(16, 28, 18), .2, 5, .2)
def m_nigiri(d):
    X, Z = np.meshgrid(np.linspace(-.12, .12, 60), np.linspace(-.075, .075, 40)); P = np.stack([X, np.full_like(X, .02), Z], -1); d.slice(P, mix(C(214, 172, 112), C(184, 136, 80), fbm(P * [1, 1, 9], 60, 3)), .012, .15)
    for i, k in enumerate(('tuna', 'salmon', 'white', 'prawn')): nigiri(d, -.081 + .054 * i, -.031, 1.05, .021, k)
    for i, k in enumerate(('egg', 'ikura', 'squid', 'tuna')): nigiri(d, -.081 + .054 * i, .033, 1.05, .021, k)
def m_okonomi(d):
    plate(d, .12, .014, GL['black'], None, .4); u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 160), np.linspace(0, 1, 60)); R = .088 * (1 + .035 * np.sin(u * 5) + .02 * np.sin(u * 9 + 1)); X, Z = R * v * np.cos(u), R * v * np.sin(u); P = np.stack([X, .006 + .021 * np.clip((1 - v ** 9), 0, 1) ** .6, Z], -1); q = fbm(P, 60, 3); P[..., 1] += .004 * (q - .5) + .002 * blobs(P, 130); d.grid(P, np.where((v > .9)[..., None], mix(C(222, 172, 92), C(150, 92, 36), q * 2 - .5), mix(C(84, 34, 14), C(48, 18, 8), q * 1.6 - .3)), .75)
    for i in range(-6, 7):
        t = np.linspace(-1, 1, 50); L = np.sqrt(max(.078 ** 2 - (i * .0125) ** 2, 0)); X = t * L; Z = i * .0125 + .0025 * np.sin(t * 24 + i); d.rope(np.stack([X, .0295 + 0 * X, Z], 1), .0016, C(250, 240, 208), .5, 6)
    a, b = d.disc(.07, 700); d.ball(np.stack([a, .0302 + 0 * a, b], 1), [.0011, .0004, .0008], C(44, 92, 34) * (.7 + .6 * d.rng.random((700, 1))), .1, d.rots(700), (5, 3))
    for _ in range(46): x, z = np.array(d.disc(.05, 1)).ravel(); a0, k = d.rng.random() * 6.3, d.rng.random(); P, u, v = patch(x, z, .008 + .006 * k, .005 + .004 * k, a0, .0315 + .004 * d.rng.random(), 9, lambda u, v: .005 * u * u * (k - .3) + .004 * v * u); d.grid(P, mix(C(226, 176, 146), C(188, 122, 92), fbm(P, 300, 2)), .15)
def m_meat(d):
    plate(d, .125, .012, GL['black'], C(150, 120, 70), .5)
    for i in range(9): a = -1.15 + i * .29; x, z = .056 * np.sin(a), .03 - .058 * np.cos(a) + .02; P, u, v = patch(x, z, .021, .041, -a, .010 + .0028 * i, 44, lambda u, v: .004 * np.cos(v * 1.5) + .003 * u); w = fbm(P * [1.5, 1, .8], 60, 4, i); m = np.abs(((w * 9 + u * .5) % 1) * 2 - 1); c = mix(C(176, 30, 34), C(246, 214, 200), np.clip(m * 3.4 - 2.1 + .5 * fbm(P, 220, 2), 0, 1)); c = mix(c, C(250, 228, 214), np.clip((np.abs(u) - .86) * 9, 0, 1)); d.slice(P, c, .003, .45)
    P, u, v = patch(.0, .078, .03, .026, .3, .014, 24, lambda u, v: .006 * v * v); d.slice(P, C(58, 118, 40) * (.75 + .5 * fbm(P, 160, 2))[..., None], .0008, .25); d.ball([[.008, .02, .078]], [.013, .004, .013], C(250, 226, 96), .6, None, (20, 8))
def m_yakitori(d):
    X, Z = np.meshgrid(np.linspace(-.12, .12, 60), np.linspace(-.06, .06, 40)); P = np.stack([X, .01 + .006 * np.clip(np.maximum(np.abs(X) / .12, np.abs(Z) / .06) - .9, 0, 1) * 10, Z], -1); d.slice(P, GL['sand'] * (.8 + .3 * fbm(P, 90, 3))[..., None], .008, .4)
    for i in range(4):
        z = -.04 + .026 * i; d.rope([[-.075, .02, z], [.02, .021, z], [.118, .022, z + .004]], .0014, C(212, 176, 118), .1, 5)
        for k in range(5):
            leek = i % 2 == 0 and k % 2 == 1; x = -.062 + .029 * k; 
            if leek: d.rope([[x - .007, .022, z - .009], [x - .007, .022, z + .009]], .0075, mix(C(226, 226, 176), C(110, 146, 66), np.array(.3)), .5, 10)
            else: u, v = np.meshgrid(np.linspace(0, 6.283, 40), np.linspace(0, np.pi, 24)); Q = np.stack([x + .0145 * np.sin(v) ** .6 * np.cos(u), .022 + .0105 * np.cos(v), z + .0112 * np.sin(v) ** .6 * np.sin(u)], -1); w = fbm(Q, 130, 3, k + 9 * i); Q[..., 1] += .004 * (w - .5); d.grid(Q, mix(C(186, 104, 40), C(74, 30, 12), w * 2.4 - .8), .9)
def m_edamame(d):
    bowl(d, .066, .04, GL['ash'], GL['brown'])
    for i in range(46):
        x, z = np.array(d.disc(.045, 1)).ravel(); a = d.rng.random() * 6.3; t = np.linspace(-1, 1, 22); L = .024; r = (.0036 + .0034 * np.maximum(np.cos(t * 7.2), 0)) * np.clip(1 - np.abs(t) ** 5, .05, 1); X = np.cos(a) * t * L; Z = np.sin(a) * t * L; y = .034 + .022 * (1 - (x * x + z * z) / .045 ** 2) * d.rng.random() - .15 * np.hypot(x + X, z + Z) ** 2 * 5; d.rope(np.stack([x + X, y + .003 * t * (d.rng.random() - .5), z + Z + .002 * np.cos(t * 1.5)], 1), r, C(108, 158, 54) * (.8 + .35 * d.rng.random()), .4, 8, .75)
def m_rice(d): bowl(d, .058, .052, GL['white'], C(44, 66, 118)); d.rice(0, 0, .051, .04, .016, 1500)
def m_miso(d):
    bowl(d, .058, .05, GL['red'], GL['black'], gloss=.8); d.soup(.053, .038, (176, 122, 66), .8); r = d.rng
    for _ in range(9): x, z = np.array(d.disc(.036, 1)).ravel(); a = r.random() * 3; P, u, v = patch(x, z, .006, .006, a, .0405, 6); d.slice(P, C(250, 244, 228), .004, .4)
    for _ in range(12): x, z = np.array(d.disc(.036, 1)).ravel(); P, u, v = patch(x, z, .008, .005, r.random() * 6, .0395, 8, lambda u, v: .0012 * np.sin(u * 4)); d.grid(P, C(34, 62, 30), .6)
    d.scallion(.006, -.006, .022, .0395, 34)
def m_tsuyu(d): bowl(d, .05, .034, GL['celadon'], GL['brown']); d.soup(.0455, .024, (104, 48, 14), 1.)
def m_pickle(d):
    plate(d, .045, .012, GL['white'], C(44, 66, 118))
    for i in range(4): d.ball([[-.014 + .009 * i, .010 + .002 * i, -.008]], [.0125, .002, .0125], C(246, 206, 60), .6, d.rots(1, .25), (18, 8))
    for i in range(7): x, z = np.array(d.disc(.014, 1)).ravel(); d.ball([[x + .004, .011, z + .017]], [.010, .0028, .0055], C(96, 40, 104) if i % 3 else C(86, 130, 48), .6, d.rots(1, .4), (12, 7))
def m_soba(d):
    rect(d, .1, .072, .012, GL['black'], .7, .006, .014, 60)
    for i in range(34): z = -.052 + .0032 * i; d.rope([[-.085, .02, z], [.085, .02, z]], .001, C(196, 158, 96), .1, 5)
    for k in range(5):
        cx, cz = [(-.05, -.02), (0, .015), (.046, -.022), (-.03, .032), (.05, .03)][k]
        for i in range(30): t = np.linspace(0, 6.283 * .9, 34); r0 = .012 + .015 * d.rng.random(); a = d.rng.random() * 6.3; y = .022 + .016 * d.rng.random(); d.rope(np.stack([cx + r0 * 1.35 * np.cos(t + a), y + .003 * np.sin(t * 2 + a), cz + r0 * np.sin(t + a)], 1), .0009, C(154, 126, 96) * (.85 + .3 * d.rng.random()), .3, 5)
    for _ in range(90): x, z = np.array(d.disc(.02, 1)).ravel(); a = d.rng.random() * 6.3; d.rope([[x - np.cos(a) * .006, .043, z - np.sin(a) * .006 + .012], [x, .0435, z + .012], [x + np.cos(a) * .006, .043, z + np.sin(a) * .006 + .012]], .0006, C(18, 32, 22), .2, 4)
MENU = {'tempura': (.122, 'o', 'ash', m_tempura), 'tendon': (.086, 'o', 'black', m_tendon), 'ramen': (.104, 'o', 'white', m_ramen), 'udon': (.102, 'o', 'navy', m_udon), 'curry': (.128, 'o', 'white', m_curry), 'omurice': (.128, 'o', 'white', m_omurice), 'hamburg': (.128, 'o', 'black', m_hamburg),
        'sashimi': (.123, 'o', 'navy', m_sashimi), 'nigiri': (.124, 'r', 'sand', m_nigiri), 'okonomi': (.123, 'o', 'black', m_okonomi), 'meat': (.128, 'o', 'black', m_meat), 'yakitori': (.124, 'r', 'sand', m_yakitori), 'edamame': (.069, 'o', 'ash', m_edamame), 'rice': (.061, 'o', 'white', m_rice), 'miso': (.061, 'o', 'red', m_miso), 'tsuyu': (.052, 'o', 'celadon', m_tsuyu), 'pickle': (.047, 'o', 'white', m_pickle), 'soba': (.104, 'r', 'black', m_soba)}
def cook(name, n=256, ss=3, h=48):
    R, form, out, f = MENU[name]; d = Dish(sum(map(ord, name))); f(d); im, y, a = d.shoot(R, n, ss, h, .05 if R > .08 else .035); return R, form, GL[out], im, y, a
if __name__ == '__main__':
    from PIL import Image
    import time
    sel = sys.argv[2:] or list(MENU); sh = Image.new('RGB', (6 * 300, (len(sel) + 5) // 6 * 300), (90, 80, 70))
    for i, k in enumerate(sel): t = time.time(); R, form, out, im, y, a = cook(k, 292, 3, 32); im = im * a[..., None] + .1 * (1 - a[..., None]); sh.paste(Image.fromarray((np.clip(im, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)), (i % 6 * 300 + 4, i // 6 * 300 + 4)); print(k, round(time.time() - t, 1), 's height', y.max().round(3), flush=True)
    sh.save(sys.argv[1] + '/dishes.png')
