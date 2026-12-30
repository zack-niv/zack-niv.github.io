#!/usr/bin/env python3
"""python station.py <folder with the raw downloads> <out>: floor and wall photographs of the two stations, colour in rgb, roughness in a
(js/world/arch/terminal.js). platform: Poly Haven concrete_pavement_02; granite: 60 cm slabs cut from ambientCG Granite005B + 002B; limestone: Tiles139."""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../props/tools')); import gputex
SRC, OUT = sys.argv[1:3]; N = 1024
def rd(p, m='RGB', n=N): return np.asarray(Image.open(f'{SRC}/{p}').convert(m).resize((n, n), Image.LANCZOS), np.float32) / 255
def sat(c, k): g = (c @ np.float32([.3, .59, .11]))[..., None]; return g + (c - g) * k
def level(c, mean): return c * (np.float32(mean) / c.mean((0, 1)))      # average colour of the whole picture
def even(c, k=.7):      # take out slow brightness drifts, which show as a repeat
    s = np.asarray(Image.fromarray((c.mean(-1) * 255).astype(np.uint8)).resize((4, 4), Image.BOX).resize((c.shape[1], c.shape[0]), Image.BICUBIC), np.float32) / 255; return c * (1 + (s.mean() / np.maximum(s, .05) - 1) * k)[..., None]
def put(name, c, r):
    im = Image.fromarray((np.clip(np.dstack([c, r]), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA'); im.convert('RGB').save(f'{SRC}/{name}_out.png')
    gputex.write(f'{OUT}/{name}', im, True, 'bc7'); gputex.write(f'{OUT}/{name}', im, True, 'astc', 512)
# --- platform pavers: 30 cm, six to a side (1.8 m)
c = rd('concrete_pavement_02_Diffuse.jpg'); r = rd('concrete_pavement_02_Rough.jpg', 'L'); m = c.mean((0, 1)); c = m + (c - m) * .8
put('platform', level(sat(c, .45), [.66, .655, .64]), np.clip(r * .85, 0, 1))
# --- granite slabs, 4 x 4 of 60 cm: every slab its own crop, tone and polish; a 3 mm joint, darker towards the edge
rng = np.random.default_rng(11); A = [np.tile(even(rd(f'{n}/{n}_1K-JPG_Color.jpg', n=N // 2)), (2, 2, 1)) for n in ('Granite005B', 'Granite002B')]; A = [a.mean((0, 1)) + (a - a.mean((0, 1))) * .6 for a in A]; A[1] = level(A[1], A[0].mean((0, 1)) * 1.04); c = np.zeros((N, N, 3), np.float32); r = np.zeros((N, N), np.float32); T = N // 4
for j in range(4):
    for i in range(4):
        s = A[0] if rng.random() < .62 else A[0] * .5 + A[1] * .5; y, x = rng.integers(0, N - T, 2); t = np.rot90(s[y:y + T, x:x + T], rng.integers(4)); c[j * T:j * T + T, i * T:i * T + T] = t * rng.uniform(.94, 1.05) * (1 + rng.uniform(-.012, .012, 3)); r[j * T:j * T + T, i * T:i * T + T] = rng.uniform(.33, .42)
q = np.abs((np.arange(N) + .5) % T - T / 2); d = T / 2 - np.maximum(*np.meshgrid(q, q)); g = np.clip(1.6 - d, 0, 1); soft = np.exp(-d / 5) * .06
c = c * (1 - soft)[..., None]; c = c * (1 - g[..., None]) + np.float32([.30, .29, .28]) * g[..., None]; r = r + g * .5 + (c.mean(-1) < .4) * .04
put('granite', level(sat(c, .4), [.66, .655, .64]), np.clip(r, 0, 1))
# --- limestone wall cladding
c = even(rd('Tiles139/Tiles139_1K-JPG_Color.jpg')); c = c.mean((0, 1)) + (c - c.mean((0, 1))) * .5; r = rd('Tiles139/Tiles139_1K-JPG_Roughness.jpg', 'L')
put('limestone', level(sat(c, .62), [.82, .80, .765]), np.clip(r * .5 + .3, 0, 1))
