#!/usr/bin/env python3
"""python pack.py <downloads dir> <out dir>: scanned models -> one small geometry file + one picture atlas (sources: ../LICENSE.md)."""
import ctypes, glob, gzip, io, json, os, struct, sys
import numpy as np, meshoptimizer as mo
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import gputex, shoes
# the binding leaves this one function's C signature undeclared, which crashes: declare it (meshoptimizer.h)
_f, _u, _z = ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_uint), ctypes.c_size_t
from meshoptimizer import simplifier as _s
_s.lib.meshopt_simplifyWithAttributes.argtypes = [_u, _u, _z, _f, _z, _z, _f, _z, _f, _z, ctypes.POINTER(ctypes.c_ubyte), _z, ctypes.c_float, ctypes.c_uint, _f]
_s.lib.meshopt_simplifyWithAttributes.restype = _z
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
AT, T = 2048, 512; COL = Image.new('RGB', (AT, AT), (128, 128, 128)); NRM = Image.new('RGB', (AT, AT), (128, 128, 180)); slot = sub = 0; props = {}

def gltf(path):
    b = open(path, 'rb').read()
    if b[:4] == b'glTF':
        n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bufs = [b[28 + n:]]
    else:
        j = json.loads(b); bufs = [open(os.path.join(os.path.dirname(path), os.path.basename(x['uri'])), 'rb').read() for x in j['buffers']]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; dt = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[a['componentType']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); s = v.get('byteStride'); sz = np.dtype(dt).itemsize * k; raw = bufs[v.get('buffer', 0)]
        if s and s != sz: return np.stack([np.frombuffer(raw, dt, k, o + q * s) for q in range(a['count'])])
        return np.frombuffer(raw, dt, a['count'] * k, o).reshape(-1, k)
    def img(t):
        im = j['images'][j['textures'][t]['source']]
        if 'uri' in im: return Image.open(os.path.join(os.path.dirname(path), im['uri']))
        v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(bufs[0][o:o + v['byteLength']]))
    return j, acc, img
def mats(j):
    out = []
    def go(i, M):
        n = j['nodes'][i]; L = np.eye(4)
        if 'matrix' in n: L = np.array(n['matrix']).reshape(4, 4).T
        else:
            x, y, z, w = n.get('rotation', [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            L[:3, :3] = R * np.array(n.get('scale', [1, 1, 1])); L[:3, 3] = n.get('translation', [0, 0, 0])
        M = M @ L
        if 'mesh' in n: out.append((n['mesh'], M))
        for c in n.get('children', []): go(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']: go(r, np.eye(4))
    return out
def tile(col, nrm=None, rough=None, rgh=.6, half=False):
    """put one picture set into the atlas; returns its offset. half: four of them share one tile"""
    global slot, sub
    if half:
        if sub % 4 == 0: sub = slot * 4; slot += 1
        x, y = sub // 4 % 4 * 512 + sub % 2 * 256, sub // 16 * 512 + sub % 4 // 2 * 256; sub += 1
    else: x, y = slot % 4 * 512, slot // 4 * 512; slot += 1
    T = 256 if half else 512
    COL.paste(col.convert('RGB').resize((T, T), Image.LANCZOS), (x, y))
    n = np.asarray(nrm.convert('RGB').resize((T, T), Image.LANCZOS)) if nrm else np.full((T, T, 3), 128, np.uint8)
    r = np.asarray(rough.convert('RGB').resize((T, T), Image.LANCZOS))[..., 1] if rough else np.full((T, T), int(rgh * 255), np.uint8)
    NRM.paste(Image.fromarray(np.dstack([n[..., 0], n[..., 1], r])), (x, y)); return x / AT, y / AT
def lod(P, N, U, I, tris, err):
    P, N, U, I = P.astype(np.float32).copy(), N.astype(np.float32).copy(), U.astype(np.float32).copy(), I.astype(np.uint32).copy(); d = np.zeros_like(I)
    if len(I) > tris * 3:
        k = mo.simplify_with_attributes(d, I, P, np.concatenate([N, U], 1).astype(np.float32).copy(), np.float32([.3, .3, .3, 1.5, 1.5]), target_index_count=tris * 3, target_error=err)
        if k > tris * 3 * 1.25: k = mo.simplify_sloppy(d, I, P, target_index_count=tris * 3, target_error=1.)
        I = d[:k]
    u, inv = np.unique(I, return_inverse=True); return P[u], N[u], U[u], inv.astype(np.uint16)
def add(name, P, N, U, I, off, lods, pad=3, T=T, err=(.02, .08, .3)):
    lo, hi = P.min(0), P.max(0); P = P - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])      # centred, standing on y = 0
    U = np.clip(U, 0, 1); U = np.stack([off[0] + (U[:, 0] * (T - 2 * pad) + pad) / AT, off[1] + (U[:, 1] * (T - 2 * pad) + pad) / AT], 1)
    L = [lod(P, N, U, I, t, e) for t, e in zip(lods, err)]; props[name] = L
    print(f'{name:12} size {np.round((hi - lo), 3)} source {len(I) // 3} ->', [len(l[3]) // 3 for l in L])
def load(path, only=None):
    j, acc, img = gltf(path); Ps, Ns, Us, Is, n = [], [], [], [], 0; m = None
    for mi, M in mats(j):
        for p in j['meshes'][mi]['primitives']:
            if only and only not in j['meshes'][mi].get('name', '') + j['nodes'][0].get('name', ''): pass
            a = p['attributes']; P = acc(a['POSITION']) @ M[:3, :3].T + M[:3, 3]; N = acc(a['NORMAL']) @ np.linalg.inv(M[:3, :3]); N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
            Ps.append(P); Ns.append(N); Us.append(acc(a['TEXCOORD_0'])); Is.append(acc(p['indices']).ravel().astype(np.uint32) + n); n += len(P); m = p['material']
    return j, img, np.concatenate(Ps), np.concatenate(Ns), np.concatenate(Us), np.concatenate(Is), j['materials'][m]
def scan(name, lods, sc=1, part=None, half=False):
    f = glob.glob(f'{SRC}/ph/{name}/*.gltf')[0]; j, img, P, N, U, I, m = load(f)
    if part is not None:      # several objects side by side in one file: keep one (split on connected x ranges)
        lo, hi = part(P); keep = ((P >= lo) & (P <= hi)).all(1); I = I.reshape(-1, 3); I = I[keep[I].all(1)].ravel()
        u, inv = np.unique(I, return_inverse=True); P, N, U, I = P[u], N[u], U[u], inv.astype(np.uint32)
    g = m['pbrMetallicRoughness']; off = tile(img(g['baseColorTexture']['index']), img(m['normalTexture']['index']), img(g['metallicRoughnessTexture']['index']), half=half)
    add(name, P * sc, N, U, I, off, lods, T=256 if half else T); return off

# --- shoes: one geometry, three colourways ---
j, img, P, N, U, I, m = load(f'{SRC}/shoe/shoe.glb'); mm = j['materials']
nr, rg = img(mm[0]['normalTexture']['index']), img(mm[0]['pbrMetallicRoughness']['metallicRoughnessTexture']['index'])
for k, nm in enumerate(('shoe_midnight', 'shoe_beach', 'shoe_street')):
    add(nm, P, N, U, I, tile(img(mm[k]['pbrMetallicRoughness']['baseColorTexture']['index']), nr, rg), (2000, 420, 90))
# two more colourways, repainted from the pink one: upper, lining and net, sole kept
src = np.asarray(img(mm[1]['pbrMetallicRoughness']['baseColorTexture']['index']).convert('RGB').resize((1024, 1024), Image.LANCZOS), float); mx, mn = src.max(2), src.min(2); sat = np.clip((mx - mn - 14) / 26, 0, 1)[..., None]; dark = np.clip((120 - mx) / 50, 0, 1)[..., None]
for nm, A, B in (('shoe_white', (232, 231, 227), (186, 188, 190)), ('shoe_sand', (190, 158, 118), (92, 74, 58))):
    c = src * (1 - np.maximum(sat, dark)) + np.array(A, float) * (mx / 185.)[..., None] * sat * (1 - dark) + np.array(B, float) * (.8 + mx / 200.)[..., None] * dark
    add(nm, P, N, U, I, tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), nr, rg, half=True), (2000, 420, 90), 2, 256)
# rubber boots: the green made neutral so the game can tint them, the maker's name painted over
j, acc, img = gltf(f'{SRC}/ph/rubber_boots/rubber_boots_1k.gltf'); a = j['meshes'][0]['primitives'][0]; q = a['attributes']; P, N, U, I = acc(q['POSITION']), acc(q['NORMAL']), acc(q['TEXCOORD_0']), acc(a['indices']).ravel().astype(np.uint32); g = j['materials'][0]
c = np.asarray(img(g['pbrMetallicRoughness']['baseColorTexture']['index']).convert('RGB'), float).copy(); k = c.shape[0] / 512
for x, y in ((222, 23), (322, 198)): x, y = int(x * k), int(y * k); w, h = int(32 * k), int(15 * k); c[y:y + h, x:x + w] = c[y + h + 2, x]
gr = np.clip((c[..., 1] - c[..., 0] - 12) / 14, 0, 1)[..., None]; c = c * (1 - gr) + np.array([214, 213, 210.]) * (c[..., 1] / 50.)[..., None] * gr
turn = lambda v: np.stack([v[:, 2], v[:, 1], -v[:, 0]], 1); add('rubber_boot', turn(P), turn(N), U, I, tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), img(g['normalTexture']['index']), img(g['pbrMetallicRoughness']['metallicRoughnessTexture']['index']), half=True), (1800, 420, 90), 2, 256, (.004, .05, .3))
for kind, kw in (('loafer', {}), ('boot', {}), ('pump', dict(up=(222, 210, 200), edge=(150, 128, 112))), ('canvas', dict(up=(34, 48, 88), white=(236, 234, 228), inside=(210, 205, 196)))):
    P, N, U, I = shoes.build(kind); add(kind, P, N, U, I, tile(*shoes.paint(kind, **kw), half=True), (1500, 380, 84), 2, 256)
add('canvas_white', P, N, U, I, tile(*shoes.paint('canvas', up=(226, 222, 210), white=(238, 236, 230), inside=(196, 186, 168)), half=True), (1500, 380, 84), 2, 256)
scan('croissant', (900, 160, 40))
scan('wicker_basket_01', (1800, 400, 70)); scan('cardboard_box_01', (300, 60, 24)); scan('wooden_cutting_board', (300, 80, 24))
scan('potted_plant_04', (2600, 700, 160))
buns = scan('hamburger_buns', (900, 240, 60))
scan('lemon', (300, 80, 24), half=True)
def bread(n, name, lods, sc=1, yaw=0, tone=(1, 1, 1)):
    """ambientCG photo scan (OBJ, y up)"""
    f = glob.glob(f'{SRC}/bread/lq/3DBread{n:03d}/*.obj')[0]; V, VT, VN, F = [], [], [], []
    for l in open(f):
        t = l.split()
        if not t: continue
        if t[0] == 'v': V.append(t[1:4])
        elif t[0] == 'vt': VT.append(t[1:3])
        elif t[0] == 'vn': VN.append(t[1:4])
        elif t[0] == 'f': c = [q.split('/') for q in t[1:]]; F += [q for k in range(1, len(c) - 1) for q in (c[0], c[k], c[k + 1])]
    F = np.array(F, int) - 1; u, I = np.unique(F, axis=0, return_inverse=True); V, VT, VN = (np.array(a, float) for a in (V, VT, VN))
    P, U, N = V[u[:, 0]] * sc, VT[u[:, 1]], VN[u[:, 2]]; c, s = np.cos(yaw), np.sin(yaw); R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    m = f[:-4]; ao = np.asarray(Image.open(m + '_AmbientOcclusion.jpg').convert('L').resize((1024, 1024)), float) / 255; col = np.clip(np.asarray(Image.open(m + '_Color.jpg').convert('RGB').resize((1024, 1024)), float) * tone, 0, 255)
    off = tile(Image.fromarray((col * (.55 + .45 * ao)[..., None]).astype(np.uint8)), Image.open(m + '_NormalGL.jpg'), rgh=.68, half=True)
    add(name, P @ R.T, N @ R.T, np.stack([U[:, 0], 1 - U[:, 1]], 1), I.ravel().astype(np.uint32), off, lods, 2, 256)
BL = (560, 170, 44)
for n, nm, *k in ((2, 'pretzelbun'), (3, 'campagne'), (5, 'bagel', 1, 0, (1.15, 1.12, 1.05)), (7, 'milkroll'), (10, 'oatroll', 1, 0, (1.15, 1.1, 1)), (11, 'baguette', 2.6, 0, (1.32, 1.16, .88)), (12, 'applepie', 1, 0, (1.28, 1.27, 1.2)), (13, 'poppyroll')): bread(n, nm, BL, *k)

# --- made here: melon pan (cracked sugar crust) and kakigori (shaved ice in a glass), no scan to be had ---
rng = np.random.default_rng(7)
def noise(n, o=5):
    a = np.zeros((n, n))
    for k in range(o): m = 4 * 2 ** k; a += np.asarray(Image.fromarray(rng.random((m, m)).astype(np.float32)).resize((n, n), Image.BICUBIC)) / 2 ** k
    return (a - a.min()) / np.ptp(a)
def nmap(h, s):
    gy, gx = np.gradient(h); v = np.dstack([-gx * s, gy * s, np.ones_like(h)]); v /= np.linalg.norm(v, axis=2)[..., None]; return Image.fromarray(((v * .5 + .5) * 255).astype(np.uint8))
def dome(prof, seg=48, wob=0.):
    """lathe with planar uv from above"""
    P, U = [], []
    for r, y in prof:
        for s in range(seg + 1):
            a = 2 * np.pi * s / seg; rr = r * (1 + wob * np.sin(a * 3 + y * 40) + wob * .6 * np.sin(a * 7 + 1)); P.append((rr * np.cos(a), y, rr * np.sin(a)))
    P = np.array(P); n = len(prof); I = []
    for i in range(n - 1):
        for s in range(seg):
            a, b = i * (seg + 1) + s, (i + 1) * (seg + 1) + s; I += [a, a + 1, b, b, a + 1, b + 1]      # seen from outside
    I = np.array(I, np.uint32); F = P[I].reshape(-1, 3, 3); fn = np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]); N = np.zeros_like(P); [np.add.at(N, I[k::3], fn) for k in range(3)]
    for i in range(n): a, b = i * (seg + 1), i * (seg + 1) + seg; N[a] = N[b] = N[a] + N[b]
    return P, N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None], I
# polar picture: distance from the centre follows the arc of the dome, so the sides are not stretched
def polar(P, prof):
    r, y = np.array(prof).T; arc = np.concatenate([[0], np.cumsum(np.hypot(np.diff(r), np.diff(y)))]); arc = arc / arc[-1]; seg = len(P) // len(prof); d = np.repeat(arc, seg) * .49; a = np.arctan2(P[:, 2], P[:, 0]); return np.stack([.5 + d * np.cos(a), .5 + d * np.sin(a)], 1)
def melon(n):
    """height and colour of the cookie crust: puffed diamonds, scored lines that opened in the oven, sugar"""
    q = np.linspace(-1, 1, n); X, Y = np.meshgrid(q, q); R = np.hypot(X, Y); a, b, f = noise(n, 4), noise(n, 4), noise(n, 7)
    u, v = (X + Y) * 2.35 + (a - .5) * .5 + .5, (X - Y) * 2.35 + (b - .5) * .5 + .5; du, dv = np.abs(u - np.round(u)), np.abs(v - np.round(v)); l = np.minimum(du, dv)
    w = .055 + .05 * noise(n, 4); groove = np.clip(1 - l / w, 0, 1) ** .7 * np.clip((.86 - R) * 6, 0, 1); puff = np.clip(l / .5, 0, 1) ** .5
    h = puff * .55 - groove * .5 + (f - .5) * .35; tan = np.clip(puff * 1.2 - .35 + (a - .5) * 1.1, 0, 1)
    c = np.array([240, 205, 132.]) * (1 - tan[..., None]) + np.array([214, 158, 76.]) * tan[..., None]; g = groove[..., None]; c = c * (1 - g * .75) + np.array([196, 132, 62.]) * g * .75
    e = np.clip((R - .62) * 3.2, 0, 1)[..., None]; c = c * (1 - e) + np.array([206, 142, 70.]) * e; c = c * (.86 + .28 * f[..., None])
    s = np.asarray(Image.fromarray(((rng.random((n, n)) > .972) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(n / 900)), float)[..., None] / 255 * np.clip((.8 - R) * 4, 0, 1)[..., None] * 1.6; c = c * (1 - np.clip(s, 0, .8)) + np.array([255, 250, 238.]) * np.clip(s, 0, .8)
    return h, Image.fromarray(np.clip(c, 0, 255).astype(np.uint8))
MP = [(.0001, .052), (.012, .0517), (.024, .05), (.036, .0465), (.046, .04), (.0535, .031), (.0572, .021), (.056, .01), (.049, .0015), (.0001, 0)]
h, c = melon(1024); Image.fromarray((np.clip(h + .5, 0, 1) * 65535).astype(np.uint16)).save(f'{SRC}/melon_h.png'); c.save(f'{SRC}/melon_c.png')
hs = np.asarray(Image.fromarray(h.astype(np.float32)).resize((T, T), Image.BOX)); q = np.linspace(-1, 1, T); X, Y = np.meshgrid(q, q); P, N, I = dome(MP, 32, .012); U = polar(P, MP)
hv = (np.asarray(Image.fromarray((np.clip(hs + .5, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)), float) / 255 - .5)[(U[:, 1] * (T - 1)).astype(int), (U[:, 0] * (T - 1)).astype(int)]; top = N[:, 1] > .1; P = P + N * (hv * .0045 * top)[:, None]
# in the game a melon pan is a few dozen pixels wide: the scored lines get their shadow painted in, or they vanish
sh = np.clip((np.asarray(Image.fromarray((np.clip(h + .5, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)), float) / 255 - .36) / .34, 0, 1)[..., None]; R = np.hypot(*np.meshgrid(np.linspace(-1, 1, 1024), np.linspace(-1, 1, 1024)))[..., None]
sh = np.where(R < .84, sh, 1); cg = np.asarray(c, float); cg = cg * sh ** .5 + np.array([168, 100, 42.]) * (1 - sh ** .5); cg = cg * (1.08 + .1 * np.clip(R - .55, 0, 1))
add('melonpan', P, N, U, I, tile(Image.fromarray(np.clip(cg, 0, 255).astype(np.uint8)), nmap(hs * 7, 1.), rgh=.7), (620, 180, 48))
n1, n2 = noise(T), noise(T, 7); q = np.linspace(0, 1, T); X, Y = np.meshgrid(q, q)
# shokupan (the tall sandwich loaf, three humps) and curry pan (fried crumbs), jam jar: made here too
def uvbox(P, N):      # left half of the picture: sides, right half: top
    a = np.abs(N); top = a[:, 1] > np.maximum(a[:, 0], a[:, 2]); s = np.ptp(P, 0); lo = P.min(0); q = (P - lo) / s
    return np.where(top[:, None], np.stack([.52 + .46 * q[:, 0], q[:, 2]], 1), np.stack([.02 + .46 * np.where(a[:, 0] > a[:, 2], q[:, 2], q[:, 0]), 1 - q[:, 1]], 1))
def grid(f, nu, nv):
    P = np.array([f(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]); I = []
    for j in range(nv):
        for i in range(nu): a, b = j * (nu + 1) + i, (j + 1) * (nu + 1) + i; I += [a, a + 1, b, b, a + 1, b + 1]
    I = np.array(I, np.uint32); F = P[I].reshape(-1, 3, 3); fn = np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]); N = np.zeros_like(P); [np.add.at(N, I[k::3], fn) for k in range(3)]
    for j in range(nv + 1): a, b = j * (nu + 1), j * (nu + 1) + nu; N[a] = N[b] = N[a] + N[b]
    return P, N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None], I
def loaf(u, v):
    a, z = 2 * np.pi * u, 2 * v - 1; c, s = np.cos(a), np.sin(a); k = 1 / max(abs(c) ** 5 + abs(s) ** 5, 1e-9) ** .2; e = max(1 - abs(z) ** 9, 0) ** (1 / 4.)
    x, y = c * k * .056 * e, s * k * .056 * e + .06; hump = .62 + .38 * abs(np.cos(z * np.pi * 1.5)) ** .5
    if y > .07: y = .07 + (y - .07) * (1 + 1.1 * hump); x *= 1 + .1 * hump
    return x, y, z * .1
P, N, I = grid(loaf, 36, 30); n3 = noise(256, 7); n4 = noise(256, 4); yy = np.linspace(0, 1, 256)[:, None] * np.ones((1, 256)); xx = yy.T
side = np.array([232, 188, 118.]) * np.ones((256, 256, 1)); brown = np.array([182, 112, 54.]); t = np.where(xx < .5, np.clip(1.25 - yy * 2.6, 0, 1) + np.clip(yy * 6 - 5.4, 0, .5), 1.)
t = np.clip(t + (n4 - .5) * .5, 0.05, 1)[..., None]; c = (side * (1 - t) + brown * t) * (.74 + .5 * n3[..., None]) * (1 - .25 * (rng.random((256, 256, 1)) > .965))
add('shokupan', P, N, uvbox(P, N), I, tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), nmap(n3 * 5, .5), rgh=.5, half=True), (900, 220, 60), 2, 256)
CP = [(.0001, .046), (.02, .0445), (.036, .039), (.046, .029), (.049, .018), (.045, .007), (.036, 0), (.0001, 0)]; P, N, I = dome(CP, 32, .015); CU = polar(P, CP); P = P * [1.32, 1, .92]
g = rng.random((256, 256)); g = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), float); g = np.clip((g - g.mean()) / g.std() * .22 + .5, 0, 1)
c = np.array([120, 58, 18.]) * (1 - g[..., None]) + np.array([224, 142, 58.]) * g[..., None]; c = c * (.85 + .3 * n4[..., None])
add('currypan', P, N, CU, I, tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), nmap(g * 5, 1.), rgh=.6, half=True), BL, 2, 256)
prof = [(.0001, .1), (.033, .1), (.034, .098), (.034, .084), (.031, .082), (.036, .074), (.0375, .066), (.0375, .008), (.034, .001), (.001, 0)]; P, N, I = dome(prof, 24); ang = np.arctan2(P[:, 2], P[:, 0]) / (2 * np.pi) + .5
c = np.tile(np.array([128, 14, 22.]), (256, 256, 1)) * (.7 + .6 * n4[..., None]); yv = 1 - yy; lid = yv > .82; ck = ((xx * 24).astype(int) + (yy * 24).astype(int)) % 2; c[lid] = np.where(ck[lid][:, None] == 1, [196, 34, 40.], [244, 238, 228.])
lab = (yv > .16) & (yv < .58) & (np.abs(xx % .5 - .25) < .17); c[lab] = [246, 238, 220]; ln = lab & ((np.abs(yv - .46) < .03) | (np.abs(yv - .34) < .012) | (np.abs(yv - .26) < .012)) & (np.abs(xx % .5 - .25) < .11); c[ln] = [120, 60, 30]
add('jam', P, N, np.stack([ang, 1 - P[:, 1] / .1], 1), I, tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), rgh=.22, half=True), (260, 90, 40), 2, 256)
# kakigori: u = around, v = height; four syrups side by side
im = np.zeros((T, T, 3)); syr = np.array([[222, 32, 52], [92, 150, 40], [40, 140, 214], [246, 176, 30.]])
band = (X * 4).astype(int).clip(0, 3); top = np.clip((.62 - Y + (n1 - .5) * .5) * 3, 0, 1)[..., None]; ice = np.array([236, 243, 250.]) * (.86 + .14 * n2[..., None])
im = ice * (1 - top * .9) + syr[band] * (.8 + .3 * n2[..., None]) * top * .9
off = tile(Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)), nmap(noise(T, 7) * 8, .7), rgh=.45)
prof = [(.0001, .118), (.014, .114), (.03, .1), (.044, .08), (.054, .058), (.057, .046), (.05, .03), (.04, .006), (.03, 0), (.001, 0)]; P, N, I = dome(prof, 40, .05)
ang = np.arctan2(P[:, 2], P[:, 0]) / (2 * np.pi) + .5
for k, nm in enumerate(('ice_strawberry', 'ice_matcha', 'ice_blue', 'ice_mango')):
    add(nm, P, N, np.stack([(k + .06 + .88 * np.abs(ang * 2 - 1)) / 4, 1 - P[:, 1] / .12], 1), I, off, (700, 200, 60))

# --- write: positions as uint16 over each prop's box, normals int8, uv uint16 ---
blob, meta = b'', {}
for nm, L in props.items():
    e = []
    allp = np.concatenate([l[0] for l in L]); lo, hi = allp.min(0), allp.max(0)
    for P, N, U, I in L:
        parts = [((P - lo) / (hi - lo) * 65535 + .5).astype('<u2'), (np.clip(N, -1, 1) * 127).round().astype('i1'), (np.clip(U, 0, 1) * 65535 + .5).astype('<u2'), I.astype('<u2')]; rec = [len(P), len(I)]
        for a in parts:
            b = a.tobytes(); rec.append(len(blob)); blob += b + b'\0' * (-len(b) % 4)
        e.append(rec)
    meta[nm] = {'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'lod': e}
h = json.dumps(meta, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
z = gzip.compress(struct.pack('<I', len(h)) + h + blob, 9, mtime=0); open(f'{OUT}/props.bin', 'wb').write(z); print('geometry', len(blob), 'file', len(z))
COL.save(f'{SRC}/props_col.png'); NRM.save(f'{SRC}/props_nrm.png')
if '--fast' not in sys.argv: gputex.write(f'{OUT}/col', COL, True, 'bc7'); gputex.write(f'{OUT}/nrm', NRM, False, 'bc7', 1024); gputex.write(f'{OUT}/col', COL, True, 'astc', 1024)
