#!/usr/bin/env python3
"""python pack.py <downloads dir> <out dir>: scanned models -> one small geometry file + one picture atlas (sources: ../LICENSE.md)."""
import ctypes, glob, gzip, io, json, os, struct, sys
import numpy as np, meshoptimizer as mo
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import gputex
# the binding leaves this one function's C signature undeclared, which crashes: declare it (meshoptimizer.h)
_f, _u, _z = ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_uint), ctypes.c_size_t
from meshoptimizer import simplifier as _s
_s.lib.meshopt_simplifyWithAttributes.argtypes = [_u, _u, _z, _f, _z, _z, _f, _z, _f, _z, ctypes.POINTER(ctypes.c_ubyte), _z, ctypes.c_float, ctypes.c_uint, _f]
_s.lib.meshopt_simplifyWithAttributes.restype = _z
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
AT, T = 2048, 512; COL = Image.new('RGB', (AT, AT), (128, 128, 128)); NRM = Image.new('RGB', (AT, AT), (128, 128, 180)); slot = 0; props = {}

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
def tile(col, nrm=None, rough=None, rgh=.6):
    """put one picture set into the atlas; returns its offset"""
    global slot
    x, y = slot % 4 * T, slot // 4 * T; slot += 1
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
def add(name, P, N, U, I, off, lods, pad=3):
    lo, hi = P.min(0), P.max(0); P = P - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])      # centred, standing on y = 0
    U = np.clip(U, 0, 1); U = np.stack([off[0] + (U[:, 0] * (T - 2 * pad) + pad) / AT, off[1] + (U[:, 1] * (T - 2 * pad) + pad) / AT], 1)
    L = [lod(P, N, U, I, t, e) for t, e in zip(lods, (.02, .08, .3))]; props[name] = L
    print(f'{name:12} size {np.round((hi - lo), 3)} source {len(I) // 3} ->', [len(l[3]) // 3 for l in L])
def load(path, only=None):
    j, acc, img = gltf(path); Ps, Ns, Us, Is, n = [], [], [], [], 0; m = None
    for mi, M in mats(j):
        for p in j['meshes'][mi]['primitives']:
            if only and only not in j['meshes'][mi].get('name', '') + j['nodes'][0].get('name', ''): pass
            a = p['attributes']; P = acc(a['POSITION']) @ M[:3, :3].T + M[:3, 3]; N = acc(a['NORMAL']) @ np.linalg.inv(M[:3, :3]); N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
            Ps.append(P); Ns.append(N); Us.append(acc(a['TEXCOORD_0'])); Is.append(acc(p['indices']).ravel().astype(np.uint32) + n); n += len(P); m = p['material']
    return j, img, np.concatenate(Ps), np.concatenate(Ns), np.concatenate(Us), np.concatenate(Is), j['materials'][m]
def scan(name, lods, sc=1, part=None):
    f = glob.glob(f'{SRC}/ph/{name}/*.gltf')[0]; j, img, P, N, U, I, m = load(f)
    if part is not None:      # several objects side by side in one file: keep one (split on connected x ranges)
        lo, hi = part(P); keep = ((P >= lo) & (P <= hi)).all(1); I = I.reshape(-1, 3); I = I[keep[I].all(1)].ravel()
        u, inv = np.unique(I, return_inverse=True); P, N, U, I = P[u], N[u], U[u], inv.astype(np.uint32)
    g = m['pbrMetallicRoughness']; off = tile(img(g['baseColorTexture']['index']), img(m['normalTexture']['index']), img(g['metallicRoughnessTexture']['index']))
    add(name, P * sc, N, U, I, off, lods); return off

# --- shoes: one geometry, three colourways ---
j, img, P, N, U, I, m = load(f'{SRC}/shoe/shoe.glb'); mm = j['materials']
nr, rg = img(mm[0]['normalTexture']['index']), img(mm[0]['pbrMetallicRoughness']['metallicRoughnessTexture']['index'])
for k, nm in enumerate(('shoe_midnight', 'shoe_beach', 'shoe_street')):
    add(nm, P, N, U, I, tile(img(mm[k]['pbrMetallicRoughness']['baseColorTexture']['index']), nr, rg), (2400, 420, 90))
scan('croissant', (900, 160, 40)); scan('carrot_cake', (1400, 260, 60)); scan('strawberry_chocolate_cake', (2600, 420, 80))
scan('wicker_basket_01', (1800, 400, 70)); scan('cardboard_box_01', (300, 60, 24)); scan('wooden_cutting_board', (300, 80, 24))
scan('potted_plant_04', (2600, 700, 160))
buns = scan('hamburger_buns', (900, 240, 60))
scan('lemon', (300, 80, 24))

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
            a, b = i * (seg + 1) + s, (i + 1) * (seg + 1) + s; I += [a, b, a + 1, b, b + 1, a + 1]
    I = np.array(I, np.uint32); F = P[I].reshape(-1, 3, 3); fn = np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]); N = np.zeros_like(P); [np.add.at(N, I[k::3], fn) for k in range(3)]
    for i in range(n): a, b = i * (seg + 1), i * (seg + 1) + seg; N[a] = N[b] = N[a] + N[b]
    return P, N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None], I
q = np.linspace(0, 1, T); X, Y = np.meshgrid(q, q); n1, n2 = noise(T), noise(T, 7)
u1, v1 = (X + Y) * 5.2 + n1 * .5, (X - Y) * 5.2 + n2 * .5; line = np.minimum(np.abs(u1 - np.round(u1)), np.abs(v1 - np.round(v1)))
crack = np.clip(1 - line / .1, 0, 1); R = np.hypot(X - .5, Y - .5) * 2
base = np.array([226, 178, 98.]) * (1 - .25 * n1[..., None]) + np.array([20, 18, 10.]) * n2[..., None]
c = base * (1 - .42 * crack[..., None]) * (1 - .35 * np.clip(R - .55, 0, 1)[..., None]); sugar = rng.random((T, T)) > .985; c[sugar] = c[sugar] * .4 + 150
P, N, I = dome([(.001, .052), (.022, .051), (.038, .046), (.05, .036), (.057, .022), (.056, .01), (.048, .001), (.001, 0)], 40, .012)
add('melonpan', P, N, np.stack([P[:, 0] / .118 + .5, P[:, 2] / .118 + .5], 1), I, tile(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), nmap(-crack * 5 + n2 * 4, .8), rgh=.72), (640, 180, 48))
# kakigori: u = around, v = height; four syrups side by side
im = np.zeros((T, T, 3)); syr = np.array([[222, 32, 52], [92, 150, 40], [40, 140, 214], [246, 176, 30.]])
band = (X * 4).astype(int).clip(0, 3); top = np.clip((.62 - Y + (n1 - .5) * .5) * 3, 0, 1)[..., None]; ice = np.array([236, 243, 250.]) * (.86 + .14 * n2[..., None])
im = ice * (1 - top * .9) + syr[band] * (.8 + .3 * n2[..., None]) * top * .9
off = tile(Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)), nmap(noise(T, 7) * 8, .7), rgh=.45)
prof = [(.001, .118), (.014, .114), (.03, .1), (.044, .08), (.054, .058), (.057, .046), (.05, .03), (.04, .006), (.03, 0), (.001, 0)]; P, N, I = dome(prof, 40, .05)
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
gputex.write(f'{OUT}/col', COL, True, 'bc7'); gputex.write(f'{OUT}/nrm', NRM, False, 'bc7', 1024); gputex.write(f'{OUT}/col', COL, True, 'astc', 1024)
