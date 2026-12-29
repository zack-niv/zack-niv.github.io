"""Shoes made here (no scan to be had): a last lofted over its length, an oval opening with a real inside, a sole, laces. Used by pack.py.
Toe at +x, metres. One 256 px picture each: upper (0-.70 of the height), sole edge (.73-.83), sole (.86-.90), inside (.92-.98)."""
import numpy as np
from PIL import Image, ImageFilter
G = np.random.default_rng(11)
def cv(*k):      # smooth curve through (t, value)
    from scipy.interpolate import PchipInterpolator
    t, v = np.array(k, float).T; return PchipInterpolator(t, v, extrapolate=True)
SHAPES = {
    # L length; w half width; b underside of the upper; h height above b; m squareness of the section; hole: from, to, share of the width; heel block to t, sole thickness
    'loafer': dict(L=.285, w=cv((0, 0), (.015, .012), (.05, .022), (.13, .0315), (.36, .0325), (.55, .043), (.7, .0485), (.84, .042), (.93, .0295), (.98, .015), (1, 0)), b=cv((0, .029), (.25, .026), (.45, .017), (.65, .011), (.85, .012), (1, .019)),
                   h=cv((0, .043), (.03, .055), (.08, .06), (.2, .053), (.35, .052), (.47, .06), (.56, .058), (.7, .044), (.85, .034), (.95, .024), (1, .012)), m=cv((0, 3), (.4, 3), (.6, 2.4), (1, 2.6)), hole=(.022, .5, .84), heel=.27, th=.007, blk=1.),
    'boot': dict(L=.29, w=cv((0, 0), (.012, .013), (.05, .026), (.13, .037), (.3, .039), (.42, .037), (.55, .043), (.7, .0495), (.84, .044), (.93, .031), (.98, .016), (1, 0)), b=cv((0, .034), (.25, .031), (.45, .022), (.65, .015), (.85, .016), (1, .023)),
                 h=cv((0, .141), (.03, .154), (.2, .155), (.36, .158), (.42, .148), (.46, .118), (.5, .092), (.58, .072), (.7, .053), (.85, .042), (.95, .03), (1, .014)), m=cv((0, 9), (.36, 9), (.5, 4), (.65, 2.4), (1, 2.6)), hole=(.02, .4, .84), heel=.28, th=.012, blk=1.),
    'pump': dict(L=.25, w=cv((0, 0), (.015, .01), (.05, .019), (.13, .027), (.36, .026), (.55, .036), (.7, .041), (.84, .033), (.93, .021), (.98, .0105), (1, 0)), b=cv((0, .067), (.12, .064), (.3, .046), (.5, .02), (.66, .0075), (.85, .0075), (1, .011)),
                 h=cv((0, .038), (.03, .049), (.07, .051), (.2, .038), (.4, .031), (.6, .034), (.72, .034), (.85, .028), (.95, .021), (1, .011)), m=cv((0, 3), (.5, 2.6), (1, 2.5)), hole=(.02, .73, .86), heel=.2, th=.004, blk=.62),
    'canvas': dict(L=.285, w=cv((0, 0), (.015, .013), (.05, .024), (.13, .034), (.36, .035), (.55, .0425), (.7, .048), (.84, .0445), (.93, .0325), (.98, .017), (1, 0)), b=cv((0, .024), (.5, .022), (.8, .022), (1, .026)),
                   h=cv((0, .044), (.03, .055), (.07, .06), (.2, .05), (.34, .052), (.42, .062), (.5, .06), (.62, .05), (.75, .038), (.88, .031), (.96, .022), (1, .011)), m=cv((0, 3.4), (.4, 3), (.6, 2.3), (1, 2.8)), hole=(.02, .44, .85), heel=0, th=.024, blk=1.),
}
def build(kind):
    s = SHAPES[kind]; L, h0, h1, hs = s['L'], *s['hole']; mid, rad = (h0 + h1) / 2, (h1 - h0) / 2
    e = lambda a, b, n: a + (b - a) * (1 - np.cos(np.linspace(0, np.pi, n))) / 2                  # stations crowd at heel, hole ends and toe
    T = np.unique(np.concatenate([e(0, h0, 5), e(h0, h1, 34), e(h1, 1, 30), np.linspace(.36, .6, 14)]).round(5)); P, U, I, K, n = [], [], [], [], 0
    def part(X, UV, flip=False, weld=True):
        nonlocal n; a, b = X.shape[:2]; i = (np.arange(a - 1)[:, None] * b + np.arange(b - 1)).ravel(); q = np.stack([i, i + 1, i + b, i + b, i + 1, i + b + 1], 1).reshape(-1, 3); q = q[:, ::-1] if flip else q
        P.append(X.reshape(-1, 3)); U.append(UV.reshape(-1, 2)); I.append(q + n); K.append(np.full(a * b, len(K))); n += a * b
    A = 13; up = np.zeros((len(T), 2 * A - 1, 3)); uu = np.zeros((len(T), 2 * A - 1, 2)); L1, L2 = [], []; IN = 7; inn = np.zeros((len(T), 2 * IN - 1, 3)); iu = np.zeros((len(T), 2 * IN - 1, 2))
    for j, t in enumerate(T):
        w, b, h, m = float(s['w'](t)), float(s['b'](t)), float(s['h'](t)), float(s['m'](t)); w = max(w, 1e-5); c = hs * w * np.sqrt(max(0, 1 - abs((t - mid) / rad) ** 3.2)) if h0 < t < h1 else 0
        side = .06 * w * np.sin(np.pi * min(max((t - .35) / .65, 0), 1))                         # the toe leans to the inside of the foot
        th = np.linspace(0, np.arccos(min(1, (c / w)) ** 1.05), 400) ** 1.; z = w * np.cos(th) ** .95; y = h * np.sin(th) ** (2 / m); y[0] = 0
        arc = np.r_[0, np.cumsum(np.hypot(np.diff(z), np.diff(y)))]; q = np.linspace(0, 1, A); z, y = np.interp(q * arc[-1], arc, z), np.interp(q * arc[-1], arc, y)      # points and picture spread evenly up the side
        sh = -side * (y / h); X = np.stack([np.full(A, t * L), b + y, z], 1); R = X.copy(); R[:, 2] = -z; X[:, 2] += side; R[:, 2] += side; up[j] = np.concatenate([X, R[-2::-1]])
        if c: up[j, A - 1, 2] = side + z[-1]
        # opening: the two halves end at the rim; without one they meet on top
        L1.append(X); L2.append(R); uu[j] = np.concatenate([np.stack([np.full(A, .02 + .96 * t), .35 - .34 * (1 - q * (.85 if c else 1))], 1), np.stack([np.full(A - 1, .02 + .96 * t), (.35 + .34 * (1 - q * (.85 if c else 1)))[-2::-1]], 1)])
        yr = b + y[-1]; ins = b + .006; zz = np.array([1, .95, .9, .86, .8, .45, 0]) * c; yy = np.array([yr, yr + .0005, yr - .006, (yr + ins) / 2, ins + .002, ins, ins]) if c else np.full(7, yr)
        q = np.stack([np.full(IN, t * L), yy, zz + side], 1); q2 = q.copy(); q2[:, 2] = side - zz; inn[j] = np.concatenate([q, q2[-2::-1]]); iu[j, :, 0] = .02 + .96 * t; vv = np.array([.925, .93, .945, .955, .965, .972, .975]); iu[j, :, 1] = np.concatenate([vv, vv[-2::-1]])
    X1, X2 = np.array(L1), np.array(L2)
    part(X1, uu[:, :A], True); part(X2[:, ::-1], np.concatenate([uu[:, A - 1:]], 1), True); K[-1][:] = K[-2][0]
    part(inn, iu, True)
    # sole: edge all round, top welt, underside; then the heel block
    def slab(ts, top, bot, grow, ve):
        ring = []; tt = np.concatenate([ts, ts[-2:0:-1]]); sg = np.concatenate([np.ones(len(ts)), -np.ones(len(ts) - 2)])
        for t, g in zip(tt, sg):
            w = float(s['w'](min(max(t, 0), 1))); k = grow(t); side = .06 * w * np.sin(np.pi * min(max((t - .35) / .65, 0), 1)); x = t * L + (.0035 if t > .97 else -.0035 if t < .02 else 0) * (1 if k > .5 else 0); ring.append((x, g * max((w + .0035) * k, 1e-5) + side, t))
        ring.append(ring[0]); r = np.array(ring); y1, y0 = np.array([top(t) for t in r[:, 2]]), np.array([bot(t) for t in r[:, 2]]); u = .02 + .96 * r[:, 2]; o = np.ones(len(r))
        part(np.stack([np.stack([r[:, 0], y0, r[:, 1]], 1), np.stack([r[:, 0], y1, r[:, 1]], 1)]), np.stack([np.stack([u, o * ve[1]], 1), np.stack([u, o * ve[0]], 1)]))
        for y, f in ((y1, True), (y0, False)):
            nT = len(ts); a = np.stack([r[:nT, 0], y[:nT], r[:nT, 1]], 1); b_ = np.stack([r[:nT, 0], y[:nT], np.r_[r[0, 1], r[len(r) - 2:nT - 1:-1, 1], r[nT - 1, 1]]], 1); part(np.stack([a, b_], 1), np.stack([np.stack([u[:nT], np.full(nT, .87)], 1), np.stack([u[:nT], np.full(nT, .89)], 1)], 1), not f)
    ts = np.concatenate([[0, .004, .015, .035, .07, .13], np.linspace(.2, .8, 13), [.87, .92, .955, .98, .993, 1]]); B = lambda t: float(s['b'](t))
    slab(ts, lambda t: B(t) + .0005, lambda t: max(B(t) - s['th'], 0), lambda t: 1., (.735, .825))
    if s['heel']:
        k = s['blk']; hh = s['heel']; tb = np.concatenate([[0, .004, .015, .035, .07, .13], [hh * .8, hh]]) if hh > .17 else np.linspace(0, hh, 8)
        slab(tb, lambda t: B(t) - s['th'] + .001, lambda t: 0., lambda t: .97 if k == 1 else .8, (.735, .825))
        if k < 1:      # a pump's heel tapers to the ground
            q = P[-3]; lo = q[:, 1] < .001; cx = q[:, 0].mean(); q[lo, 0] = .016 + (q[lo, 0] - .016) * .42; q[lo, 2] *= .5; q2 = P[-1]; q2[:, 0] = .016 + (q2[:, 0] - .016) * .42; q2[:, 2] *= .5
    if kind == 'canvas':      # laces over the tongue
        for i, t in enumerate(np.linspace(.47, .67, 5)):
            w, b, h, m = float(s['w'](t)), B(t), float(s['h'](t)), float(s['m'](t)); a = np.linspace(-.46, .46, 7); z = w * a; y = b + h * (1 - np.abs(a) ** 2.1) ** (1 / m) + .0022; x = t * L + a * .008 * (1 if i % 2 else -1); r = .0032
            part(np.stack([np.stack([x - r, y - .003, z], 1), np.stack([x - r * .5, y + .001, z], 1), np.stack([x + r * .5, y + .0005, z], 1), np.stack([x + r, y - .004, z], 1)]), np.tile(np.array([.5, .85]), (4, 7, 1)))
    P, U, I, K = np.concatenate(P), np.concatenate(U), np.concatenate(I), np.concatenate(K)
    f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); ok = np.linalg.norm(f, axis=1) > 1e-10; I, f = I[ok], f[ok]
    _, w = np.unique(np.concatenate([(P * 1e5).round(), K[:, None]], 1), axis=0, return_inverse=True); w = w.ravel(); N = np.zeros((w.max() + 1, 3)); [np.add.at(N, w[I[:, k]], f) for k in range(3)]; N = N[w]
    return P, N / np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None], U, I.ravel().astype(np.uint32)

n = 256; Y, X = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n, indexing='ij'); Tt = (X - .02) / .96; V = np.clip(np.abs(Y - .35) / .34, 0, 1)      # V: 0 on top of the foot, 1 at the sole
def fuzz(k, s=1): a = np.asarray(Image.fromarray((G.random((n, n)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(k)), float); return (a - a.mean()) / a.std() * s
def seam(d, w=.006, dash=None): return np.clip(1 - np.abs(d) / w, 0, 1) * (1 if dash is None else (np.sin(dash * 2 * np.pi) > -.2))
def paint(kind, up=(212, 208, 202), edge=(58, 46, 38), inside=(150, 128, 104), white=None):
    c = np.tile(np.array(up, float), (n, n, 1)); h = np.zeros((n, n)); r = np.full((n, n), .42); g = fuzz(1.2, .5) + fuzz(.6, .5)
    if kind == 'canvas':
        wv = (np.sin(X * n * np.pi / 1.5) + np.sin(Y * n * np.pi / 1.5)) * .5; c *= (1 + .05 * wv + .03 * g)[..., None]; h += wv * .35; r[:] = .85
        cap = np.clip((Tt - (.84 + .05 * V)) * 90, 0, 1)[..., None]; c = c * (1 - cap) + np.array([236, 234, 226.]) * cap; ln = seam(Tt - (.835 + .05 * V), .01); c *= (1 - .45 * ln)[..., None]
        ton = (V < .36) & (Tt > .42) & (Tt < .71); c[ton] *= .82; ed = seam(V - .38, .03) * (Tt > .42) * (Tt < .71); c *= (1 - .3 * ed)[..., None]
        for t in np.linspace(.47, .67, 5):
            d = np.hypot((Tt - t) * 1.0, (V - .47) * .32); e = np.clip((.011 - d) * 200, 0, 1)[..., None]; c = c * (1 - e) + np.array([205, 205, 205.]) * e
        q = seam(V - .2 - Tt * 1.8, .018, X * 40) * (Tt < .45); c = c * (1 - .7 * q[..., None]) + 235 * .7 * q[..., None]
        bk = np.clip((.045 - Tt) * 90, 0, 1)[..., None]; c = c * (1 - bk) + np.array([236, 234, 226.]) * bk
    else:
        crease = np.clip(1 - np.abs(Tt - .66 - .02 * np.sin(Y * 25)) / .05, 0, 1) * np.clip(1 - V * 1.1, 0, 1); c *= (1 + .012 * g)[..., None]; h += g * .2 - crease * .4 * (np.sin(Tt * 330) > 0)
        burn = np.clip((Tt - .8) * 3, 0, 1) * .3 + np.clip((.1 - Tt) * 5, 0, 1) * .22; c *= (1 - burn * (kind != 'pump'))[..., None]; r[:] = .3 if kind == 'pump' else .38
        if kind == 'loafer':      # moc seam round the toe, a penny strap
            z = .5 * (1 - np.clip((Tt - .6) / .29, 0, 1) ** 2.4) ** .5 + .06; s = np.where(Tt < .895, V - z, 1); d = np.where(Tt > .52, np.minimum(np.abs(s), np.abs(Tt - .893) * 3 + np.clip(V - .1, 0, 1)), 1); q = seam(d, .05); c *= (1 - .42 * q)[..., None]; h -= q * 2
            q = seam(d - .085, .018, X * 46); c *= (1 + .16 * q)[..., None]
            st = (Tt > .515) & (Tt < .585) & (V < .8); c[st] *= .9; h[st] += 1.2
            for t in (.512, .588): q = seam(Tt - t, .008) * (V < .82); c *= (1 - .45 * q)[..., None]; h -= q
            d = np.hypot((Tt - .55) / .022, V / .2); c[d < 1] *= .28
        if kind == 'boot':        # elastic gusset at the ankle, pull tabs, seams
            g0 = np.abs(Tt - .235) < .045 + .035 * (1 - V); el = g0 & (V < .72); c[el] = np.array([70, 66, 62.]) * (1 + .25 * np.sin(X * n * np.pi * .9)[el])[:, None]; r[el] = .9
            for k in (-1, 1): q = seam(Tt - .235 - k * (.053 + .035 * (1 - V)), .006) * (V < .76); c *= (1 - .35 * q)[..., None]; h -= q
            q = seam(Tt - (.56 + .12 * V), .008); c *= (1 - .4 * q)[..., None]; h -= q; tab = Tt < .025; c[tab] *= .7
    ao = 1 - .34 * np.clip((V - .82) * 5.5, 0, 1); rim = 1; c *= (ao * rim)[..., None]
    e = (Y > .715); c[e] = np.array(white or edge, float); fz = (1 + .015 * fuzz(1.))[..., None]
    if white:
        q = seam(Y - .752, .007); c[e] *= (1 - .5 * q[e])[:, None]; st = (np.abs(Y - .765) < .005); c[st] = np.array([170, 34, 40.]); c[(Y > .845) & (Y < .855)] = 246
    else: q = (np.abs(Y - .742) < .008) & (np.sin(X * 60 * np.pi) > 0); c[q] = np.array(edge) * 1.9
    c[(Y > .9)] = np.array(inside, float); k = np.clip((Y - .93) / .035, 0, 1)[..., None]; c = np.where((Y > .9)[..., None], c * (1 - .62 * k), c); r[e] = .6; r[Y > .9] = .9; h[e] = 0
    gy, gx = np.gradient(h); N = np.dstack([-gx * .55, gy * .55, np.ones_like(h)]); N /= np.linalg.norm(N, axis=2)[..., None]
    return Image.fromarray(np.clip(c * fz, 0, 255).astype(np.uint8)), Image.fromarray(((N * .5 + .5) * 255).astype(np.uint8)), Image.fromarray(np.dstack([r * 255] * 3).astype(np.uint8))
