#!/usr/bin/env python3
"""python -I pack_stone.py <downloads dir: tex/<poly haven id>/{Diffuse,nor_gl,Rough,AO}.jpg> <out dir>
The canyon's stones as two texture arrays that a GPU reads directly (js/world/outdoor/stone.js):
  stone_c  colour divided by its own mean (0.5 = mean, stored as a square root), so that the colour of a stone band comes from the band and only the photograph's variation from here
  stone_n  normal x, normal y, roughness, cavity
Layout: 'NBTA', u32 width, height, mips, format (0 bc7, 1 astc 6x6, 2 bc1, 3 astc 8x8), layers; then per mip all layers."""
import gzip, importlib.util, os, struct, sys
import numpy as np, etcpak
from PIL import Image
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)      # a third argument: where to put a preview picture
_s = importlib.util.spec_from_file_location('gputex', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'props', 'tools', 'gputex.py')); G = importlib.util.module_from_spec(_s); _s.loader.exec_module(G)

# layer: photograph, (crop x, y, size in 0..1 or None), how much of its own colour variation is kept
LAYERS = [('sandstone_blocks_05', None, .8), ('sandstone_blocks_04', None, .9), ('old_sandstone_02', None, .9), ('stacked_stone_wall', None, .55), ('granite_tile_03', (.348, .06, .29), .5), ('brown_mud_leaves_01', None, None), ('japanese_camphor_bark', None, None)]
N = 1024
def load(i, m, n=N, crop=None):
    im = Image.open(f'{SRC}/tex/{i}/{m}.jpg').convert('RGB')
    if crop: w = im.size[0]; x, y, s = crop; im = im.crop((int(x * w), int(y * w), int((x + s) * w), int((y + s) * w)))
    return np.asarray(im.resize((n, n), Image.LANCZOS), np.float32) / 255
def wrap(a, k=.18):
    """make a crop tile: fade it into itself shifted by half"""
    n = a.shape[0]; t = np.minimum(np.arange(n), n - 1 - np.arange(n)) / (n * k); w = np.clip(t, 0, 1); w = w * w * (3 - 2 * w); W = np.minimum.outer(w, w)[..., None]
    b = np.roll(a, (n // 2, n // 2), (0, 1)); v = W ** 2 + (1 - W) ** 2; m = a.mean((0, 1)); return (a - m) * (W / np.sqrt(v)) + (b - m) * ((1 - W) / np.sqrt(v)) + m
C, M = [], []
for i, crop, keep in LAYERS:
    c, n, r, ao = [load(i, m, N, crop) for m in ('Diffuse', 'nor_gl', 'Rough', 'AO')]
    if crop: c, n, r, ao = [wrap(x) for x in (c, n, r, ao)]
    l = np.clip(c, 0, 1) ** 2.2
    if keep is None: q = np.sqrt(np.clip(l * 1.6, 0, 1))            # ground: keeps its real colour
    else:
        # slow drifts of light over the photograph would show as a pattern when it repeats
        f = np.fft.rfft2(l.mean(2)); fy = np.fft.fftfreq(N)[:, None] * N; fx = np.fft.rfftfreq(N)[None] * N; low = np.fft.irfft2(f * np.exp(-(fx ** 2 + fy ** 2) / 4.), (N, N)); l = l / (.35 + .65 * low / low.mean())[..., None]
        l = l / l.mean((0, 1)); g = l @ np.float32([.2126, .7152, .0722]); l = g[..., None] * (1 + (l / np.maximum(g, 1e-3)[..., None] - 1) * keep); q = np.sqrt(np.clip(l * .25, 0, 1))
        print(i, 'contrast', round(float(g.std()), 3))
    C.append(q); M.append(np.dstack([n[..., 0], n[..., 1], r[..., 0], ao[..., 0]]))
def mips(a, n):
    if a.shape[0] % n: a = np.dstack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((n, n), Image.BOX)) for i in range(a.shape[2])])
    k = a.shape[0] // n; a = a.reshape(n, k, n, k, -1).mean((1, 3)); out = [a]
    while a.shape[0] > 1: h = a.shape[0] // 2; a = a[:h * 2, :h * 2].reshape(h, 2, h, 2, -1).mean((1, 3)); out.append(a)
    return [(np.clip(x, 0, 1) * 255 + .5).astype(np.uint8) for x in out]
def rgba(m): return np.dstack([m, np.full(m.shape[:2], 255, np.uint8)]) if m.shape[2] == 3 else m
def bc1(ms):
    out = []
    for m in ms: s = max(4, m.shape[0]); m = np.pad(m, ((0, s - m.shape[0]), (0, s - m.shape[1]), (0, 0)), 'edge'); out.append(bytes(etcpak.compress_bc1(m.tobytes(), s, s)))
    return out
def astc8(ms):
    c = G.ae.ASTCContext(G.ae.ASTCConfig(G.ae.ASTCProfile.LDR, 8, 8, 1, 90)); w = G.ae.ASTCSwizzle.from_str('RGBA')
    return [bytes(c.compress(G.ae.ASTCImage(G.ae.ASTCType.U8, m.shape[1], m.shape[0], 1, m.tobytes()), w)) for m in ms]
def write(name, layers, n, fmt):
    L = [[rgba(m) for m in mips(a.astype(np.float64), n)] for a in layers]; enc = {'bc7': G.bc7, 'bc1': bc1, 'astc': astc8 if name == 'stone_c' else lambda m: G.astc(m, False)}[fmt]; L = [enc(m) for m in L]
    raw = b'NBTA' + struct.pack('<5I', n, n, len(L[0]), {'bc7': 0, 'astc': 3 if name == 'stone_c' else 1, 'bc1': 2}[fmt], len(L)) + b''.join(l[i] for i in range(len(L[0])) for l in L)
    z = gzip.compress(raw, 9, mtime=0); f = f'{OUT}/{name}.{"astc" if fmt == "astc" else "bc"}.bin'; open(f, 'wb').write(z); print(f, n, 'gpu', len(raw), 'file', len(z))
flip = [x[::-1].copy() for x in C], [x[::-1].copy() for x in M]      # v grows upwards
write('stone_c', flip[0], 1024, 'bc1'); write('stone_n', flip[1], 384, 'bc7'); write('stone_c', flip[0], 512, 'astc'); write('stone_n', flip[1], 256, 'astc')
if len(sys.argv) > 3: Image.fromarray((np.concatenate([np.concatenate([x[::2, ::2] for x in C[:3]], 1), np.concatenate([x[::2, ::2] for x in C[3:]], 1)]) * 255).astype(np.uint8)).save(sys.argv[3])
