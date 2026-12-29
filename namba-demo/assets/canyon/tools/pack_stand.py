#!/usr/bin/env python3
"""python -I pack_stand.py <downloads dir> <out dir>: the goods of the coffee stand in the canyon (iced coffees, bean bags, jars, cakes, stools): one geometry file and one 1024 atlas, format of assets/props/tools/pack.py. Sources: assets/props/LICENSE.md."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); PK = HERE + '/../../props/tools/pack.py'; sys.path.insert(0, HERE + '/../../props/tools')
exec(open(PK).read().split('# --- shoes: one geometry')[0].replace("__file__", "PK"))
AT, T = 1024, 256; COL = Image.new('RGB', (AT, AT), (128, 128, 128)); props = {}
from PIL import ImageDraw, ImageFont
def tile(im):
    global slot; x, y = slot % 4 * 256, slot // 4 * 256; slot += 1; COL.paste(im.convert('RGB').resize((256, 256), Image.LANCZOS), (x, y)); return x / AT, y / AT
def put(nm, g, off, lods): P, N, U, I = g; add(nm, P, N, U, I, off, lods, 2, 256)
rng = np.random.default_rng(11)
def lathe(prof, n=28, cap=True):
    """prof: [(radius, height, v)]; smooth except where a point is given twice"""
    p = np.array(prof, float); a = np.linspace(0, 2 * np.pi, n + 1); d = np.gradient(p[:, :2], axis=0)
    same = np.r_[False, np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1) < 1e-7]; Q, Nn, U, I = [], [], [], []
    seg = [0] + list(np.nonzero(same)[0]) + [len(p)]
    for s0, s1 in zip(seg[:-1], seg[1:]):
        q = p[s0:s1]; t = np.gradient(q[:, :2], axis=0) if len(q) > 1 else np.array([[1., 0]]); t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]; k = sum(map(len, Q))
        for j in range(len(q)):
            Q.append(np.stack([q[j, 0] * np.cos(a), np.full(n + 1, q[j, 1]), q[j, 0] * np.sin(a)], 1)); Nn.append(np.stack([t[j, 1] * np.cos(a), np.full(n + 1, -t[j, 0]), t[j, 1] * np.sin(a)], 1)); U.append(np.stack([a / 2 / np.pi, np.full(n + 1, q[j, 2])], 1))
        i = (np.arange(len(q) - 1)[:, None] * (n + 1) + np.arange(n)).ravel() + k; I.append(np.stack([i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2], 1).reshape(-1, 3))
    return np.concatenate(Q), np.concatenate(Nn), np.concatenate(U), np.concatenate(I).ravel().astype(np.uint32)
def join(*gs):
    k, o = 0, [[], [], [], []]
    for P, N, U, I in gs: o[0].append(P); o[1].append(N); o[2].append(U); o[3].append(I + k); k += len(P)
    return [np.concatenate(x) for x in o[:3]] + [np.concatenate(o[3]).astype(np.uint32)]
def rod(a, b, r, uv, n=8):
    a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); x = np.cross(d, [0, 0, 1.]); x /= np.linalg.norm(x); y = np.cross(d, x); t = np.linspace(0, 2 * np.pi, n + 1); N = np.cos(t)[:, None] * x + np.sin(t)[:, None] * y
    P = np.concatenate([a + N * r, b + N * r]); i = np.arange(n); return P, np.concatenate([N, N]), np.tile([uv], (len(P), 1)).astype(float), np.stack([i, i + 1, i + n + 1, i + 1, i + n + 2, i + n + 1], 1).ravel().astype(np.uint32)
def fnt(s, b=True):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, s)
    return ImageFont.load_default()
def noise(n, o=6):
    a = np.zeros((n, n))
    for k in range(o): m = 4 * 2 ** k; a += np.asarray(Image.fromarray(rng.random((m, m)).astype(np.float32)).resize((n, n), Image.BICUBIC)) / 2 ** k
    return (a - a.min()) / np.ptp(a)
K = 512; yy, xx = np.mgrid[0:K, 0:K] / K
# ---- iced coffee: what you see through a clear cup, painted on it: coffee, ice against the wall, drops of water; rows from the top: lid 0-.12, clear rim .12-.2, drink below
def iced(top, bottom, milk):
    t = np.clip((yy - .2) / .8, 0, 1) + (noise(K) - .5) * milk; c = np.array(top)[None, None] * (1 - np.clip(t, 0, 1))[..., None] + np.array(bottom)[None, None] * np.clip(t, 0, 1)[..., None]; im = Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)); ice = Image.new('L', (K, K), 0); edge = Image.new('L', (K, K), 0); d, e = ImageDraw.Draw(ice), ImageDraw.Draw(edge)
    for i in range(30):
        x, y, s, a = rng.random() * K, K * (.21 + .5 * rng.random() ** 1.6), K * (.055 + .03 * rng.random()), rng.random() * 1.57; q = [(x + s * 1.2 * np.cos(a + k * np.pi / 2 + .78), y + s * np.sin(a + k * np.pi / 2 + .78)) for k in range(4)]
        for ox in (-K, 0, K): r = [(u + ox, v) for u, v in q]; d.polygon(r, fill=int(70 + 90 * rng.random())); e.line(r + r[:1], fill=170, width=4)
    c = np.asarray(im, float); m = np.asarray(ice.filter(ImageFilter.GaussianBlur(2)), float)[..., None] / 255; g = np.asarray(edge.filter(ImageFilter.GaussianBlur(1.4)), float)[..., None] / 255; lite = np.array([226, 214, 196.]); c = c * (1 - m * .55) + lite * m * .55; c = c * (1 - g * .35) + 250 * g * .35
    w = Image.new('L', (K, K), 0); d = ImageDraw.Draw(w)
    for i in range(420): x, y, s = rng.random() * K, K * (.24 + .74 * rng.random()), 1 + 2.4 * rng.random() ** 3; d.ellipse([x - s, y - s, x + s, y + s * 1.25], fill=int(90 + 110 * rng.random()))
    w = np.asarray(w.filter(ImageFilter.GaussianBlur(.8)), float)[..., None] / 255; c = c * (1 - w * .5) + 235 * w * .5
    rim = ((yy > .12) & (yy < .2))[..., None]; c = np.where(rim, np.array([206, 206, 200.]) + 26 * np.sin(xx * 40)[..., None], c); lid = (yy <= .12)[..., None]; c = np.where(lid, np.array([224, 226, 225.]) - 40 * (np.abs(((yy * 60) % 1) - .5) < .12)[..., None], c); c[:10, :40] = (38, 40, 40); return Image.fromarray(np.clip(c, 0, 255).astype(np.uint8))
cup = lathe([(0, 0, .99), (.028, 0, .99), (.0305, .004, .97), (.034, .05, .68), (.0385, .104, .2), (.0392, .112, .13), (.0392, .112, .11), (.0412, .1125, .10), (.0412, .119, .08), (.039, .121, .06), (.034, .1215, .05), (.0, .1225, .03)]); straw = rod((.006, .118, 0), (.016, .185, .004), .0032, (.04, .008))
for nm, top, bot, mk in (('ice_black', (74, 38, 20), (30, 14, 8), .25), ('ice_latte', (150, 96, 58), (214, 184, 148), .9)): put(nm, join(cup, straw), tile(iced(top, bot, mk)), (700, 220, 70))
# ---- paper cup, upside down in a stack or upright; white with the layers of the canyon printed around it
c = np.full((K, K, 3), 236.) - 10 * noise(K)[..., None]; w = .035 * np.sin(xx * 2 * np.pi) + .015 * np.sin(xx * 6 * np.pi + 1)
for k, col in enumerate(((196, 116, 60), (150, 92, 62), (206, 160, 104), (120, 70, 52))): y0 = .56 + k * .09 + w * (1 - k * .15); c = np.where(((yy > y0) & (yy < y0 + .075))[..., None], np.array(col, float), c)
im = Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
for x in (128, 384): d.text((x, 190), 'STRATA', fill=(52, 40, 34), font=fnt(46), anchor='mm')
pc = tile(im); body = lathe([(0, .002, .99), (.027, .002, .99), (.0275, 0, .98), (.029, .004, .96), (.039, .092, .06), (.0405, .0945, .04), (.0395, .097, .02), (.0375, .095, .03), (.03, .03, .03), (0, .028, .03)]); put('cup_paper', body, pc, (360, 130, 50))
st = [lathe([(.0405, .003 + i * .011, .02), (.0408, .0065 + i * .011, .04), (.0395, .011 + i * .011, .05)], 20) for i in range(12)]; s2 = lathe([(.039, .135, .06), (.029, .222, .96), (0, .224, .99)]); put('cup_stack', join(*st, s2), pc, (900, 300, 60))
# ---- bean bag: a filled pouch, creased top, a printed label; the game tints the paper
n = noise(K, 7); c = 214 + 40 * (n - .5) - 26 * np.exp(-((yy - .16) / .012) ** 2) - 20 * np.exp(-((yy - .1) / .008) ** 2); c = np.dstack([c] * 3); im = Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); x0, x1, y0, y1 = 116, 396, 206, 420; d.rectangle([x0, y0, x1, y1], fill=(240, 234, 222))
for k, col in enumerate(((196, 116, 60), (150, 92, 62), (206, 160, 104))): d.polygon([(x, y0 + 14 + k * 20 + 7 * np.sin(x / 40 + k * .6)) for x in range(x0, x1 + 1, 6)] + [(x, y0 + 30 + k * 20 + 7 * np.sin(x / 40 + k * .6 + .2)) for x in range(x1, x0 - 1, -6)], fill=col)
d.text((256, 306), 'STRATA', fill=(46, 36, 30), font=fnt(48), anchor='mm'); [d.rectangle([256 - v, 344 + i * 20, 256 + v, 350 + i * 20], fill=(120, 108, 96)) for i, v in enumerate((90, 60, 74))]
def pouch(w, h, dp, m=13):
    v = np.linspace(0, 1, 15); o = []
    for s in (1, -1):
        X, V = np.meshgrid(np.linspace(-1, 1, m), v, indexing='ij'); full = np.clip(np.sin(np.pi * np.clip(V * .86 + .16, 0, 1)) ** .5, 0, 1) * np.where(V > .84, .15, 1); z = s * dp / 2 * full * (1 - np.abs(X) ** 3.2) + .003 * np.sin(X * 7 + V * 9) * full; P = np.stack([X * w / 2 * (1 - .05 * np.sin(np.pi * V)), V * h, z], 2)
        N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)) * s; N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]; k = len(v); i = (np.arange(m - 1)[:, None] * k + np.arange(k - 1)).ravel(); t = np.stack([i, i + k, i + 1, i + 1, i + k, i + k + 1], 1).reshape(-1, 3); t = t if s > 0 else t[:, ::-1]
        o.append((P.reshape(-1, 3), N.reshape(-1, 3), np.stack([(X * s + 1) / 2, 1 - V], 2).reshape(-1, 2), t.ravel().astype(np.uint32)))
    return join(*o)
put('bean_bag', pouch(.135, .235, .075), tile(im), (420, 160, 50))
# ---- roasted beans, seen in heaps behind glass; jar with a cork lid
im = Image.new('RGB', (K, K), (22, 12, 7)); d = ImageDraw.Draw(im)
for i in range(2600):
    x, y, a, s = rng.random() * K, 90 + rng.random() * (K - 90), rng.random() * np.pi, 11 + 3 * rng.random(); b = .55 + .75 * (i / 2600) * (.6 + .6 * rng.random()); e = Image.new('L', (40, 40), 0); q = ImageDraw.Draw(e); q.ellipse([20 - s, 20 - s * .66, 20 + s, 20 + s * .66], fill=255); f = Image.new('RGB', (40, 40), tuple(int(v * b) for v in (92, 52, 30))); q = ImageDraw.Draw(f); q.ellipse([20 - s * .6, 20 - s * .5, 20 + s * .3, 20 - s * .1], fill=tuple(int(v * b) for v in (150, 96, 62))); q.line([20 - s, 20 + 1, 20, 21 + s * .12, 20 + s, 19], fill=(26, 13, 8), width=2)
    A = np.degrees(a); im.paste(f.rotate(A), (int(x) - 20, int(y) - 20), e.rotate(A)); ox = -K if x > K / 2 else K; im.paste(f.rotate(A), (int(x + ox) - 20, int(y) - 20), e.rotate(A))
c = np.asarray(im, float).copy(); g = noise(K); c[:64] = (np.array([176, 132, 88]) * (.8 + .4 * g[:64, :, None])); c[64:96] = np.array([190, 188, 180]) * (.92 + .1 * g[64:96, :, None]); bn = tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)))
put('jar_beans', lathe([(0, 0, .99), (.054, 0, .99), (.058, .006, .97), (.058, .15, .2), (.057, .165, .175), (.05, .176, .14), (.05, .178, .11), (.053, .178, .10), (.053, .2, .02), (0, .201, .01)]), bn, (420, 160, 50)); put('beans', lathe([(.0, .03, .2), (.05, .022, .5), (.1, 0, .95)], 16), bn, (120, 60, 30))
# ---- scans (Poly Haven, CC0)
def scan(name, lods, nm=None, size=None):
    j, img, P, N, U, I, m = load(f'{SRC}/mod/{name}/{name}.gltf'); P = P * (size / np.ptp(P[:, 1]) if size else 1); put(nm or name, (P, N, np.mod(U, 1.0001), I), tile(img(m['pbrMetallicRoughness']['baseColorTexture']['index'])), lods)
scan('carrot_cake', (1400, 400, 90)); scan('strawberry_chocolate_cake', (1400, 400, 90), 'choco_cake'); scan('metal_jug', (600, 200, 60)); scan('bar_chair_round_01', (1800, 600, 180), 'bar_chair'); scan('wooden_stool_01', (900, 300, 90), 'stool')
print('tiles', slot, 'of 16'); exec('blob, meta' + open(PK).read().split('blob, meta', 1)[1].split("COL.save")[0])
if len(sys.argv) > 3: COL.save(sys.argv[3])
gputex.write(f'{OUT}/col', COL, True, 'bc7'); gputex.write(f'{OUT}/col', COL, True, 'astc', 512)
