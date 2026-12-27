"""Pictures -> ready-to-upload GPU blocks, full mip chain, gzip (read by js/render/textures/gpu.js).
<name>.bc7.bin (desktop GPUs, 8 bit/px) and <name>.astc.bin (phones and Apple, ASTC 6x6, 3.6 bit/px).
Layout: 'NBTX', u32 width, u32 height, u32 mips, u32 kind (0 bc7, 1 astc 6x6), then the mips, largest first."""
import gzip, struct
import numpy as np
from PIL import Image
import astc_encoder as ae, etcpak

def mips(im, srgb):
    a = np.asarray(im.convert('RGBA'), np.float32) / 255; out = [a]
    if srgb: a = np.concatenate([a[..., :3] ** 2.2, a[..., 3:]], -1)
    while max(a.shape[:2]) > 1:
        h, w = a.shape[:2]; H, W = max(1, h // 2), max(1, w // 2)
        a = a[:H * 2 if h > 1 else 1, :W * 2 if w > 1 else 1]; a = a.reshape(H, -1, W, a.shape[1] // W, 4).mean((1, 3))
        out.append(np.concatenate([a[..., :3] ** (1 / 2.2), a[..., 3:]], -1) if srgb else a)
    return [(np.clip(m, 0, 1) * 255 + .5).astype(np.uint8) for m in out]
def bc7(ms):
    p = etcpak.BC7CompressBlockParams(); out = []
    for m in ms:
        h, w = m.shape[:2]; H, W = (h + 3) // 4 * 4, (w + 3) // 4 * 4; m = np.pad(m, ((0, H - h), (0, W - w), (0, 0)), 'edge')
        out.append(bytes(etcpak.compress_bc7(m.tobytes(), W, H, p)))
    return out
def astc(ms, srgb):
    c = ae.ASTCContext(ae.ASTCConfig(ae.ASTCProfile.LDR_SRGB if srgb else ae.ASTCProfile.LDR, 6, 6, 1, 80)); sw = ae.ASTCSwizzle.from_str('RGBA')
    return [bytes(c.compress(ae.ASTCImage(ae.ASTCType.U8, m.shape[1], m.shape[0], 1, m.tobytes()), sw)) for m in ms]
def write(path, im, srgb, kind, size=None):
    if size and im.size[0] != size: im = im.resize((size, size * im.size[1] // im.size[0]), Image.LANCZOS)
    ms = mips(im, srgb); b = bc7(ms) if kind == 'bc7' else astc(ms, srgb)
    raw = b'NBTX' + struct.pack('<4I', im.size[0], im.size[1], len(b), 0 if kind == 'bc7' else 1) + b''.join(b)
    z = gzip.compress(raw, 9, mtime=0); f = f'{path}.{kind}.bin'; open(f, 'wb').write(z); print(f, im.size, 'gpu', len(raw), 'file', len(z)); return len(raw), len(z)
