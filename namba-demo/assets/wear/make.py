#!/usr/bin/env python3
"""python make.py <ambientCG folder> <out>: floor wear from CC0 scans. R dirt, G dull streaks, B chewing gum. Tiles every 6 m."""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../props/tools')); import gputex
SRC, OUT = sys.argv[1:3]; N = 1024
def g(a, kind='Opacity', rep=1):
    im = np.asarray(Image.open(f'{SRC}/{a}/{a}_1K-JPG_{kind}.jpg').convert('L'), np.float32) / 255
    if rep > 1: im = np.tile(np.asarray(Image.fromarray(im).resize((N // rep, N // rep), Image.LANCZOS)), (rep, rep))
    lo, hi = np.percentile(im, (2, 99.5)); return np.clip((im - lo) / max(hi - lo, 1e-3), 0, 1)
dirt = np.clip(g('SurfaceImperfections001') * .75 + np.roll(g('SurfaceImperfections003'), 300, 1) * .35, 0, 1)
dull = np.clip(g('SurfaceImperfections001') * .5 + g('Scratches005', rep=2) * .5 + g('SurfaceImperfections003') * .4, 0, 1)
gum = g('ChewingGum001', rep=4)
# far fewer gum spots than the scan has: keep them only where a slow random field says so
f = np.asarray(Image.fromarray(np.random.default_rng(4).random((24, 24)).astype(np.float32)).resize((N, N), Image.BICUBIC)); gum = gum * np.clip((f - .78) * 9, 0, 1)
gputex.write(f'{OUT}/wear', (im := Image.fromarray((np.dstack([dirt, dull, gum]) * 255).astype(np.uint8))), False, 'bc7'); gputex.write(f'{OUT}/wear', im, False, 'astc', 512); im.save(f'{SRC}/wear.png')
