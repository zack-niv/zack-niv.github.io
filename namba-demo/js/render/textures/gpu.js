// GPU-native textures: pictures stored as the blocks a GPU reads directly (assets/props/tools/gputex.py writes them).
//   desktop GPUs: BC7 (8 bit/px), phones and Apple: ASTC 6x6 (3.6 bit/px); an ordinary RGBA texture takes 32.
// Nothing is decoded, on the CPU or anywhere else: gunzip, upload, done. Returns null when the GPU knows neither format.
import * as THREE from 'three';
import { isLate, later } from '../../core/late.js?v=4e660df';

export function gpuKind(renderer, mobile) {
  const e = renderer.extensions, astc = e.has('WEBGL_compressed_texture_astc'), bc = e.has('EXT_texture_compression_bptc');
  if (mobile) return astc ? 'astc' : bc ? 'bc7' : null;
  return bc ? 'bc7' : astc ? 'astc' : null;
}
export async function gunzip(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
// one block of one colour, [r, g, b, a] 0..255
function plain(kind, c) {
  const b = new Uint8Array(16);
  if (kind === 'astc') { b.set([0xfc, 0xfd, 255, 255, 255, 255, 255, 255]); c.forEach((v, i) => { b[8 + i * 2] = b[9 + i * 2] = v; }); return b; }
  let n = 64n, at = 7n; for (const v of c) for (let k = 0; k < 2; k++) { n |= BigInt(v >> 1) << at; at += 7n; } if (c[3] > 127) n |= 3n << at;      // BC7 mode 6, both ends the same
  for (let i = 0; i < 16; i++) b[i] = Number(n >> BigInt(i * 8) & 255n); return b;
}
// late: a place of core/late.js; the texture is returned at once in one plain colour and gets its picture later (the same object, so materials and their clones need no change)
export async function loadGpuTexture(base, kind, { srgb = true, anisotropy = 4, version = '1', late = null, colour = [150, 142, 132, 255] } = {}) {
  const url = `${base}.${kind}.bin?v=${version}`, get = async () => read(await gunzip(url), base);
  const px = kind === 'astc' ? 6 : 4, wait = late && isLate(late), p = wait ? { mips: [{ data: plain(kind, colour), width: px, height: px }], W: px, H: px, b: px, bytes: 0 } : await get();
  const t = new THREE.CompressedTexture(p.mips, p.W, p.H, p.b === 6 ? THREE.RGBA_ASTC_6x6_Format : THREE.RGBA_BPTC_Format);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy; t.needsUpdate = true;
  t.userData.bytes = p.bytes;
  const free = () => { t.onUpdate = () => { for (const m of t.mipmaps) m.data = null; t.onUpdate = null; }; };   // the GPU has it (a lost context reloads the page)
  if (!wait) free();
  else later(late, get).then(q => { t.dispose(); t.mipmaps = q.mips; t.image = { width: q.W, height: q.H }; t.userData.bytes = q.bytes; free(); t.needsUpdate = true; }).catch(e => console.warn('[late]', e.message));
  return t;
}
function read(buf, base) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x4e425458) throw new Error('not a GPU texture: ' + base);
  let w = dv.getUint32(4, true), h = dv.getUint32(8, true), o = 20; const n = dv.getUint32(12, true), b = dv.getUint32(16, true) ? 6 : 4, mips = [];
  const W = w, H = h;
  for (let i = 0; i < n; i++) {
    const size = Math.ceil(w / b) * Math.ceil(h / b) * 16;
    mips.push({ data: new Uint8Array(buf, o, size), width: w, height: h });
    o += size; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
  return { mips, W, H, b, bytes: buf.byteLength };
}
